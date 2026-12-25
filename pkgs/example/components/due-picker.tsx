"use client";

import { CalendarDays, CalendarX2 } from "lucide-react";
import { addDays, formatDate, getNextWeekday } from "@/lib/dates";
import { PICKER_STYLE } from "./picker-style";
import { MenuItem, Popover } from "./popover";

const SATURDAY = 6;
const MONDAY = 1;

interface DuePickerProps {
  value: string | null;
  today: string;
  onChange: (value: string | null) => void;
}

export function DuePicker({ value, today, onChange }: DuePickerProps) {
  const presets: [string, string][] = [
    ["今日", today],
    ["明日", addDays(today, 1)],
    ["次の土曜", getNextWeekday(today, SATURDAY)],
    ["次の月曜", getNextWeekday(today, MONDAY)],
  ];
  return (
    <Popover
      label={value ? `期限 ${formatDate(value, today)}` : "期限を決める"}
      triggerClassName={`${PICKER_STYLE} ${getDueColor(value, today)}`}
      trigger={
        <>
          <CalendarDays />
          {value ? formatDate(value, today) : "期限"}
        </>
      }
    >
      {presets.map(([label, date]) => (
        <MenuItem key={label} onSelect={() => onChange(date)} isSelected={date === value} hint={date.slice(5).replace("-", "/")}>
          {label}
        </MenuItem>
      ))}
      <input
        type="date"
        aria-label="日付を選ぶ"
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
        className="my-1 h-9 w-full rounded-lg border border-line bg-transparent px-2.5"
      />
      {value && (
        <MenuItem onSelect={() => onChange(null)}>
          <CalendarX2 />
          期限をなくす
        </MenuItem>
      )}
    </Popover>
  );
}

export function getDueColor(due: string | null, today: string): string {
  if (due === null || due > today) return "text-quiet";
  return due < today ? "text-high" : "text-accent";
}
