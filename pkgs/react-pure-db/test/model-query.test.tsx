import { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, test } from "vitest";
import { Column, Database, defineModel, mount, Table } from "../src/index.ts";
import { DiskStorage } from "../src/node.ts";

declare module "../src/model.ts" {
  interface Rows {
    books: { id: number; title: string; done: boolean };
  }
}

const Book = defineModel(
  "books",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="title" type="TEXT" />
    <Column name="done" type="BOOLEAN" default={false} />
  </Table>,
);

let db: Database;

beforeEach(async () => {
  const connection = new DatabaseSync(":memory:");
  mount(connection, { Book });
  db = new Database({ connection, models: { Book }, storage: new DiskStorage("unused") });
  await db.commit(["b", "a", "c"].map((title) => <Book key={title} title={title} />));
});

test("a query element narrows, sorts and limits rows", () => {
  expect(db.find(<Book.Query where={{ title: ["a", "b"] }} orderBy={{ title: "asc" }} />)).toMatchObject([
    { title: "a" },
    { title: "b" },
  ]);
  expect(db.find(<Book.Query limit={2} />)).toHaveLength(2);
  expect(db.first(<Book.Query orderBy={{ title: "desc" }} />)).toMatchObject({ title: "c" });
  expect(db.first(<Book.Query where={{ title: "z" }} />)).toBeUndefined();
});

test("a rendered query hands its rows to the function inside", async () => {
  await db.commit(
    <Book.Query where={{ title: ["a", "c"] }}>
      {(books) => books.map(({ id }) => <Book key={id} id={id} done />)}
    </Book.Query>,
  );
  expect(db.find(Book).map(({ title, done }) => [title, done])).toEqual([
    ["b", false],
    ["a", true],
    ["c", true],
  ]);
});

test("elements that are not plain queries are refused", async () => {
  expect(() => db.find(<Book id={1} />)).toThrow("Pass a model or a query");
  expect(() => db.find(<div />)).toThrow("Pass a model or a query");
  expect(() => db.find(<Book.Query>{() => null}</Book.Query>)).toThrow("without children");
  await expect(db.commit(<Book.Query />)).rejects.toThrow("needs a function");
});
