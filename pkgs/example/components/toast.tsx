"use client";

import { X } from "lucide-react";
import { useEffect } from "react";

export interface Notice {
  message: string;
  undo?: () => void;
}

const TOAST_DURATION = 6000;

export function Toast({ notice: { message, undo }, onClose }: { notice: Notice; onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, TOAST_DURATION);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div className="pointer-events-auto flex max-w-full items-center gap-1 rounded-xl bg-[#1b1733] py-1.5 pr-1.5 pl-4 text-sm font-medium text-white shadow-raised transition duration-200 starting:translate-y-3 starting:opacity-0">
      <span className="mr-2 truncate">{message}</span>
      {undo && (
        <button
          type="button"
          className="h-8 shrink-0 rounded-lg px-3 font-bold text-[#a9b1ff] hover:bg-white/10"
          onClick={() => {
            undo();
            onClose();
          }}
        >
          元に戻す
        </button>
      )}
      <button type="button" aria-label="閉じる" className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/10" onClick={onClose}>
        <X className="size-4" />
      </button>
    </div>
  );
}
