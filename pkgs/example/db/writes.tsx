import type { ReactElement } from "react";
import type { Database } from "react-pure-db";
import type { ActionResult, Writes } from "@/lib/backend";
import {
  AttachFiles,
  CreateList,
  CreateTodo,
  DeleteAttachment,
  DeleteList,
  EmptyTrash,
  MoveTodo,
  PurgeTodo,
  RecordCommit,
  RenameList,
  RestoreTodos,
  TrashTodos,
  UpdateTodo,
  UserError,
} from "./transactions";

/** Everything the app writes goes through these functions, whichever database they are given. */
export function createWrites(database: Database): Writes {
  return {
    createList: (name) => commit("CreateList", <CreateList name={name} />),
    renameList: (id, name) => commit("RenameList", <RenameList id={id} name={name} />),
    deleteList: (id) => commit("DeleteList", <DeleteList id={id} />),
    createTodo: (listId, input) => commit("CreateTodo", <CreateTodo listId={listId} input={input} />),
    updateTodo: (id, changes) => commit("UpdateTodo", <UpdateTodo id={id} changes={changes} />),
    trashTodos: (ids) => commit("TrashTodos", <TrashTodos ids={ids} />),
    restoreTodos: (ids) => commit("RestoreTodos", <RestoreTodos ids={ids} />),
    purgeTodo: (id) => commit("PurgeTodo", <PurgeTodo id={id} />),
    emptyTrash: () => commit("EmptyTrash", <EmptyTrash />),
    moveTodo: (id, listId, beforeId) => commit("MoveTodo", <MoveTodo id={id} listId={listId} beforeId={beforeId} />),
    attachFiles: (id, files) => commit("AttachFiles", <AttachFiles id={id} files={files} />),
    deleteAttachment: (id) => commit("DeleteAttachment", <DeleteAttachment id={id} />),
  };

  /** Writes an element together with its history entry. */
  async function commit(component: string, element: ReactElement): Promise<ActionResult> {
    try {
      const { rows } = await database.transaction(({ write }) => {
        const result = write(element);
        write(<RecordCommit component={component} statements={JSON.stringify(result.statements)} />);
        return result;
      });
      return { error: null, id: rows[0]?.row.id as number | undefined };
    } catch (error) {
      if (error instanceof UserError) return { error: error.message };
      if (error instanceof Error && error.message.includes("UNIQUE constraint failed: lists.name")) {
        return { error: "同じ名前のリストがあります。" };
      }
      throw error;
    }
  }
}
