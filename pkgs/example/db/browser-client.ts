import type { Backend, BoardData, Writes } from "@/lib/backend";
import type { WorkerReply, WorkerRequest } from "./browser-protocol";

const WRITES = [
  "createList",
  "renameList",
  "deleteList",
  "createTodo",
  "updateTodo",
  "trashTodos",
  "restoreTodos",
  "purgeTodo",
  "emptyTrash",
  "moveTodo",
  "attachFiles",
  "deleteAttachment",
] satisfies (keyof Writes)[];

export interface BrowserBackend extends Backend {
  load(): Promise<void>;
}

/** Reports the data to `onChange` after every call. */
export function connectBrowserDatabase(onChange: (board: BoardData) => void): BrowserBackend {
  const call = async (method: WorkerRequest["method"], ...args: unknown[]) => {
    const { value, board } = await callWorker(method, args);
    onChange(board);
    return value;
  };
  const writes = Object.fromEntries(
    WRITES.map((method) => [method, (...args: unknown[]) => call(method, ...args)]),
  ) as unknown as Writes;
  const urls = new Map<number, Promise<string>>();

  return {
    ...writes,
    load: async () => {
      await call("load");
    },
    getFileUrl: ({ id, file }) => {
      const url = urls.get(id) ?? loadFileUrl(id, file.type);
      urls.set(id, url);
      return url;
    },
  };
}

async function loadFileUrl(attachmentId: number, type: string): Promise<string> {
  const { value } = await callWorker("readFile", [attachmentId]);
  return URL.createObjectURL(new Blob([value as Blob], { type }));
}

type Success = Extract<WorkerReply, { board: BoardData }>;

const pending = new Map<number, PromiseWithResolvers<Success>>();
let worker: Worker | undefined;
let lastId = 0;

function callWorker(method: WorkerRequest["method"], args: unknown[]): Promise<Success> {
  // The database can be opened only once, so all components of the page share a worker that lives as long as the page.
  worker ??= startWorker();
  const id = ++lastId;
  const reply = Promise.withResolvers<Success>();
  pending.set(id, reply);
  worker.postMessage({ id, method, args } satisfies WorkerRequest);
  return reply.promise;
}

function startWorker(): Worker {
  const started = new Worker(new URL("./browser-worker.ts", import.meta.url), { type: "module" });
  started.addEventListener("message", ({ data }: MessageEvent<WorkerReply>) => {
    const reply = pending.get(data.id);
    pending.delete(data.id);
    if ("error" in data) reply?.reject(new Error(data.error));
    else reply?.resolve(data);
  });
  started.addEventListener("error", ({ message }) => {
    for (const reply of pending.values()) reply.reject(new Error(message));
    pending.clear();
  });
  return started;
}
