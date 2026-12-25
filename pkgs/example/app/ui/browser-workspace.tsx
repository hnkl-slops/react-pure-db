"use client";

import { startTransition, useEffect, useMemo, useState } from "react";
import { connectBrowserDatabase } from "@/db/browser-client";
import type { BoardData } from "@/lib/backend";
import { parseView } from "@/lib/board";
import type { ViewParams } from "@/lib/board";
import { getToday } from "@/lib/dates";
import { Workspace } from "./workspace";

/** Shows the data that this browser keeps. */
export function BrowserWorkspace({ params }: { params: ViewParams }) {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const backend = useMemo(() => connectBrowserDatabase((next) => startTransition(() => setBoard(next))), []);

  useEffect(() => {
    backend.load().catch((failure: Error) => setError(failure.message));
  }, [backend]);

  if (error) {
    return (
      <p role="alert" className="p-10 text-high">
        {error}
      </p>
    );
  }
  if (!board) return <p className="p-10 text-quiet">読み込んでいます</p>;
  return <Workspace backend={backend} board={board} view={parseView(params, board.lists)} today={getToday()} />;
}
