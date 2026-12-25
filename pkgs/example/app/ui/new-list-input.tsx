"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { useWorkspace } from "./workspace";

/** Creates a list from its name. It is not a form, because the quick-add form can contain it. */
export function NewListInput({ onCreate }: { onCreate: (id: number) => void }) {
  const { run, backend } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const isEmpty = name.trim() === "";

  const create = () => {
    if (isEmpty) return;
    run(null, () => backend.createList(name.trim()), (id) => {
      setName("");
      input.current?.closest<HTMLElement>("[popover]")?.hidePopover();
      if (id !== undefined) onCreate(id);
    });
  };

  return (
    <div className="flex h-9 items-center gap-2 rounded-lg px-2 text-quiet focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent">
      <Plus className="size-4 shrink-0" />
      <input
        ref={input}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          create();
        }}
        aria-label="新しいリストの名前"
        placeholder="リストを追加"
        autoComplete="off"
        className="h-full min-w-0 flex-1 bg-transparent text-ink placeholder:text-quiet focus:outline-none"
      />
      {!isEmpty && (
        <button type="button" onClick={create} className="shrink-0 rounded-md px-1.5 text-sm font-bold text-accent hover:bg-side">
          追加
        </button>
      )}
    </div>
  );
}
