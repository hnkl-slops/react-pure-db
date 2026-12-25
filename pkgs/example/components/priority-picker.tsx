"use client";

import { Flag } from "lucide-react";
import { PICKER_STYLE } from "./picker-style";
import { MenuItem, Popover } from "./popover";

/** Text colors by priority, from none to high. */
export const PRIORITY_COLORS = ["text-quiet", "text-medium", "text-high"];
const PRIORITY_NAMES = ["なし", "中", "高"];

export function PriorityPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <Popover
      label={`優先度 ${PRIORITY_NAMES[value]}`}
      triggerClassName={`${PICKER_STYLE} ${PRIORITY_COLORS[value]}`}
      trigger={
        <>
          <Flag fill={value > 0 ? "currentColor" : "none"} />
          {value > 0 ? PRIORITY_NAMES[value] : "優先度"}
        </>
      }
    >
      {[2, 1, 0].map((priority) => (
        <MenuItem key={priority} isSelected={priority === value} onSelect={() => onChange(priority)}>
          <Flag className={PRIORITY_COLORS[priority]} fill={priority > 0 ? "currentColor" : "none"} />
          {PRIORITY_NAMES[priority]}
        </MenuItem>
      ))}
    </Popover>
  );
}
