"use client";

import { FileText, Paperclip, Trash2, X } from "lucide-react";
import Image from "next/image";
import { Suspense, use, useEffect, useEffectEvent, useRef } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { DuePicker } from "@/components/due-picker";
import { PriorityPicker } from "@/components/priority-picker";
import { TagInput } from "@/components/tag-input";
import type { AttachmentRow, TodoItem } from "@/lib/board";
import { ListPicker } from "./list-picker";
import { useWorkspace } from "./workspace";

/** Edits a todo in place. Every field is saved as soon as it changes or loses focus. */
export function TaskEditor({ todo, onClose }: { todo: TodoItem; onClose: () => void }) {
  const { lists, allTags, today, run, update, moveToTrash, backend } = useWorkspace();
  const editor = useRef<HTMLDivElement>(null);

  const close = useEffectEvent(() => {
    // A field that disappears while focused never reports its blur, so its text would be lost.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  });

  useEffect(() => {
    // The path is recorded when the click happens, so buttons that remove themselves still count as inside.
    const closeOutside = (event: MouseEvent) => {
      if (!event.composedPath().includes(editor.current!.parentElement!)) close();
    };
    document.addEventListener("click", closeOutside);
    return () => document.removeEventListener("click", closeOutside);
  }, []);

  return (
    <div
      ref={editor}
      className="grid min-w-0 flex-1 gap-2"
      onKeyDown={(event) => {
        // The browser is about to use this Escape to close an open menu.
        const hasMenu = event.currentTarget.querySelector(":popover-open") !== null;
        if (event.key === "Escape" && !event.nativeEvent.isComposing && !hasMenu) close();
      }}
    >
      <input
        autoFocus
        aria-label="タスク"
        defaultValue={todo.title}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) close();
        }}
        onBlur={(event) => {
          const title = event.target.value.trim();
          if (title === "") event.target.value = todo.title;
          else if (title !== todo.title) update(todo.id, { title });
        }}
        className="w-full bg-transparent text-base leading-6 font-bold focus:outline-none"
      />
      <textarea
        aria-label="メモ"
        placeholder="メモ"
        defaultValue={todo.notes}
        onBlur={(event) => {
          const notes = event.target.value.trim();
          if (notes !== todo.notes) update(todo.id, { notes });
        }}
        className="field-sizing-content max-h-80 min-h-12 w-full resize-none bg-transparent leading-relaxed placeholder:text-quiet focus:outline-none"
      />

      {todo.attachments.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {todo.attachments.map((attachment) => (
            <Suspense key={attachment.id}>
              <Attachment
                attachment={attachment}
                onDelete={() =>
                  run(
                    {
                      type: "update",
                      id: todo.id,
                      changes: { attachments: todo.attachments.filter(({ id }) => id !== attachment.id) },
                    },
                    () => backend.deleteAttachment(attachment.id),
                  )
                }
              />
            </Suspense>
          ))}
        </ul>
      )}

      <TagInput tags={todo.tags} allTags={allTags} onChange={(tags) => update(todo.id, { tags })} />

      <div className="-ml-2.5 flex flex-wrap items-center gap-1">
        <DuePicker value={todo.due_on} today={today} onChange={(due_on) => update(todo.id, { due_on })} />
        <PriorityPicker value={todo.priority} onChange={(priority) => update(todo.id, { priority })} />
        <ListPicker
          value={todo.list_id}
          lists={lists}
          onChange={(listId) =>
            run({ type: "move", id: todo.id, listId, beforeId: null }, () => backend.moveTodo(todo.id, listId, null))
          }
        />
        <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-quiet hover:bg-side has-focus-visible:outline-2 has-focus-visible:outline-accent">
          <Paperclip className="size-4" />
          添付
          <input
            type="file"
            multiple
            className="sr-only"
            onChange={(event) => {
              // Clearing the input empties the original list as well.
              const files = [...(event.target.files ?? [])];
              if (files.length === 0) return;
              event.target.value = "";
              run(null, () => backend.attachFiles(todo.id, files));
            }}
          />
        </label>
        <button
          type="button"
          aria-label="タスクを削除"
          onClick={() => {
            onClose();
            moveToTrash([todo]);
          }}
          className="ml-auto grid size-8 place-items-center rounded-lg text-quiet hover:bg-side hover:text-high"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </div>
  );
}

function Attachment({ attachment, onDelete }: { attachment: AttachmentRow; onDelete: () => void }) {
  const { backend } = useWorkspace();
  const { file } = attachment;
  const located = backend.getFileUrl(attachment);
  const url = typeof located === "string" ? located : use(located);
  return (
    <li className="flex h-12 max-w-full items-center gap-2.5 rounded-lg bg-side pr-1 pl-1.5">
      {file.type.startsWith("image/") ? (
        <Image src={url} alt="" width={36} height={36} unoptimized className="size-9 rounded-md object-cover" />
      ) : (
        <FileText className="mx-1.5 size-5 shrink-0 text-quiet" />
      )}
      <a href={url} download={file.name} className="min-w-0 text-sm hover:underline">
        <span className="block max-w-52 truncate font-medium">{file.name}</span>
        <span className="block text-xs text-quiet">{formatSize(file.size)}</span>
      </a>
      <ConfirmButton
        label={`${file.name}を削除`}
        message={`「${file.name}」を削除しますか？元に戻せません。`}
        action="ファイルを削除"
        onConfirm={onDelete}
        className="grid size-8 shrink-0 place-items-center rounded-md text-quiet hover:bg-line"
      >
        <X className="size-4" />
      </ConfirmButton>
    </li>
  );
}

/** Returns the form `980 B`, `2.0 KB` or `1.5 MB`. */
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}
