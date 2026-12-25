import { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, test, vi } from "vitest";
import { Collection, Column, Database, defineModel, mount, Table, Transaction, Unmount, useRows } from "../src/index.ts";
import { DiskStorage } from "../src/node.ts";
import type { Rows as RowTypes } from "../src/index.ts";

declare module "../src/model.ts" {
  interface Rows {
    folders: { id: number; parent_id: number | null; name: string };
    folder_tags: { folder_id: number; name: string };
    notes: { id: number; text: string };
  }
}

const Folder = defineModel(
  "folders",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="parent_id" type="INTEGER" nullable references="folders.id" onDelete="cascade" />
    <Column name="name" type="TEXT" />
  </Table>,
);
const FolderTag = defineModel(
  "folder_tags",
  <Table>
    <Column name="folder_id" type="INTEGER" primaryKey references="folders.id" onDelete="cascade" />
    <Column name="name" type="TEXT" primaryKey />
  </Table>,
);
const Note = defineModel(
  "notes",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="text" type="TEXT" />
  </Table>,
);
const models = { Folder, FolderTag, Note };

let connection: DatabaseSync;
let db: Database;

/** Runs a write and returns the statements it sent to the tables of the models. */
async function recordQueries(run: () => Promise<unknown>): Promise<string[]> {
  const prepare = vi.spyOn(connection, "prepare");
  await run();
  const queries = prepare.mock.calls.map(([sql]) => sql).filter((sql) => /"(folder|note)/.test(sql));
  prepare.mockRestore();
  return queries;
}

const Recreate = () => {
  const [child] = useRows<RowTypes["folders"]>(<Folder.Query where={{ id: 2 }} />);
  return (
    <>
      <Unmount><Folder id={1} /></Unmount>
      <Folder {...child} parent_id={null} />
    </>
  );
};

const Note1 = () => {
  const [note] = useRows<RowTypes["notes"]>(<Note.Query where={{ id: 1 }} />);
  return (
    <>
      <Transaction fallback={null}>
        <Note {...note} text="lost" />
        <Note id={99} text={null as never} />
      </Transaction>
      <Note {...note} text="lost" />
    </>
  );
};

beforeEach(async () => {
  connection = new DatabaseSync(":memory:");
  mount(connection, models);
  db = new Database({ connection, models, storage: new DiskStorage("unused") });
  await db.commit([1, 2, 3, 4].map((id) => <Folder key={id} id={id} name={`folder ${id}`} />));
  await db.commit([1, 2, 3, 4].map((id) => <Note key={id} id={id} text={`note ${id}`} />));
});

const KeepFirstTwo = () => (
  <Collection of={Note}>
    {useRows(Note)
      .slice(0, 2)
      .map((note) => (
        <Note key={note.id} {...note} />
      ))}
  </Collection>
);

test("a collection built from useRows takes one read and one delete", async () => {
  const queries = await recordQueries(() => db.commit(<KeepFirstTwo />));
  expect(queries.map((sql) => sql.split(" ", 1)[0])).toEqual(["SELECT", "DELETE"]);
  expect(db.find(Note).map(({ id }) => id)).toEqual([1, 2]);
});

test("an empty collection deletes without reading", async () => {
  const queries = await recordQueries(() => db.commit(<Collection of={Folder} where={{ name: "folder 1" }} />));
  expect(queries.map((sql) => sql.split(" ", 1)[0])).toEqual(["DELETE"]);
  expect(db.find(Folder).map(({ id }) => id)).toEqual([2, 3, 4]);
});

test("rows written out by hand are read together", async () => {
  const queries = await recordQueries(() =>
    db.commit(
      <Collection of={Folder}>
        <Folder id={1} name="renamed" />
        <Folder id={2} />
        <Folder id={3} />
        <Folder id={4} />
      </Collection>,
    ),
  );
  expect(queries.map((sql) => sql.split(" ", 1)[0])).toEqual(["DELETE", "SELECT", "UPDATE"]);
});

test("a composite primary key identifies the rows to keep", async () => {
  const tags = (names: string[]) => (
    <Folder id={1}>
      <Collection of={FolderTag}>
        {names.map((name) => (
          <FolderTag key={name} name={name} />
        ))}
      </Collection>
    </Folder>
  );
  await db.commit(tags(["a", "b"]));
  const { statements } = await db.commit(tags(["b", "c"]));
  expect(statements.map(({ params }) => params)).toEqual([[1, 1, "b", 1, "c"], ["c", 1]]);
  expect(db.find(FolderTag).map(({ name }) => name)).toEqual(["b", "c"]);
});

test("rows removed by a cascade are not mistaken for existing ones", async () => {
  await db.commit(<Folder id={2} parent_id={1}><FolderTag name="a" /></Folder>);
  const { statements } = await db.commit(<Recreate />);
  expect(statements.map(({ sql }) => sql.split(" ", 1)[0])).toEqual(["DELETE", "INSERT"]);
  expect(db.first(<Folder.Query where={{ id: 2 }} />)).toMatchObject({ parent_id: null, name: "folder 2" });
  expect(db.find(FolderTag)).toEqual([]);
});

test("rows to keep are read again when a cascade may have taken them", async () => {
  await db.commit(<Folder id={2} parent_id={4} />);
  const KeepFolders = () => (
    <Collection of={Folder}>
      {useRows<RowTypes["folders"]>(<Folder.Query where={{ id: [1, 2] }} />).map((folder) => (
        <Folder key={folder.id} {...folder} parent_id={null} />
      ))}
    </Collection>
  );
  await db.commit(<KeepFolders />);
  expect(db.find(Folder)).toMatchObject([
    { id: 1, parent_id: null, name: "folder 1" },
    { id: 2, parent_id: null, name: "folder 2" },
  ]);
});

test("a rolled back write is not remembered", async () => {
  const { statements } = await db.commit(<Note1 />);
  expect(statements).toHaveLength(1);
  expect(db.first(Note)).toEqual({ id: 1, text: "lost" });
});
