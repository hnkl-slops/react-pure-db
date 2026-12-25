"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import type { RefObject } from "react";
import { DuePicker } from "@/components/due-picker";
import { PriorityPicker } from "@/components/priority-picker";
import { TagInput } from "@/components/tag-input";
import type { View } from "@/lib/board";
import { parseQuickInput, removeTags } from "@/lib/quick-add";
import { ListPicker } from "./list-picker";
import { useWorkspace } from "./workspace";

/** What was chosen with the pickers. `undefined` leaves the decision to the text and the view. */
interface Choices {
  due_on?: string | null;
  priority?: number;
  tags?: string[];
  listId?: number;
}

/** Adds todos one after another without leaving the keyboard. */
export function QuickAdd({ inputRef }: { inputRef: RefObject<HTMLInputElement | null> }) {
  const { view, lists, allTags, today, run, backend } = useWorkspace();
  const container = useRef<HTMLFormElement>(null);
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<Choices>({});
  const [isActive, setIsActive] = useState(false);

  const parsed = parseQuickInput(text, today);
  const defaults = getViewDefaults(view, today);
  const listId = choices.listId ?? (view.type === "list" ? view.id : (lists[0]?.id ?? null));
  const input = {
    title: parsed.title,
    notes: "",
    done: false,
    priority: choices.priority ?? parsed.priority ?? 0,
    due_on: choices.due_on === undefined ? (parsed.due_on ?? defaults.due_on) : choices.due_on,
    tags: [...new Set([...(choices.tags ?? defaults.tags), ...parsed.tags])],
  };
  const choose = (next: Choices) => setChoices({ ...choices, ...next });

  const add = () => {
    if (input.title === "") return;
    const todo = {
      ...input,
      // Negative ids never collide with stored rows.
      id: -Date.now(),
      list_id: listId ?? 0,
      position: Number.MAX_SAFE_INTEGER,
      created_at: "",
      deleted_at: null,
      attachments: [],
    };
    run({ type: "add", todo }, () => backend.createTodo(listId, input));
    setText("");
    setChoices({ listId: choices.listId });
    inputRef.current?.focus();
  };

  return (
    <form
      ref={container}
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
      onFocus={() => setIsActive(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && text === "") setIsActive(false);
      }}
      className={`rounded-xl transition-shadow ${isActive ? "bg-raised shadow-raised" : "bg-side"}`}
    >
      <div className="flex h-12 items-center gap-3 pr-2 pl-3.5">
        <Plus className="size-5 shrink-0 text-accent" />
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              setText("");
              setChoices({});
              setIsActive(false);
              event.currentTarget.blur();
            }
          }}
          aria-label="新しいタスク"
          placeholder="タスクを追加"
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent text-base placeholder:text-quiet focus:outline-none"
        />
        {isActive ? (
          <button
            disabled={input.title === ""}
            className="h-8 shrink-0 rounded-lg bg-solid px-4 text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-40"
          >
            追加
          </button>
        ) : (
          <kbd className="mr-1 hidden rounded-md border border-line px-1.5 font-sans text-xs text-quiet lg:block">N</kbd>
        )}
      </div>
      {isActive && (
        <div className="flex flex-wrap items-center gap-1 px-2 pb-2">
          <DuePicker value={input.due_on} today={today} onChange={(due_on) => choose({ due_on })} />
          <PriorityPicker value={input.priority} onChange={(priority) => choose({ priority })} />
          {view.type !== "list" && <ListPicker value={listId} lists={lists} onChange={(id) => choose({ listId: id })} />}
          <TagInput
            tags={input.tags}
            allTags={allTags}
            onChange={(tags) => {
              // The chips now hold every tag. Words left in the text would bring a removed one back.
              setText(removeTags(text));
              choose({ tags });
            }}
          />
          <p className="w-full px-2.5 pt-1 text-xs text-quiet">
            文中に「明日」「1/8」「金曜」「!!」「#タグ」と書いても設定できます。
          </p>
        </div>
      )}
    </form>
  );
}

/** A todo added from a view belongs to that view. */
function getViewDefaults(view: View, today: string): { due_on: string | null; tags: string[] } {
  return {
    due_on: view.type === "today" ? today : null,
    tags: view.type === "tag" ? [view.name] : [],
  };
}
