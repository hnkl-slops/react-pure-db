import type { ReactNode } from "react";
import { getHueStyle } from "./hue";

export function TagChip({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <span
      style={getHueStyle(name)}
      className="inline-flex h-6 items-center rounded-md px-2 text-[13px] font-medium whitespace-nowrap hue-surface has-[button]:pr-0.5"
    >
      <span className="max-w-40 truncate">{name}</span>
      {children}
    </span>
  );
}
