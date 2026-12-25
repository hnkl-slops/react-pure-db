"use client";

import { useDroppable } from "@dnd-kit/core";
import { CalendarRange, Database, Layers, Sun, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useId } from "react";
import type { ReactNode } from "react";
import { Drawer } from "@/components/drawer";
import { ListLabel } from "@/components/list-label";
import { NavLink } from "@/components/nav-link";
import { TagLink } from "@/components/tag-link";
import { isInView } from "@/lib/board";
import type { View } from "@/lib/board";
import { hasServerDatabase } from "@/lib/environment";
import type { DragData } from "./drag-board";
import { History } from "./history";
import { NewListInput } from "./new-list-input";
import { useWorkspace } from "./workspace";

export function Sidebar() {
  const { view, lists, todos, trash, allTags, commits, today } = useWorkspace();
  const router = useRouter();
  const countOpenTodos = (target: View) => todos.filter((todo) => !todo.done && isInView(todo, target, today)).length;
  const hasOverdue = todos.some((todo) => !todo.done && todo.due_on !== null && todo.due_on < today);

  return (
    <nav aria-label="表示の切り替え" className="flex min-h-full w-68 flex-col gap-6 p-3 pt-5">
      <ul className="grid gap-0.5">
        <DropTarget data={{ type: "today", name: "今日" }}>
          <NavLink query={{}} isCurrent={view.type === "today"} count={countOpenTodos({ type: "today" })} isUrgent={hasOverdue}>
            <Sun />
            今日
          </NavLink>
        </DropTarget>
        <li>
          <NavLink query={{ view: "upcoming" }} isCurrent={view.type === "upcoming"} count={countOpenTodos({ type: "upcoming" })}>
            <CalendarRange />
            予定
          </NavLink>
        </li>
        <li>
          <NavLink query={{ view: "all" }} isCurrent={view.type === "all"} count={countOpenTodos({ type: "all" })}>
            <Layers />
            すべて
          </NavLink>
        </li>
        <DropTarget data={{ type: "trash", name: "ゴミ箱" }}>
          <NavLink query={{ view: "trash" }} isCurrent={view.type === "trash"} count={trash.length}>
            <Trash2 />
            ゴミ箱
          </NavLink>
        </DropTarget>
      </ul>

      <section aria-labelledby="lists-heading">
        <h2 id="lists-heading" className="px-2.5 pb-1.5 text-sm font-bold text-quiet">
          リスト
        </h2>
        <ul className="grid gap-0.5">
          {lists.map((list) => (
            <DropTarget key={list.id} data={{ type: "list", id: list.id, name: list.name }}>
              <NavLink
                query={{ list: String(list.id) }}
                isCurrent={view.type === "list" && view.id === list.id}
                count={countOpenTodos({ type: "list", id: list.id })}
              >
                <ListLabel list={list} />
              </NavLink>
            </DropTarget>
          ))}
        </ul>
        <NewListInput onCreate={(id) => router.push(`?list=${id}`)} />
      </section>

      {allTags.length > 0 && (
        <section aria-labelledby="tags-heading">
          <h2 id="tags-heading" className="px-2.5 pb-2 text-sm font-bold text-quiet">
            タグ
          </h2>
          <ul className="flex flex-wrap gap-1.5 px-2.5">
            {allTags.map((tag) => (
              <li key={tag} className="flex">
                <TagLink name={tag} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-auto grid gap-2">
        {hasServerDatabase && <BackendSwitch />}
        <Drawer
          label="SQL履歴"
          side="right"
          triggerClassName="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-quiet hover:bg-line/70 [&>svg]:size-4"
          trigger={
            <>
              <Database />
              SQL履歴
            </>
          }
        >
          <History commits={commits} />
        </Drawer>
      </div>
    </nav>
  );
}

function DropTarget({ data, children }: { data: DragData; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: useId(), data });
  return (
    <li ref={setNodeRef} className={`rounded-lg transition ${isOver ? "bg-accent/15 ring-2 ring-accent" : ""}`}>
      {children}
    </li>
  );
}

const BACKENDS = [
  { path: "/", name: "このブラウザ" },
  { path: "/server", name: "サーバー" },
];

function BackendSwitch() {
  const current = usePathname();
  return (
    <div role="group" aria-label="保存先" className="flex rounded-lg bg-line/60 p-1 text-sm">
      {BACKENDS.map(({ path, name }) => (
        <Link
          key={path}
          href={path}
          aria-current={path === current ? "true" : undefined}
          className="flex-1 rounded-md py-1 text-center text-quiet aria-[current]:bg-surface aria-[current]:font-bold aria-[current]:text-ink"
        >
          {name}
        </Link>
      ))}
    </div>
  );
}
