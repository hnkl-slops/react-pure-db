import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Database, mount } from "react-pure-db";
import { DiskStorage } from "react-pure-db/node";
import * as models from "./models";

function openDatabase(): Database {
  const directory = process.env.DATA_DIR ?? join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });

  const connection = new DatabaseSync(join(directory, "todo.db"));
  connection.exec("PRAGMA journal_mode = WAL");
  mount(connection, models);

  const database = new Database({ connection, models, storage: new DiskStorage(join(directory, "files")) });
  // Files outlive the rows that a remount or a crash took away.
  database.sweep().catch(console.error);
  return database;
}

const shared = globalThis as typeof globalThis & { exampleDatabase?: Database };

/** Returns the process-wide database. Writes are serialized per instance, so hot reloads must not open a second one. */
export function getDatabase(): Database {
  shared.exampleDatabase ??= openDatabase();
  return shared.exampleDatabase;
}
