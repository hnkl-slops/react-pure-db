import { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, test } from "vitest";
import { Collection, Column, Database, defineModel, mount, Table, Transaction, Unmount } from "../src/index.ts";
import { DiskStorage } from "../src/node.ts";

declare module "../src/model.ts" {
  interface Rows {
    items: { id: number; name: string };
  }
}

type Item = { id: number; name: string } | null;

const Item = defineModel(
  "items",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="name" type="TEXT" unique />
  </Table>,
);

let db: Database;
let changes: [Item, Item][];

const record = (row: Item, previous: Item) => {
  changes.push([row, previous]);
};

const Inline = () => <Item name="b" onChange={(row) => record(row, null)} />;

const fail = () => {
  throw new Error("mail server is down");
};

beforeEach(async () => {
  const connection = new DatabaseSync(":memory:");
  mount(connection, { Item });
  db = new Database({ connection, models: { Item }, storage: new DiskStorage("unused") });
  changes = [];
  await db.commit(<Item id={1} name="a" />);
});

test("a row reports being added, updated and deleted", async () => {
  await db.commit(<Item id={2} name="b" onChange={record} />);
  await db.commit(<Item id={2} name="c" onChange={record} />);
  await db.commit(<Unmount><Item id={2} onChange={record} /></Unmount>);
  expect(changes).toEqual([
    [{ id: 2, name: "b" }, null],
    [{ id: 2, name: "c" }, { id: 2, name: "b" }],
    [null, { id: 2, name: "c" }],
  ]);
});

test("a row that stays the same reports nothing", async () => {
  await db.commit(<Item id={1} name="a" onChange={record} />);
  expect(changes).toEqual([]);
});

test("a collection reports every row, including the ones that are gone", async () => {
  await db.commit(<Collection of={Item} onChange={record}><Item name="b" /></Collection>);
  expect(changes).toEqual([
    [null, { id: 1, name: "a" }],
    [{ id: 1, name: "b" }, null],
  ]);
});

test("nothing is reported for writes that are undone", async () => {
  await db.commit(
    <Transaction fallback={null}>
      <Item name="b" onChange={record} />
      <Item name="a" />
    </Transaction>,
  );
  await expect(db.commit(<><Item name="b" onChange={record} /><Item name="a" /></>)).rejects.toThrow("UNIQUE");
  await db.plan(<Item name="b" onChange={record} />);
  expect(changes).toEqual([]);
});

test("handlers created inside a component are allowed", async () => {
  await db.commit(<Inline />);
  expect(changes).toHaveLength(1);
});

test("a handler sees the committed row, may write, and is awaited", async () => {
  const copy = async (row: Item) => {
    expect(db.first(<Item.Query where={{ id: row!.id }} />)).toEqual(row);
    await db.commit(<Item name={`copy of ${row!.name}`} />);
  };
  await db.commit(<Item name="b" onChange={copy} />);
  expect(db.find(Item).map(({ name }) => name)).toEqual(["a", "b", "copy of b"]);
});

test("a failing handler rejects the commit without undoing it", async () => {
  await expect(db.commit(<><Item name="b" onChange={fail} /><Item name="c" onChange={record} /></>)).rejects.toThrow("mail server");
  expect(db.find(Item)).toHaveLength(3);
  expect(changes).toHaveLength(1);
});
