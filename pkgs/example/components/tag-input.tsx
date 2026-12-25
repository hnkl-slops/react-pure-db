"use client";

import { X } from "lucide-react";
import { useId, useState } from "react";
import type { KeyboardEvent } from "react";
import { TagChip } from "./tag-chip";

interface TagInputProps {
  tags: string[];
  /** Every tag in use, offered as suggestions. */
  allTags: string[];
  onChange: (tags: string[]) => void;
}

/** Adds and removes tags one at a time. Typing narrows the suggestions down. */
export function TagInput({ tags, allTags, onChange }: TagInputProps) {
  const listId = useId();
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);

  const query = text.trim().replace(/^[#＃]/, "");
  const matches = allTags.filter((tag) => !tags.includes(tag) && tag.toLowerCase().includes(query.toLowerCase()));
  const canCreate = query !== "" && !tags.includes(query) && !allTags.includes(query);
  const options = [...matches.slice(0, 7), ...(canCreate ? [query] : [])];

  const add = (tag: string) => {
    onChange([...tags, tag]);
    setText("");
    setHighlighted(0);
  };

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter also confirms a Japanese conversion, which must not add a half-written tag.
    if (event.nativeEvent.isComposing) return;
    const option = options[highlighted];
    if (event.key === "Enter") {
      event.preventDefault();
      if (option && (isOpen || query)) add(option);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setIsOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlighted((highlighted + step + options.length) % Math.max(options.length, 1));
    } else if (event.key === "Backspace" && text === "") {
      onChange(tags.slice(0, -1));
    } else if (event.key === "Escape" && isOpen && options.length > 0) {
      event.stopPropagation();
      setIsOpen(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <TagChip key={tag} name={tag}>
          <button
            type="button"
            aria-label={`タグ「${tag}」を外す`}
            onClick={() => onChange(tags.filter((other) => other !== tag))}
            className="ml-0.5 grid size-5 place-items-center rounded hover:bg-black/10"
          >
            <X className="size-3" />
          </button>
        </TagChip>
      ))}
      <div className="relative">
        <input
          role="combobox"
          aria-label="タグを追加"
          aria-expanded={isOpen && options.length > 0}
          aria-controls={listId}
          aria-activedescendant={isOpen && options.length > 0 ? `${listId}-${highlighted}` : undefined}
          value={text}
          placeholder="タグを追加"
          onChange={(event) => {
            setText(event.target.value);
            setIsOpen(true);
            setHighlighted(0);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onKeyDown={handleKey}
          className="h-8 w-32 rounded-lg bg-transparent px-2 text-sm placeholder:text-quiet focus:bg-side focus:outline-none"
        />
        {isOpen && options.length > 0 && (
          <ul
            id={listId}
            role="listbox"
            className="absolute top-full left-0 z-20 mt-1.5 max-h-72 w-56 overflow-y-auto rounded-xl bg-raised p-1.5 shadow-raised"
          >
            {options.map((option, index) => (
              <li
                key={option}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === highlighted}
                // The input must keep focus, otherwise blur closes the list before the click arrives.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => add(option)}
                onMouseEnter={() => setHighlighted(index)}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm aria-selected:bg-side"
              >
                <TagChip name={option} />
                {!allTags.includes(option) && <span className="text-quiet">を新しく作る</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
