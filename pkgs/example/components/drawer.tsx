"use client";

import { useRef } from "react";
import type { ReactNode } from "react";

interface DrawerProps {
  label: string;
  side: "left" | "right";
  trigger: ReactNode;
  triggerClassName: string;
  children: ReactNode;
}

const SIDES = {
  left: "mr-auto -translate-x-full starting:open:-translate-x-full",
  right: "ml-auto translate-x-full starting:open:translate-x-full",
};

/** A modal panel that slides in from one edge. Following a link inside it or clicking beside it closes it. */
export function Drawer({ label, side, trigger, triggerClassName, children }: DrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" aria-label={label} className={triggerClassName} onClick={() => dialog.current?.showModal()}>
        {trigger}
      </button>
      <dialog
        ref={dialog}
        aria-label={label}
        onClick={(event) => {
          const target = event.target as Element;
          if (target === event.currentTarget || target.closest("a")) dialog.current?.close();
        }}
        className={`m-0 h-dvh max-h-none max-w-[calc(100vw-3rem)] bg-side text-ink shadow-raised transition-[translate,display,overlay] transition-discrete duration-250 ease-out backdrop:bg-black/40 open:translate-x-0 ${SIDES[side]}`}
      >
        {children}
      </dialog>
    </>
  );
}
