import { DatabaseSync } from "node:sqlite";
import { Activity, use, useEffect, useLayoutEffect } from "react";
import type { ReactNode } from "react";
import { beforeEach, expect, test } from "vitest";
import { Column, Database, defineModel, mount, Table, useRows } from "../src/index.ts";
import { DiskStorage } from "../src/node.ts";

declare module "../src/model.ts" {
  interface Rows {
    entries: { id: number; name: string };
  }
}

const Entry = defineModel(
  "entries",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="name" type="TEXT" unique />
  </Table>,
);

let connection: DatabaseSync;
let db: Database;
let events: string[];

const log = (event: string) => {
  events.push(`${event}: ${connection.isTransaction ? "before" : "after"} COMMIT, ${db.find(Entry).length} rows`);
};

const Logged = ({ label, children }: { label: string; children?: ReactNode }) => {
  useEffect(() => log(`${label} effect`));
  useLayoutEffect(() => log(`${label} layout`));
  return children;
};

beforeEach(() => {
  connection = new DatabaseSync(":memory:");
  mount(connection, { Entry });
  db = new Database({ connection, models: { Entry }, storage: new DiskStorage("unused") });
  events = [];
});

test("layout effects run before COMMIT and effects after it, once and children first", async () => {
  await db.commit(<Logged label="parent"><Logged label="child"><Entry name="a" /></Logged></Logged>);
  expect(events).toEqual([
    "child layout: before COMMIT, 1 rows",
    "parent layout: before COMMIT, 1 rows",
    "child effect: after COMMIT, 1 rows",
    "parent effect: after COMMIT, 1 rows",
  ]);
});

test("components without rows have effects too", async () => {
  await db.commit(<Logged label="empty" />);
  expect(events).toEqual(["empty layout: before COMMIT, 0 rows", "empty effect: after COMMIT, 0 rows"]);
});

test("a failed write runs no effects", async () => {
  await expect(db.commit(<Logged label="x"><Entry name="a" /><Entry name="a" /></Logged>)).rejects.toThrow("UNIQUE");
  expect(events).toEqual([]);
});

test("a layout effect that throws rolls everything back", async () => {
  const Limit = () => {
    useLayoutEffect(() => {
      if (db.find(Entry).length > 1) throw new Error("too many entries");
    });
    return null;
  };
  await expect(db.commit(<><Entry name="a" /><Entry name="b" /><Limit /></>)).rejects.toThrow("too many entries");
  expect(db.find(Entry)).toEqual([]);
});

test("effects run once even if the render had to wait for a promise", async () => {
  const name = new Promise<string>((resolve) => setTimeout(resolve, 5, "loaded"));
  const Loaded = () => <Entry name={use(name)} />;
  await db.commit(<Logged label="x"><Loaded /></Logged>);
  expect(events).toHaveLength(2);
});

test("an effect may write", async () => {
  const CountEntries = () => {
    const { length } = useRows(Entry);
    useEffect(() => {
      void db.commit(<Entry name={`${length} before`} />);
    });
    return <Entry name="a" />;
  };
  await db.commit(<CountEntries />);
  await db.commit(null);
  expect(db.find(Entry).map(({ name }) => name)).toEqual(["a", "0 before"]);
});

test("plan runs no effects after its rollback, and hidden components have none", async () => {
  await db.plan(<Logged label="plan"><Entry name="a" /></Logged>);
  expect(events).toEqual(["plan layout: before COMMIT, 1 rows"]);
  await db.commit(<Activity mode="hidden"><Logged label="hidden" /></Activity>);
  expect(events).toHaveLength(1);
});
