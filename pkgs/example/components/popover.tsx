"use client";

import { useId } from "react";
import type { ReactNode } from "react";

interface PopoverProps {
  /** Names the button when its content alone does not. */
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  children: ReactNode;
}

/** A button with a panel that the browser places next to it and closes on Escape or an outside click. */
export function Popover({ label, trigger, triggerClassName, children }: PopoverProps) {
  const id = useId();
  const anchor = `--${id.replaceAll(/[^\w-]/g, "")}`;
  return (
    <>
      <button type="button" aria-label={label} popoverTarget={id} className={triggerClassName} style={{ anchorName: anchor }}>
        {trigger}
      </button>
      <div
        id={id}
        popover="auto"
        style={{ positionAnchor: anchor }}
        className="inset-auto m-0 my-1.5 min-w-48 rounded-xl bg-raised p-1.5 text-ink shadow-raised [position-area:bottom_span-right] [position-try-fallbacks:flip-block,flip-inline,flip-block_flip-inline]"
      >
        {children}
      </div>
    </>
  );
}

interface MenuItemProps {
  onSelect: () => void;
  isSelected?: boolean;
  hint?: string;
  children: ReactNode;
}

/** An entry that closes the popover around it once chosen. */
export function MenuItem({ onSelect, isSelected = false, hint, children }: MenuItemProps) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={(event) => {
        onSelect();
        event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
      }}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-side aria-pressed:font-bold aria-pressed:text-accent [&>svg]:size-4 [&>svg]:shrink-0"
    >
      {children}
      {hint && <span className="ml-auto pl-4 text-sm font-normal text-quiet">{hint}</span>}
    </button>
  );
}
