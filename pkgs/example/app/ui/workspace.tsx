"use client";

import { createContext, startTransition, useContext, useMemo, useOptimistic, useState } from "react";
import type { Rows } from "react-pure-db";
import { Toast } from "@/components/toast";
import type { Notice } from "@/components/toast";
import type { ActionResult, Backend, BoardData } from "@/lib/backend";
import { applyChange } from "@/lib/board";
import type { Change, ListRow, TodoInput, TodoItem, View } from "@/lib/board";
import { DragBoard } from "./drag-board";
import { Sidebar } from "./sidebar";
import { TaskList } from "./task-list";
import { Trash } from "./trash";

interface WorkspaceState {
  backend: Backend;
  view: View;
  lists: ListRow[];
  /** Includes changes that the server has not confirmed yet. */
  todos: TodoItem[];
  /** Deleted todos, latest first. */
  trash: TodoItem[];
  allTags: string[];
  commits: Rows["commits"][];
  today: string;
  /** Shows a change at once, writes it, and takes it back with a message if the write fails. */
  run: (change: Change | null, write: () => Promise<ActionResult>, onSuccess?: (id?: number) => void) => void;
  update: (id: number, changes: Partial<TodoInput>) => void;
  setDone: (todo: TodoItem, done: boolean) => void;
  moveToTrash: (todos: TodoItem[]) => void;
  restore: (ids: number[]) => void;
}

const WorkspaceContext = createContext<WorkspaceState | null>(null);

export function useWorkspace(): WorkspaceState {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace must be used inside <Workspace>.");
  return workspace;
}

interface WorkspaceProps {
  backend: Backend;
  board: BoardData;
  view: View;
  today: string;
}

export function Workspace({ backend, board, view, today }: WorkspaceProps) {
  const { lists, commits } = board;
  const [allTodos, applyOptimistically] = useOptimistic(board.todos, applyChange);
  const [notice, setNotice] = useState<Notice | null>(null);

  const state = useMemo<WorkspaceState>(() => {
    const run: WorkspaceState["run"] = (change, write, onSuccess) => {
      startTransition(async () => {
        if (change) applyOptimistically(change);
        const { error, id } = await write();
        if (error) setNotice({ message: error });
        else onSuccess?.(id);
      });
    };
    const update: WorkspaceState["update"] = (id, changes) =>
      run({ type: "update", id, changes }, () => backend.updateTodo(id, changes));
    const restore: WorkspaceState["restore"] = (ids) =>
      run({ type: "trash", ids, deletedAt: null }, () => backend.restoreTodos(ids));
    const todos = allTodos.filter((todo) => todo.deleted_at === null);
    return {
      backend,
      view,
      lists,
      todos,
      trash: allTodos
        .filter((todo) => todo.deleted_at !== null)
        .toSorted((left, right) => right.deleted_at!.localeCompare(left.deleted_at!)),
      allTags: [...new Set(todos.flatMap(({ tags }) => tags))].toSorted((left, right) => left.localeCompare(right, "ja")),
      commits,
      today,
      run,
      update,
      restore,
      moveToTrash: (deleted) => {
        const ids = deleted.map(({ id }) => id);
        run({ type: "trash", ids, deletedAt: new Date().toISOString() }, () => backend.trashTodos(ids));
        const name = deleted.length === 1 ? `「${deleted[0]!.title}」` : `${deleted.length}件`;
        setNotice({ message: `${name}をゴミ箱に移しました`, undo: () => restore(ids) });
      },
      setDone: (todo, done) => {
        update(todo.id, { done });
        if (done) setNotice({ message: `「${todo.title}」を完了しました`, undo: () => update(todo.id, { done: false }) });
      },
    };
  }, [backend, view, lists, allTodos, commits, today, applyOptimistically]);

  return (
    <WorkspaceContext value={state}>
      <DragBoard>
        <div className="grid min-h-dvh lg:grid-cols-[17rem_minmax(0,1fr)]">
          <div className="sticky top-0 hidden h-dvh overflow-y-auto border-r border-line bg-side lg:block">
            <Sidebar />
          </div>
          {view.type === "trash" ? <Trash /> : <TaskList key={JSON.stringify(view)} />}
        </div>
      </DragBoard>
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-30 flex justify-center">
        {notice && <Toast key={notice.message} notice={notice} onClose={() => setNotice(null)} />}
      </div>
    </WorkspaceContext>
  );
}
