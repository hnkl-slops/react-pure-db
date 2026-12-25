import { notFound } from "next/navigation";
import { getDatabase } from "@/db/database";
import { readBoard } from "@/db/reads";
import { parseView } from "@/lib/board";
import { getToday } from "@/lib/dates";
import { hasServerDatabase } from "@/lib/environment";
import { ServerWorkspace } from "../ui/server-workspace";

export default async function Page({ searchParams }: PageProps<"/server">) {
  if (!hasServerDatabase) notFound();
  const params = await searchParams;
  const board = readBoard(getDatabase());
  return <ServerWorkspace board={board} view={parseView(params, board.lists)} today={getToday()} />;
}
