import type { ListRow } from "@/lib/board";
import { getHueStyle } from "./hue";

export function ListLabel({ list }: { list: ListRow }) {
  return (
    <>
      <span className="size-2.5 shrink-0 rounded-[3px] hue-dot" style={getHueStyle(list.id)} aria-hidden />
      <span className="max-w-48 truncate">{list.name}</span>
    </>
  );
}
