/// <reference lib="webworker" />
import { Database, mount } from "react-pure-db";
import { openOpfsDatabase, OpfsStorage } from "react-pure-db/browser";
import type { ActionResult } from "@/lib/backend";
import type { WorkerReply, WorkerRequest } from "./browser-protocol";
import * as models from "./models";
import { readBoard } from "./reads";
import { createWrites } from "./writes";

const opening = openDatabase();

// Messages may arrive while the database is still opening, so the handler is registered first and waits.
self.addEventListener("message", async ({ data: { id, method, args } }: MessageEvent<WorkerRequest>) => {
  try {
    const database = await opening;
    const value = await run(database, method, args);
    reply({ id, value, board: readBoard(database) });
  } catch (error) {
    reply({ id, error: error instanceof Error ? error.message : String(error) });
  }
});

async function openDatabase(): Promise<Database> {
  const connection = await openOpfsDatabase("todo.db");
  mount(connection, models);
  return new Database({ connection, models, storage: new OpfsStorage("todo-files") });
}

function run(database: Database, method: WorkerRequest["method"], args: unknown[]): Promise<unknown> | null {
  if (method === "load") return null;
  if (method === "readFile") return readFile(database, args[0] as number);
  const write = createWrites(database)[method] as (...values: unknown[]) => Promise<ActionResult>;
  return write(...args);
}

async function readFile(database: Database, attachmentId: number): Promise<Blob> {
  const attachment = database.find(models.Attachment).find(({ id }) => id === attachmentId);
  if (!attachment) throw new Error("添付ファイルが見つかりません。");
  return database.storage.get(attachment.file.key);
}

function reply(message: WorkerReply): void {
  self.postMessage(message);
}
