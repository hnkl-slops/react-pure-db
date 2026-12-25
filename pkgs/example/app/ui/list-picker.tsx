"use client";

import { ListLabel } from "@/components/list-label";
import { PICKER_STYLE } from "@/components/picker-style";
import { MenuItem, Popover } from "@/components/popover";
import type { ListRow } from "@/lib/board";
import { NewListInput } from "./new-list-input";

interface ListPickerProps {
  /** `null` stands for the inbox that the first todo creates. */
  value: number | null;
  lists: ListRow[];
  onChange: (id: number) => void;
}

export function ListPicker({ value, lists, onChange }: ListPickerProps) {
  const current = lists.find(({ id }) => id === value);
  return (
    <Popover
      label={`リスト ${current?.name ?? "インボックス"}`}
      triggerClassName={`${PICKER_STYLE} text-quiet`}
      trigger={current ? <ListLabel list={current} /> : "インボックス"}
    >
      {lists.map((list) => (
        <MenuItem key={list.id} isSelected={list.id === value} onSelect={() => onChange(list.id)}>
          <ListLabel list={list} />
        </MenuItem>
      ))}
      <NewListInput onCreate={onChange} />
    </Popover>
  );
}
