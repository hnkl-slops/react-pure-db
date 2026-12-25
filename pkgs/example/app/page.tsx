import { getDatabase } from "@/db/database";
import { readBoard } from "@/db/reads";
import { parseView } from "@/lib/board";
import { getToday } from "@/lib/dates";
import { ServerWorkspace } from "./ui/server-workspace";

export default async function Page({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const board = readBoard(getDatabase());
  return <ServerWorkspace board={board} view={parseView(params, board.lists)} today={getToday()} />;
}
