import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import type { Connection } from "./connection.ts";
import { assertStorageKey, isStorageKey } from "./storage.ts";
import type { FileStorage } from "./storage.ts";
import { WasmConnection } from "./wasm-connection.ts";

/** Opens a database in the origin private file system. Works only in a worker, and only in one tab at a time. */
export async function openOpfsDatabase(name: string): Promise<Connection> {
  const sqlite = await sqlite3InitModule();
  const pool = await sqlite
    .installOpfsSAHPoolVfs({
      directory: `/react-pure-db/${name}`,
      // The default deletes the stored database when another tab has it open.
      preserveOnInitFailure: true,
    })
    .catch((cause: unknown) => {
      throw new Error(`Could not open "${name}". It may be open in another tab.`, { cause });
    });
  return new WasmConnection(sqlite, new pool.OpfsSAHPoolDb(`/${name}`));
}

/** Keeps files in a directory of the origin private file system. */
export class OpfsStorage implements FileStorage {
  readonly #name: string;

  constructor(name: string) {
    this.#name = name;
  }

  async put(key: string, content: Blob): Promise<void> {
    assertStorageKey(key);
    const file = await (await this.#openDirectory()).getFileHandle(key, { create: true });
    // The file takes its content only when the stream is closed, so an interrupted write leaves no partial content.
    await content.stream().pipeTo(await file.createWritable());
  }

  async get(key: string): Promise<Blob> {
    assertStorageKey(key);
    return (await (await this.#openDirectory()).getFileHandle(key)).getFile();
  }

  async delete(key: string): Promise<void> {
    assertStorageKey(key);
    try {
      await (await this.#openDirectory()).removeEntry(key);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "NotFoundError")) throw error;
    }
  }

  async list(): Promise<string[]> {
    const names = await Array.fromAsync((await this.#openDirectory()).keys());
    return names.filter(isStorageKey).toSorted();
  }

  async #openDirectory(): Promise<FileSystemDirectoryHandle> {
    return (await navigator.storage.getDirectory()).getDirectoryHandle(this.#name, { create: true });
  }
}
