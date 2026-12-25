import { DatabaseSync } from "node:sqlite";
import { Activity, Suspense, use } from "react";
import { beforeEach, expect, test } from "vitest";
import { Collection, Column, Database, defineModel, mount, Table, Unmount, useRows } from "../src/index.ts";
import { DiskStorage } from "../src/node.ts";
import type { Rows as RowTypes } from "../src/index.ts";

declare module "../src/model.ts" {
  interface Rows {
    projects: { id: number; name: string };
    tasks: { id: number; project_id: number; title: string; deleted_at: string | null };
  }
}

const Project = defineModel(
  "projects",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="name" type="TEXT" />
  </Table>,
);
const Task = defineModel(
  "tasks",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="project_id" type="INTEGER" references="projects.id" />
    <Column name="title" type="TEXT" />
    <Column name="deleted_at" type="TEXT" nullable softDelete />
  </Table>,
);
const models = { Project, Task };

let db: Database;
let now: Date;

const listIds = (mode: "visible" | "hidden" | "all") => db.find<RowTypes["tasks"]>(<Task.Query mode={mode} />).map(({ id }) => id);

beforeEach(async () => {
  const connection = new DatabaseSync(":memory:");
  mount(connection, models);
  now = new Date("2026-01-01T00:00:00Z");
  db = new Database({ connection, models, storage: new DiskStorage("unused"), now: () => now });
  await db.commit(
    <Project id={1} name="home">
      <Task id={1} title="a" />
      <Task id={2} title="b" />
      <Task id={3} title="c" />
    </Project>,
  );
  await db.commit(<Activity mode="hidden"><Task id={1} /></Activity>);
});

test("hidden rows stay in the database but are not read by default", () => {
  expect(listIds("visible")).toEqual([2, 3]);
  expect(listIds("hidden")).toEqual([1]);
  expect(listIds("all")).toEqual([1, 2, 3]);
  expect(db.first(<Task.Query mode="hidden" />)).toMatchObject({ title: "a", deleted_at: "2026-01-01T00:00:00.000Z" });
});

test("hiding again keeps the original time", async () => {
  now = new Date("2026-02-01T00:00:00Z");
  const { statements } = await db.commit(<Activity mode="hidden"><Task id={1} /></Activity>);
  expect(statements).toEqual([]);
});

test("a visible Activity brings the row back", async () => {
  await db.commit(<Activity mode="visible"><Task id={1} /></Activity>);
  expect(db.first(Task)).toMatchObject({ id: 1, title: "a", deleted_at: null });
});

test("an update outside of Activity leaves the row hidden", async () => {
  await db.commit(<Task id={1} title="renamed" />);
  expect(db.find(<Task.Query mode="hidden" />)).toMatchObject([{ id: 1, title: "renamed" }]);
});

test("hidden components can read rows, wait for promises and insert", async () => {
  const title = new Promise<string>((resolve) => setTimeout(resolve, 5, "loaded"));
  const Copy = () => <Task project_id={1} title={`${use(title)} ${useRows(Task).length}`} />;
  await db.commit(<Activity mode="hidden"><Suspense><Copy /></Suspense></Activity>);
  expect(db.find<RowTypes["tasks"]>(<Task.Query mode="hidden" />).map((task) => task.title)).toEqual(["a", "loaded 2"]);
});

test("a hidden Activity hides visible ones inside it", async () => {
  await db.commit(<Activity mode="hidden"><Activity mode="visible"><Task id={2} /></Activity></Activity>);
  expect(listIds("visible")).toEqual([3]);
});

test("a collection owns only visible rows and shows the rows in it", async () => {
  await db.commit(<Collection of={Task}><Task id={2} /></Collection>);
  expect(listIds("all")).toEqual([1, 2]);
  await db.commit(<Collection of={Task}><Task id={1} /></Collection>);
  expect(listIds("visible")).toEqual([1]);
  expect(listIds("all")).toEqual([1]);
});

test("rows of a collection can be hidden one by one", async () => {
  await db.commit(
    <Collection of={Task}>
      <Activity mode="hidden"><Task id={2} /></Activity>
      <Task id={3} />
    </Collection>,
  );
  expect(listIds("hidden")).toEqual([1, 2]);
  expect(listIds("visible")).toEqual([3]);
});

test("an empty hidden collection deletes the hidden rows for good", async () => {
  await db.commit(<Activity mode="hidden"><Collection of={Task} /></Activity>);
  expect(listIds("all")).toEqual([2, 3]);
});

test("Unmount deletes a hidden row for good", async () => {
  await db.commit(<Unmount><Task id={1} /></Unmount>);
  expect(listIds("all")).toEqual([2, 3]);
});

test("tables without a softDelete column refuse to be hidden", async () => {
  await expect(db.commit(<Activity mode="hidden"><Project id={1} /></Activity>)).rejects.toThrow("no softDelete column");
  await expect(db.commit(<Activity mode="hidden"><Collection of={Project} /></Activity>)).rejects.toThrow("no softDelete");
  expect(() => db.find(<Project.Query mode="hidden" />)).toThrow("no softDelete column");
  expect(() => defineModel("tasks", <Table><Column name="id" type="INTEGER" primaryKey softDelete /></Table>)).toThrow("nullable TEXT");
});
