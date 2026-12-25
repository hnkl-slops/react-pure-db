import type { Database as WasmDatabase, Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import type { Connection, SqlValue } from "./connection.ts";

/** Gives a database of SQLite's WebAssembly build the interface of `node:sqlite`. */
export class WasmConnection implements Connection {
  readonly #sqlite: Sqlite3Static;
  readonly #database: WasmDatabase;

  constructor(sqlite: Sqlite3Static, database: WasmDatabase) {
    this.#sqlite = sqlite;
    this.#database = database;
  }

  get isTransaction(): boolean {
    return this.#sqlite.capi.sqlite3_get_autocommit(this.#database.pointer!) === 0;
  }

  exec(sql: string): void {
    this.#database.exec(sql);
  }

  prepare(sql: string): ReturnType<Connection["prepare"]> {
    const all = (...params: SqlValue[]) =>
      this.#database.exec({
        sql,
        // SQLite refuses to bind anything, even an empty list, to a statement without parameters.
        ...(params.length > 0 && { bind: params }),
        rowMode: "object",
        returnValue: "resultRows",
      });
    return { all, get: (...params) => all(...params)[0] };
  }
}
