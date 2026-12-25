"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Paperclip, StickyNote } from "lucide-react";
import { useState, useTransition } from "react";
import type { DragEvent } from "react";
import { CheckButton } from "@/components/check-button";
import { getDueColor } from "@/components/due-picker";
import { ListLabel } from "@/components/list-label";
import { PRIORITY_COLORS } from "@/components/priority-picker";
import { TagLink } from "@/components/tag-link";
import type { TodoItem } from "@/lib/board";
import { formatDate } from "@/lib/dates";
import type { DragData } from "./drag-board";
import { TaskEditor } from "./task-editor";
import { useWorkspace } from "./workspace";

const LEAVE_DURATION = 420;

interface TaskRowProps {
  todo: TodoItem;
  /** The order of the rows around this one, or `null` where it cannot be changed. */
  siblingIds: number[] | null;
  showsList: boolean;
  isOpen: boolean;
  onOpen: (id: number | null) => void;
}

export function TaskRow({ todo, siblingIds, showsList, isOpen, onOpen }: TaskRowProps) {
  const { setDone } = useWorkspace();
  const [isLeaving, setIsLeaving] = useState(false);
  const { isOver: isFileOver, isUploading, handlers } = useFileDrop(todo.id);
  const isSaving = todo.id < 0;
  const data: DragData = { type: "todo", id: todo.id, name: todo.title, listId: todo.list_id, siblingIds };
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: todo.id,
    data,
    disabled: { draggable: isOpen || isSaving, droppable: siblingIds === null },
  });

  const toggle = () => {
    if (todo.done) {
      setDone(todo, false);
      return;
    }
    // The row stays long enough to show the check mark before it folds away.
    setIsLeaving(true);
    setTimeout(() => setDone(todo, true), LEAVE_DURATION);
  };

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      {...handlers}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`group/row relative ${isDragging ? "opacity-30" : ""} ${isSaving ? "pointer-events-none opacity-60" : ""}`}
    >
      <div
        className={`grid transition-[grid-template-rows,opacity] delay-150 duration-250 ${isLeaving ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]"}`}
      >
        <div className={`min-h-0 ${isLeaving ? "overflow-hidden" : ""}`}>
          <div
            className={
              isOpen
                ? "relative z-20 my-2 flex gap-3 rounded-xl bg-raised px-3 py-3 shadow-raised"
                : "relative flex gap-3 border-b border-line px-3 py-2.5 transition-colors hover:bg-side"
            }
          >
            {!isOpen && (
              <button
                type="button"
                ref={setActivatorNodeRef}
                {...attributes}
                aria-label={`${todo.title}を動かす`}
                className="absolute top-2 -left-5 z-10 hidden h-7 w-5 cursor-grab place-items-center rounded text-quiet opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 sm:grid"
              >
                <GripVertical className="size-4" />
              </button>
            )}
            <CheckButton
              label={todo.title}
              isChecked={todo.done || isLeaving}
              color={PRIORITY_COLORS[todo.priority]!}
              onToggle={toggle}
            />
            {isOpen ? <TaskEditor todo={todo} onClose={() => onOpen(null)} /> : <Summary todo={todo} showsList={showsList} onOpen={() => onOpen(todo.id)} />}
          </div>
        </div>
      </div>
      {(isFileOver || isUploading) && (
        <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-2 rounded-lg bg-solid text-sm font-bold text-white">
          <Paperclip className="size-4" />
          {isUploading ? "添付しています" : "ここに落として添付"}
        </p>
      )}
    </li>
  );
}

function Summary({ todo, showsList, onOpen }: { todo: TodoItem; showsList: boolean; onOpen: () => void }) {
  const { lists, today } = useWorkspace();
  const list = lists.find(({ id }) => id === todo.list_id);
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
      <button
        type="button"
        onClick={onOpen}
        // The button covers the row, so a click anywhere but on a control opens it.
        className={`min-w-40 flex-1 text-left leading-6 wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent ${todo.done ? "text-quiet line-through" : ""}`}
      >
        {todo.title}
      </button>
      <span className="flex flex-wrap items-center gap-2 text-[13px] text-quiet [&>svg]:size-3.5">
        {todo.notes && <StickyNote role="img" aria-label="メモあり" />}
        {todo.attachments.length > 0 && (
          <span className="flex items-center gap-1 [&>svg]:size-3.5">
            <Paperclip role="img" aria-label="添付" />
            {todo.attachments.length}
          </span>
        )}
        {todo.tags.length > 0 && (
          <span className="relative z-10 flex flex-wrap gap-1">
            {todo.tags.map((tag) => (
              <TagLink key={tag} name={tag} />
            ))}
          </span>
        )}
        {showsList && list && (
          <span className="flex items-center gap-1.5">
            <ListLabel list={list} />
          </span>
        )}
        {todo.due_on && (
          <span className={`font-medium ${todo.done ? "" : getDueColor(todo.due_on, today)}`}>{formatDate(todo.due_on, today)}</span>
        )}
      </span>
    </div>
  );
}

function useFileDrop(todoId: number) {
  const { run, backend } = useWorkspace();
  const [isOver, setIsOver] = useState(false);
  const [isUploading, startUpload] = useTransition();

  const handlers = {
    onDragOver: (event: DragEvent) => setIsOver(event.dataTransfer.types.includes("Files")),
    onDragLeave: (event: DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOver(false);
    },
    onDrop: (event: DragEvent) => {
      setIsOver(false);
      if (event.dataTransfer.files.length === 0) return;
      const files = [...event.dataTransfer.files];
      startUpload(
        () =>
          new Promise<void>((resolve) => {
            run(null, () => backend.attachFiles(todoId, files).finally(resolve));
          }),
      );
    },
  };
  return { isOver, isUploading, handlers };
}
