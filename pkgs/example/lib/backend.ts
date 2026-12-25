import type { Rows } from "react-pure-db";
import type { AttachmentRow, ListRow, TodoInput, TodoItem } from "./board";

export interface BoardData {
  lists: ListRow[];
  todos: TodoItem[];
  commits: Rows["commits"][];
}

export interface ActionResult {
  /** A message for the user, or `null` after success. */
  error: string | null;
  /** The id of the first row that was written. */
  id?: number;
}

export interface Writes {
  createList(name: string): Promise<ActionResult>;
  renameList(id: number, name: string): Promise<ActionResult>;
  deleteList(id: number): Promise<ActionResult>;
  /** Without a list, the todo goes to the inbox. */
  createTodo(listId: number | null, input: TodoInput): Promise<ActionResult>;
  updateTodo(id: number, changes: Partial<TodoInput>): Promise<ActionResult>;
  trashTodos(ids: number[]): Promise<ActionResult>;
  restoreTodos(ids: number[]): Promise<ActionResult>;
  purgeTodo(id: number): Promise<ActionResult>;
  emptyTrash(): Promise<ActionResult>;
  moveTodo(id: number, listId: number, beforeId: number | null): Promise<ActionResult>;
  attachFiles(id: number, files: File[]): Promise<ActionResult>;
  deleteAttachment(id: number): Promise<ActionResult>;
}

/** Where the screen keeps its data. */
export interface Backend extends Writes {
  /** Must return the same promise for the same attachment, because components wait for it with `use`. */
  getFileUrl(attachment: AttachmentRow): string | Promise<string>;
}
