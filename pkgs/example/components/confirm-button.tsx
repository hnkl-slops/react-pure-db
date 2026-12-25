"use client";

import { useRef } from "react";
import type { ReactNode } from "react";

interface ConfirmButtonProps {
  /** Names the button when it shows only an icon. */
  label?: string;
  message: string;
  /** What the button that goes ahead says. */
  action: string;
  onConfirm: () => void;
  className: string;
  children: ReactNode;
}

export function ConfirmButton({ label, message, action, onConfirm, className, children }: ConfirmButtonProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" aria-label={label} className={className} onClick={() => dialog.current?.showModal()}>
        {children}
      </button>
      <dialog
        ref={dialog}
        // Escape closes only this dialog, not the editor around it.
        onKeyDown={(event) => event.stopPropagation()}
        className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-2xl bg-raised p-6 text-ink shadow-raised backdrop:bg-black/40"
      >
        <p className="font-bold leading-relaxed wrap-anywhere">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="h-9 rounded-lg px-4 font-medium hover:bg-side"
            onClick={() => dialog.current?.close()}
          >
            やめる
          </button>
          <button
            type="button"
            className="h-9 rounded-lg bg-[#c4203e] px-4 font-bold text-white hover:brightness-90"
            onClick={() => {
              dialog.current?.close();
              onConfirm();
            }}
          >
            {action}
          </button>
        </div>
      </dialog>
    </>
  );
}
