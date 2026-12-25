"use client";

import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronRight, Search, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { groupTodos, isInView } from "@/lib/board";
import type { Group, TodoItem, View } from "@/lib/board";
import { formatMonthDay } from "@/lib/dates";
import { QuickAdd } from "./quick-add";
import { MobileMenu } from "./mobile-menu";
import { TaskRow } from "./task-row";
import { useWorkspace } from "./workspace";

export const TITLES = { today: "今日", upcoming: "予定", all: "すべて", trash: "ゴミ箱" };

export const EMPTY_MESSAGES: Record<View["type"], string> = {
  today: "今日やることはありません。",
  upcoming: "明日以降の予定はありません。",
  all: "タスクはまだありません。上の欄から追加できます。",
  list: "このリストは空です。上の欄から追加できます。",
  trash: "ゴミ箱は空です。",
  tag: "このタグの付いた未完了のタスクはありません。",
};

export function TaskList() {
  const { view, lists, todos, today } = useWorkspace();
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const quickAdd = useRef<HTMLInputElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focusByShortcut = (event: KeyboardEvent) => {
      const isTyping = (event.target as Element).closest("input, textarea, dialog, [popover]");
      if (isTyping || event.metaKey || event.ctrlKey || event.altKey) return;
      const input = { n: quickAdd, "/": search }[event.key]?.current;
      if (!input) return;
      event.preventDefault();
      input.focus();
    };
    document.addEventListener("keydown", focusByShortcut);
    return () => document.removeEventListener("keydown", focusByShortcut);
  }, []);

  const visible = todos.filter((todo) => isInView(todo, view, today) && matchesQuery(todo, query));
  const groups = groupTodos(visible.filter(({ done }) => !done), view, lists, today);
  const completed = visible.filter(({ done }) => done);
  const isSortable = view.type === "list" || view.type === "all";

  return (
    <main className="min-w-0">
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-28 sm:px-8 lg:pt-10">
        <header className="mb-5 flex items-center gap-2">
          <MobileMenu />
          <Heading />
          <label className="ml-auto flex h-9 w-36 shrink-0 items-center gap-2 rounded-lg bg-side px-2.5 transition-[width] focus-within:w-52 focus-within:ring-2 focus-within:ring-accent">
            <Search className="size-4 shrink-0 text-quiet" />
            <input
              ref={search}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="検索"
              aria-label="この画面のタスクを検索"
              className="min-w-0 flex-1 bg-transparent text-sm placeholder:text-quiet focus:outline-none"
            />
          </label>
        </header>

        <QuickAdd inputRef={quickAdd} />

        <div className="mt-6 grid gap-7">
          {groups.map((group) => (
            <TaskGroup key={group.key} group={group} isSortable={isSortable} openId={openId} onOpen={setOpenId} />
          ))}
          {groups.length === 0 && (
            <p className="py-12 text-center text-quiet">
              {query ? `「${query}」に合う未完了のタスクはありません。` : EMPTY_MESSAGES[view.type]}
            </p>
          )}
          {completed.length > 0 && <Completed todos={completed} openId={openId} onOpen={setOpenId} />}
        </div>
      </div>
    </main>
  );
}

function matchesQuery({ title, notes, tags }: TodoItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return [title, notes, ...tags].some((text) => text.toLowerCase().includes(needle));
}

export const HEADING_STYLE = "min-w-0 text-2xl font-bold tracking-tight";

function Heading() {
  const { view, lists, today, run, backend } = useWorkspace();
  const router = useRouter();
  if (view.type === "tag") return <h1 className={`${HEADING_STYLE} truncate`}>#{view.name}</h1>;
  if (view.type !== "list") {
    return (
      <h1 className={`${HEADING_STYLE} flex items-baseline gap-3`}>
        {TITLES[view.type]}
        {view.type === "today" && (
          <span className="text-sm font-medium text-quiet">{formatMonthDay(today)}</span>
        )}
      </h1>
    );
  }

  const list = lists.find(({ id }) => id === view.id);
  if (!list) return null;
  return (
    <>
      <h1 className="min-w-0 flex-1">
        <input
          key={list.name}
          aria-label="リストの名前"
          defaultValue={list.name}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
          }}
          onBlur={(event) => {
            const name = event.target.value.trim();
            if (name === "") event.target.value = list.name;
            else if (name !== list.name) run(null, () => backend.renameList(list.id, name));
          }}
          className={`${HEADING_STYLE} -ml-2 w-full truncate rounded-lg bg-transparent px-2 py-1 hover:bg-side focus:bg-side focus:outline-none`}
        />
      </h1>
      <ConfirmButton
        label="リストを削除"
        message={`「${list.name}」と中のタスクを、ゴミ箱の分も含めて削除しますか？元に戻せません。`}
        action="リストを削除"
        onConfirm={() => run(null, () => backend.deleteList(list.id), () => router.push("?"))}
        className="grid size-9 shrink-0 place-items-center rounded-lg text-quiet hover:bg-side hover:text-high"
      >
        <Trash2 className="size-4" />
      </ConfirmButton>
    </>
  );
}

interface OpenState {
  openId: number | null;
  onOpen: (id: number | null) => void;
}

function TaskGroup({ group, isSortable, openId, onOpen }: { group: Group; isSortable: boolean } & OpenState) {
  const { view } = useWorkspace();
  const ids = group.items.map(({ id }) => id);
  return (
    <section>
      {group.title && (
        <h2 className={`flex gap-2 border-b border-line pb-2 text-sm font-bold ${group.isUrgent ? "text-high" : ""}`}>
          {group.title}
          <span className="font-medium text-quiet">{group.items.length}</span>
        </h2>
      )}
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul>
          {group.items.map((todo) => (
            <TaskRow
              key={todo.id}
              todo={todo}
              siblingIds={isSortable ? ids : null}
              showsList={view.type !== "list" && view.type !== "all"}
              isOpen={todo.id === openId}
              onOpen={onOpen}
            />
          ))}
        </ul>
      </SortableContext>
    </section>
  );
}

function Completed({ todos, openId, onOpen }: { todos: TodoItem[] } & OpenState) {
  const { view, moveToTrash } = useWorkspace();
  return (
    <details className="group">
      <summary className="flex h-9 w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg pr-3 pl-1.5 text-sm font-bold text-quiet hover:bg-side [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
        完了
        <span className="font-medium">{todos.length}</span>
      </summary>
      <ul>
        {todos.map((todo) => (
          <TaskRow
            key={todo.id}
            todo={todo}
            siblingIds={null}
            showsList={view.type !== "list"}
            isOpen={todo.id === openId}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {view.type === "list" && (
        <button
          type="button"
          onClick={() => moveToTrash(todos)}
          className="mt-2 flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-quiet hover:bg-side hover:text-high"
        >
          <Trash2 className="size-4" />
          完了分をすべて削除
        </button>
      )}
    </details>
  );
}
