"use client";

import { RotateCcw, Trash2 } from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { ListLabel } from "@/components/list-label";
import type { TodoItem } from "@/lib/board";
import { MobileMenu } from "./mobile-menu";
import { EMPTY_MESSAGES, HEADING_STYLE, TITLES } from "./task-list";
import { useWorkspace } from "./workspace";

export function Trash() {
  const { trash, run, backend } = useWorkspace();
  return (
    <main className="min-w-0">
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-28 sm:px-8 lg:pt-10">
        <header className="mb-5 flex items-center gap-2">
          <MobileMenu />
          <h1 className={HEADING_STYLE}>{TITLES.trash}</h1>
          {trash.length > 0 && (
            <ConfirmButton
              message={`ゴミ箱のタスク${trash.length}件を完全に削除しますか？元に戻せません。`}
              action="完全に削除"
              onConfirm={() => run({ type: "remove", ids: trash.map(({ id }) => id) }, () => backend.emptyTrash())}
              className="ml-auto flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-high hover:bg-side"
            >
              <Trash2 className="size-4" />
              空にする
            </ConfirmButton>
          )}
        </header>
        {trash.length === 0 && <p className="py-12 text-center text-quiet">{EMPTY_MESSAGES.trash}</p>}
        <ul>
          {trash.map((todo) => (
            <TrashRow key={todo.id} todo={todo} />
          ))}
        </ul>
      </div>
    </main>
  );
}

function TrashRow({ todo }: { todo: TodoItem }) {
  const { lists, run, restore, backend } = useWorkspace();
  const list = lists.find(({ id }) => id === todo.list_id);
  return (
    <li className="flex items-center gap-2 border-b border-line py-2 pl-3">
      <span className="min-w-0 flex-1 wrap-anywhere">{todo.title}</span>
      {list && (
        <span className="mr-2 hidden items-center gap-1.5 text-[13px] text-quiet sm:flex">
          <ListLabel list={list} />
        </span>
      )}
      <button
        type="button"
        onClick={() => restore([todo.id])}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-accent hover:bg-side"
      >
        <RotateCcw className="size-4" />
        元に戻す
      </button>
      <ConfirmButton
        label={`${todo.title}を完全に削除`}
        message={`「${todo.title}」を完全に削除しますか？元に戻せません。`}
        action="完全に削除"
        onConfirm={() => run({ type: "remove", ids: [todo.id] }, () => backend.purgeTodo(todo.id))}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-quiet hover:bg-side hover:text-high"
      >
        <Trash2 className="size-4" />
      </ConfirmButton>
    </li>
  );
}
