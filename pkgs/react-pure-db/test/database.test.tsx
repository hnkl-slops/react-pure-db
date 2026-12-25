import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Component, createContext, lazy, Suspense, use, useContext } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { Collection, Column, Database, defineModel, mount, Table, Transaction, Unmount, useNow, useRows } from "../src/index.ts";
import { DiskStorage } from "../src/node.ts";
import type { Rows as RowTypes } from "../src/index.ts";
import type { StoredFile } from "../src/index.ts";

declare module "../src/model.ts" {
  interface Rows {
    lists: { id: number; name: string };
    todos: { id: number; list_id: number; title: string; done: boolean; created_at: string | null };
    todo_tags: { todo_id: number; name: string };
    attachments: { id: number; todo_id: number; file: StoredFile };
  }
}

const List = defineModel(
  "lists",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="name" type="TEXT" unique />
  </Table>,
);
const Todo = defineModel(
  "todos",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="list_id" type="INTEGER" references="lists.id" onDelete="cascade" />
    <Column name="title" type="TEXT" />
    <Column name="done" type="BOOLEAN" default={false} />
    <Column name="created_at" type="TEXT" nullable />
  </Table>,
);
const TodoTag = defineModel(
  "todo_tags",
  <Table>
    <Column name="todo_id" type="INTEGER" primaryKey references="todos.id" onDelete="cascade" />
    <Column name="name" type="TEXT" primaryKey />
  </Table>,
);
const Attachment = defineModel(
  "attachments",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="todo_id" type="INTEGER" references="todos.id" onDelete="cascade" />
    <Column name="file" type="FILE" />
  </Table>,
);
const models = { List, Todo, TodoTag, Attachment };

let directory: string;
let connection: DatabaseSync;
let db: Database;

const CompleteAll = () => {
  const now = useNow();
  return useRows<RowTypes["todos"]>(<Todo.Query where={{ done: false }} />).map((todo) => (
    <Todo key={todo.id} {...todo} done created_at={now} />
  ));
};

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "react-pure-db-"));
  connection = new DatabaseSync(":memory:");
  mount(connection, models);
  db = new Database({
    connection,
    models,
    storage: new DiskStorage(directory),
    now: () => new Date("2026-01-01T00:00:00Z"),
  });
});

afterEach(async () => {
  connection.close();
  await rm(directory, { recursive: true });
});

const seed = () =>
  db.commit(
    <List id={1} name="home">
      <Todo id={1} title="milk" />
      <Todo id={2} title="eggs" done />
    </List>,
  );

const createFile = (content: string, name = "a.txt") => new File([content], name, { type: "text/plain" });

const listStoredFiles = () => readdir(directory);

class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render = () => (this.state.failed ? <List name="recovered" /> : this.props.children);
}

const Broken = () => {
  throw new Error("broken");
};

const LoadedList = ({ name }: { name: Promise<string> }) => <List name={use(name)} />;

const resolveLater = (value: string) => new Promise<string>((resolve) => setTimeout(resolve, 5, value));

const listNames = () => db.find(List).map(({ name }) => name);

const Name = createContext("default");

const NamedList = () => <List name={useContext(Name)} />;

const Uncached = () => <LoadedList name={resolveLater("never")} />;

describe("rows", () => {
  test("nesting fills foreign keys with ids assigned by the database", async () => {
    const { rows } = await db.commit(
      <List name="home">
        <Todo title="milk">
          <TodoTag name="food" />
        </Todo>
      </List>,
    );
    expect(rows.map(({ table }) => table)).toEqual(["lists", "todos", "todo_tags"]);
    expect(db.find(Todo)).toEqual([{ id: 1, list_id: 1, title: "milk", done: false, created_at: null }]);
    expect(db.find(TodoTag)).toEqual([{ todo_id: 1, name: "food" }]);
  });

  test("rendering what is already stored writes nothing", async () => {
    await seed();
    expect((await seed()).statements).toEqual([]);
  });

  test("only changed columns are updated", async () => {
    await seed();
    const { statements } = await db.commit(<Todo {...db.first(Todo)!} done />);
    expect(statements).toEqual([
      { sql: 'UPDATE "todos" SET "done" = ? WHERE "id" = ? RETURNING *', params: [1, 1] },
    ]);
  });

  test("moving an element moves the row", async () => {
    await seed();
    await db.commit(
      <List id={2} name="work">
        <Todo {...db.first(Todo)!} />
      </List>,
    );
    expect(db.find<RowTypes["todos"]>(<Todo.Query where={{ list_id: 2 }} />).map(({ title }) => title)).toEqual(["milk"]);
  });

  test("unmounting deletes the row", async () => {
    await seed();
    await db.commit(<Unmount><Todo id={1} /></Unmount>);
    expect(db.find(Todo).map(({ id }) => id)).toEqual([2]);
  });

  test("unknown columns, bare text and foreign elements are rejected", async () => {
    await expect(db.commit(<List {...{ 'x" = 1; --': 1 }} />)).rejects.toThrow("no column");
    await expect(db.commit(<>hello</>)).rejects.toThrow("cannot be stored");
    await expect(db.commit(<div />)).rejects.toThrow("not a table");
  });
});

describe("Collection", () => {
  test("rows that are not rendered are deleted, within the scope only", async () => {
    await seed();
    await db.commit(<List id={2} name="work"><Todo id={3} title="report" /></List>);
    await db.commit(
      <List id={1}>
        <Collection of={Todo}>
          <Todo id={2} title="six eggs" />
          <Todo title="bread" />
        </Collection>
      </List>,
    );
    expect(db.find(Todo).map(({ title }) => title)).toEqual(["six eggs", "report", "bread"]);
  });

  test("ids of another JavaScript type still identify the row", async () => {
    await seed();
    const { statements } = await db.commit(
      <Collection of={Todo} where={{ list_id: 1 }}>
        <Todo {...({ id: "1" } as object)} />
        <Todo id={2} />
      </Collection>,
    );
    expect(statements).toEqual([]);
  });

  test("an undefined condition is refused instead of matching every row", async () => {
    await seed();
    await expect(db.commit(<Collection of={Todo} where={{ list_id: undefined }} />)).rejects.toThrow("undefined");
    expect(() => db.find(<Todo.Query where={{ id: undefined }} />)).toThrow("undefined");
    expect(db.find(Todo)).toHaveLength(2);
  });
});

describe("transactions", () => {
  test("a failure rolls back everything before it", async () => {
    await expect(db.commit(<><List name="a" /><List name="a" /></>)).rejects.toThrow("UNIQUE");
    expect(db.find(List)).toEqual([]);
  });

  test("a nested failure renders the fallback and keeps its siblings", async () => {
    const { rows, statements } = await db.commit(
      <>
        <List name="a" />
        <Transaction fallback={<List name="fallback" />}>
          <List name="b" />
          <List name="a" />
        </Transaction>
      </>,
    );
    expect(db.find(List).map(({ name }) => name)).toEqual(["a", "fallback"]);
    expect(rows).toHaveLength(2);
    expect(statements).toHaveLength(2);
  });

  test("a callback sees its own writes and rolls back when it throws", async () => {
    const run = db.transaction(({ write }) => {
      write(<List name="a" />);
      expect(db.find(List)).toHaveLength(1);
      throw new Error("changed my mind");
    });
    await expect(run).rejects.toThrow("changed my mind");
    expect(db.find(List)).toEqual([]);
  });

  test("an asynchronous callback is refused", async () => {
    const run = db.transaction(async ({ write }) => {
      write(<List name="a" />);
    });
    await expect(run).rejects.toThrow("synchronous");
    expect(db.find(List)).toEqual([]);
  });

  test("a failed transaction does not block the next one", async () => {
    const results = await Promise.allSettled([
      db.commit(<List id={1} name="a" />),
      db.commit(<List id={2} name="a" />),
      db.commit(<List id={3} name="b" />),
    ]);
    expect(results.map(({ status }) => status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
  });

  test("plan reports the statements without running them for good", async () => {
    const { statements } = await db.plan(<List name="a" />);
    expect(statements).toHaveLength(1);
    expect(db.find(List)).toEqual([]);
  });
});

describe("rendering", () => {
  test("components read rows and the transaction clock through hooks", async () => {
    await seed();
    const { statements } = await db.commit(<CompleteAll />);
    expect(statements).toHaveLength(1);
    expect(db.first(Todo)).toMatchObject({ done: true, created_at: "2026-01-01T00:00:00.000Z" });
  });

  test("a component that renders something different each time is refused", async () => {
    let count = 0;
    const Counter = () => <List name={`list ${count++}`} />;
    await expect(db.commit(<Counter />)).rejects.toThrow("useNow");
    expect(db.find(List)).toEqual([]);
  });

  test("error boundaries work", async () => {
    await db.commit(<Boundary><Broken /></Boundary>);
    expect(db.find(List).map(({ name }) => name)).toEqual(["recovered"]);
  });
});

describe("waiting for promises", () => {
  test("a commit waits even without Suspense", async () => {
    await db.commit(<LoadedList name={resolveLater("loaded")} />);
    expect(listNames()).toEqual(["loaded"]);
  });

  test("the fallback of Suspense is never written", async () => {
    const LazyList = lazy(async () => ({ default: () => <List name="lazy" /> }));
    await db.commit(
      <>
        <Suspense fallback={<List name="fallback" />}>
          <LoadedList name={resolveLater("loaded")} />
        </Suspense>
        <Suspense fallback={<List name="fallback" />}>
          <LazyList />
        </Suspense>
      </>,
    );
    expect(listNames()).toEqual(["loaded", "lazy"]);
  });

  test("rows are not deleted while their replacement is loading", async () => {
    await seed();
    const run = db.commit(
      <Collection of={List}>
        <LoadedList name={resolveLater("loaded")} />
      </Collection>,
    );
    await Promise.resolve();
    expect(listNames()).toEqual(["home"]);
    await run;
    expect(listNames()).toEqual(["loaded"]);
  });

  test("a rejected promise fails the commit", async () => {
    const failure = new Promise<string>((_resolve, reject) => setTimeout(reject, 5, new Error("offline")));
    await expect(db.commit(<LoadedList name={failure} />)).rejects.toThrow("offline");
    expect(listNames()).toEqual([]);
  });

  test("a promise created on every render is refused", async () => {
    await expect(db.commit(<Uncached />)).rejects.toThrow("Create promises outside components");
    expect(listNames()).toEqual([]);
  });
});

test("context reaches rows", async () => {
  await db.commit(<Name value="provided"><NamedList /></Name>);
  expect(db.find(List)).toMatchObject([{ name: "provided" }]);
});

test("an error boundary does not catch a failed write", async () => {
  await seed();
  await expect(db.commit(<Boundary><List name="home" /></Boundary>)).rejects.toThrow("UNIQUE");
});

describe("files", () => {
  test("contents and metadata survive a round trip", async () => {
    await seed();
    await db.commit(<Todo id={1}><Attachment file={createFile("hello")} /></Todo>);
    const attachment = db.first(Attachment)!;
    expect(attachment.file).toMatchObject({ name: "a.txt", type: expect.stringContaining("text/plain"), size: 5 });
    expect(await (await db.storage.get(attachment.file.key)).text()).toBe("hello");
  });

  test("a rolled back upload leaves nothing behind", async () => {
    await expect(
      db.commit(<><List name="a"><Todo title="t"><Attachment file={createFile("x")} /></Todo></List><List name="a" /></>),
    ).rejects.toThrow("UNIQUE");
    expect(await listStoredFiles()).toEqual([]);
  });

  test("a rolled back delete keeps the file", async () => {
    await seed();
    await db.commit(<Todo id={1}><Attachment id={1} file={createFile("x")} /></Todo>);
    await expect(
      db.commit(<><Unmount><Attachment id={1} /></Unmount><List name="home" /></>),
    ).rejects.toThrow("UNIQUE");
    expect(await listStoredFiles()).toHaveLength(1);
  });

  test("replaced files and cascaded deletes are cleaned up", async () => {
    await seed();
    await db.commit(<Todo id={1}><Attachment id={1} file={createFile("old")} /></Todo>);
    await db.commit(<Attachment id={1} file={createFile("new")} />);
    expect(await listStoredFiles()).toHaveLength(1);
    await db.commit(<Unmount><List id={1} /></Unmount>);
    expect(db.find(Attachment)).toEqual([]);
    expect(await listStoredFiles()).toEqual([]);
  });

  test("identical contents are stored once and kept until the last reference goes away", async () => {
    await seed();
    await db.commit(<Todo id={1}><Attachment id={1} file={createFile("x")} /><Attachment id={2} file={createFile("x", "b.txt")} /></Todo>);
    expect(await listStoredFiles()).toHaveLength(1);
    await db.commit(<Unmount><Attachment id={1} /></Unmount>);
    expect(await listStoredFiles()).toHaveLength(1);
    await db.commit(<Unmount><Attachment id={2} /></Unmount>);
    expect(await listStoredFiles()).toEqual([]);
  });

  test("a file created on every run is refused instead of retried forever", async () => {
    await seed();
    const run = db.transaction(({ write }) => write(<Todo id={1}><Attachment file={createFile("x")} /></Todo>));
    await expect(run).rejects.toThrow("outside the transaction callback");
    expect(await listStoredFiles()).toEqual([]);
  });

  test("sweep deletes only unreferenced files", async () => {
    await seed();
    await db.commit(<Todo id={1}><Attachment file={createFile("x")} /></Todo>);
    const orphan = `sha256-${"0".repeat(64)}`;
    await db.storage.put(orphan, createFile("orphan"));
    expect(await db.sweep()).toEqual([orphan]);
    expect(await listStoredFiles()).toHaveLength(1);
  });

  test("storage keys cannot escape the directory", async () => {
    await expect(db.storage.get("../secret")).rejects.toThrow("Invalid storage key");
  });
});

test("a database that does not match the models is refused", () => {
  connection.exec("ALTER TABLE lists ADD COLUMN color TEXT");
  expect(() => new Database({ connection, models, storage: db.storage })).toThrow("Call mount() first");
});
