import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Suspense, use, useEffect, useLayoutEffect } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { Collection, Column, Database, defineModel, mount, Table, Transaction } from "../src/index.ts";
import type { StoredFile } from "../src/index.ts";
import { DiskStorage } from "../src/node.ts";

declare module "../src/model.ts" {
  interface Rows {
    feeds: { id: number; name: string };
    articles: { id: number; feed_id: number; title: string; image: StoredFile | null };
  }
}

const Feed = defineModel(
  "feeds",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="name" type="TEXT" unique />
  </Table>,
);
const Article = defineModel(
  "articles",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="feed_id" type="INTEGER" references="feeds.id" onDelete="cascade" />
    <Column name="title" type="TEXT" unique />
    <Column name="image" type="FILE" nullable />
  </Table>,
);

let directory: string;
let db: Database;

const readTitles = () => db.find(Article).map(({ title }) => title);

/** Lets a commit get as far as it can without the promises it waits for. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 15));

const Wait = ({ until, children }: { until: Promise<unknown>; children?: ReactNode }) => {
  use(until);
  return children;
};

const createFeed = (title: string, until: Promise<unknown>) => (
  <Feed id={1}>
    <Suspense fallback={<Article title="loading" />}>
      <Wait until={until}><Article title={title} /></Wait>
    </Suspense>
  </Feed>
);

const Uncached = () => <Wait until={Promise.resolve()} />;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "react-pure-db-"));
  const connection = new DatabaseSync(":memory:");
  const models = { Feed, Article };
  mount(connection, models);
  db = new Database({ connection, models, storage: new DiskStorage(directory) });
  await db.commit(<Feed id={1} name="news" />);
});

afterEach(() => rm(directory, { recursive: true }));

test("the fallback is committed first, and then updated to the content", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const run = db.commit(
    <Feed id={1}>
      <Article title="sibling" />
      <Suspense fallback={<Article id={10} title="loading" />}>
        <Wait until={promise}><Article id={10} title="loaded" /></Wait>
      </Suspense>
    </Feed>,
  );
  await settle();
  expect(readTitles()).toEqual(["sibling", "loading"]);
  resolve();
  const { rows, statements } = await run;
  expect(readTitles()).toEqual(["sibling", "loaded"]);
  expect(statements.map(({ sql }) => sql.split(" ", 1)[0])).toEqual(["INSERT", "INSERT", "UPDATE"]);
  expect(rows.map(({ row }) => row.title ?? row.name)).toEqual(["news", "sibling", "loaded"]);
});

test("rows that only the fallback has are deleted", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const run = db.commit(
    <Feed id={1}>
      <Suspense fallback={<Article title="loading" />}>
        <Wait until={promise}><Article title="a" /><Article title="b" /></Wait>
      </Suspense>
    </Feed>,
  );
  await settle();
  expect(readTitles()).toEqual(["loading"]);
  resolve();
  await run;
  expect(readTitles()).toEqual(["a", "b"]);
});

test("a fallback row that something else changed is left alone", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const run = db.commit(
    <Feed id={1}><Suspense fallback={<Article id={10} title="loading" />}><Wait until={promise} /></Suspense></Feed>,
  );
  await settle();
  await db.commit(<Article id={10} title="edited" />);
  resolve();
  await run;
  expect(readTitles()).toEqual(["edited"]);
});

test("a collection keeps its old rows until everything in it has loaded", async () => {
  await db.commit(<Feed id={1}><Article id={1} title="old" /><Article id={2} title="kept" /></Feed>);
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const run = db.commit(
    <Feed id={1}>
      <Collection of={Article}>
        <Article id={2} title="kept" />
        <Suspense fallback={<Article title="loading 1" />}>
          <Wait until={first.promise}><Article title="new 1" /></Wait>
        </Suspense>
        <Suspense fallback={<Article title="loading 2" />}>
          <Wait until={second.promise}><Article title="old" /></Wait>
        </Suspense>
      </Collection>
    </Feed>,
  );
  await settle();
  expect(readTitles()).toEqual(["old", "kept", "loading 1", "loading 2"]);
  first.resolve();
  await settle();
  expect(readTitles().toSorted()).toEqual(["kept", "loading 2", "new 1", "old"]);
  second.resolve();
  await run;
  expect(readTitles().toSorted()).toEqual(["kept", "new 1", "old"]);
  expect(db.find(Article).map(({ id }) => id)).not.toContain(1);
});

test("a rejected promise leaves the fallback and the old rows of a collection", async () => {
  await db.commit(<Feed id={1}><Article title="old" /></Feed>);
  const { promise, reject } = Promise.withResolvers<void>();
  const run = db.commit(
    <Collection of={Article} where={{ feed_id: 1 }}>
      <Suspense fallback={<Article title="loading" />}><Wait until={promise} /></Suspense>
    </Collection>,
  );
  reject(new Error("offline"));
  await expect(run).rejects.toThrow("offline");
  expect(readTitles()).toEqual(["old", "loading"]);
});

test("nested boundaries are written as they become ready, under the row around them", async () => {
  const outer = Promise.withResolvers<void>();
  const inner = Promise.withResolvers<void>();
  const run = db.commit(
    <Feed name="new">
      <Suspense fallback={<Article title="outer loading" />}>
        <Wait until={outer.promise}>
          <Article title="outer" />
          <Suspense fallback={<Article title="inner loading" />}>
            <Wait until={inner.promise}><Article title="inner" /></Wait>
          </Suspense>
        </Wait>
      </Suspense>
    </Feed>,
  );
  await settle();
  expect(readTitles()).toEqual(["outer loading"]);
  outer.resolve();
  await settle();
  expect(readTitles()).toEqual(["outer", "inner loading"]);
  inner.resolve();
  await run;
  expect(readTitles()).toEqual(["outer", "inner"]);
  expect(db.find(Feed).map(({ name }) => name)).toEqual(["news", "new"]);
  expect(db.find(Article).every(({ feed_id }) => feed_id === 2)).toBe(true);
});

test("Transaction, db.transaction and plan wait instead of showing the fallback", async () => {
  for (const run of [
    (until: Promise<unknown>) => db.commit(<Transaction>{createFeed("a", until)}</Transaction>),
    (until: Promise<unknown>) => db.transaction(({ write }) => write(createFeed("b", until))),
    (until: Promise<unknown>) => db.plan(createFeed("c", until)),
  ]) {
    const { promise, resolve } = Promise.withResolvers<void>();
    const result = run(promise);
    await settle();
    expect(readTitles()).not.toContain("loading");
    resolve();
    expect((await result).statements).toHaveLength(1);
  }
  expect(readTitles()).toEqual(["a", "b"]);
});

test("effects and onChange belong to the commit that wrote their part", async () => {
  const events: string[] = [];
  const Log = ({ label, children }: { label: string; children?: ReactNode }) => {
    useEffect(() => {
      events.push(`${label} effect`);
    });
    useLayoutEffect(() => {
      events.push(`${label} layout`);
    });
    return children;
  };
  const { promise, resolve } = Promise.withResolvers<void>();
  const run = db.commit(
    <Log label="outside">
      <Feed id={1}>
        <Suspense
          fallback={
            <Log label="fallback">
              <Article title="loading" onChange={(row) => void events.push(row ? "added" : "deleted")} />
            </Log>
          }
        >
          <Wait until={promise}><Log label="content"><Article title="loaded" /></Log></Wait>
        </Suspense>
      </Feed>
    </Log>,
  );
  await settle();
  expect(events.splice(0)).toEqual(["fallback layout", "outside layout", "added", "fallback effect", "outside effect"]);
  resolve();
  await run;
  expect(events).toEqual(["content layout", "deleted", "content effect"]);
});

test("files of the content are stored, and files of the fallback are cleaned up", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const placeholder = new File(["placeholder"], "a.png");
  const image = new File(["image"], "b.png");
  const run = db.commit(
    <Feed id={1}>
      <Suspense fallback={<Article title="loading" image={placeholder} />}>
        <Wait until={promise}><Article title="loaded" image={image} /></Wait>
      </Suspense>
    </Feed>,
  );
  await settle();
  expect(await readdir(directory)).toHaveLength(1);
  resolve();
  await run;
  const { key } = db.first(Article)!.image!;
  expect(await readdir(directory)).toEqual([key]);
  expect(await (await db.storage.get(key)).text()).toBe("image");
});

test("a component that never settles is refused", async () => {
  await expect(db.commit(<Suspense><Uncached /></Suspense>)).rejects.toThrow("Create promises outside components");
});
