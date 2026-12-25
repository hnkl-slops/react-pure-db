import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { beforeEach, expect, test } from "vitest";
import { Collection, Column, Database, defineModel, mount, Table, Transaction, Unmount } from "../src/index.ts";
import type { FileStorage, StoredFile } from "../src/index.ts";
import { WasmConnection } from "../src/wasm-connection.ts";

declare module "../src/model.ts" {
  interface Rows {
    albums: { id: number; name: string; is_public: boolean };
    photos: { id: number; album_id: number; file: StoredFile; thumbnail: Uint8Array | null };
  }
}

const Album = defineModel(
  "albums",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="name" type="TEXT" unique />
    <Column name="is_public" type="BOOLEAN" default={false} />
  </Table>,
);
const Photo = defineModel(
  "photos",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="album_id" type="INTEGER" references="albums.id" onDelete="cascade" />
    <Column name="file" type="FILE" />
    <Column name="thumbnail" type="BLOB" nullable />
  </Table>,
);
const models = { Album, Photo };

class MemoryStorage implements FileStorage {
  readonly files = new Map<string, Blob>();
  async put(key: string, content: Blob) {
    this.files.set(key, content);
  }
  async get(key: string) {
    return this.files.get(key)!;
  }
  async delete(key: string) {
    this.files.delete(key);
  }
  async list() {
    return [...this.files.keys()];
  }
}

const sqlite = await sqlite3InitModule();

let connection: WasmConnection;
let storage: MemoryStorage;
let db: Database;

beforeEach(() => {
  connection = new WasmConnection(sqlite, new sqlite.oo1.DB(":memory:"));
  mount(connection, models);
  storage = new MemoryStorage();
  db = new Database({ connection, models, storage });
});

test("the schema that was just mounted is recognized", () => {
  expect(mount(connection, models)).toBe(false);
});

test("rows, booleans, bytes and files survive a round trip", async () => {
  const thumbnail = new Uint8Array([0, 1, 255]);
  const album = (
    <Album id={1} name="summer" is_public>
      <Photo id={1} file={new File(["sea"], "sea.jpg")} thumbnail={thumbnail} />
    </Album>
  );
  await db.commit(album);
  expect(db.first(Album)).toEqual({ id: 1, name: "summer", is_public: true });
  const photo = db.first(Photo)!;
  expect(photo.thumbnail).toEqual(thumbnail);
  expect(await (await db.storage.get(photo.file.key)).text()).toBe("sea");
  expect((await db.commit(album)).statements).toEqual([]);
});

test("a failed transaction leaves neither rows nor files", async () => {
  const run = db.commit(
    <>
      <Album name="a"><Photo file={new Blob(["x"])} /></Album>
      <Album name="a" />
    </>,
  );
  await expect(run).rejects.toThrow("UNIQUE");
  expect(connection.isTransaction).toBe(false);
  expect(db.find(Album)).toEqual([]);
  expect(storage.files.size).toBe(0);
});

test("nested transactions, collections and cascades work", async () => {
  await db.commit(
    <>
      <Album id={1} name="a"><Photo file={new Blob(["x"])} /></Album>
      <Transaction fallback={<Album name="fallback" />}><Album name="a" /></Transaction>
    </>,
  );
  await db.commit(<Collection of={Album}><Album id={1} /></Collection>);
  expect(db.find(Album).map(({ name }) => name)).toEqual(["a"]);
  await db.commit(<Unmount><Album id={1} /></Unmount>);
  expect(db.find(Photo)).toEqual([]);
  expect(storage.files.size).toBe(0);
});
