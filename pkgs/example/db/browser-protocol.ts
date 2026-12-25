import type { BoardData, Writes } from "@/lib/backend";

/** Calls a write by name, or one of the two reads. */
export interface WorkerRequest {
  id: number;
  method: keyof Writes | "load" | "readFile";
  args: unknown[];
}

export type WorkerReply = { id: number } & (
  | {
      value: unknown;
      /** The data after the call. */
      board: BoardData;
    }
  | { error: string }
);
