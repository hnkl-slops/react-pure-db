"use client";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { Active, Announcements, CollisionDetection, DragEndEvent, Over } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useState } from "react";
import type { DragEvent, ReactNode } from "react";
import { useWorkspace } from "./workspace";

/** What an element taking part in dragging stands for. */
export type DragData =
  /** `siblingIds` is the order on screen, or `null` where the order is not the user's to change. */
  | { type: "todo"; id: number; name: string; listId: number; siblingIds: number[] | null }
  | { type: "list"; id: number; name: string }
  | { type: "today" | "trash"; name: string };

/** Lets todos be reordered, moved to another list, scheduled for today, or deleted by dragging. */
export function DragBoard({ children }: { children: ReactNode }) {
  const { todos, run, update, moveToTrash, today, backend } = useWorkspace();
  const [activeName, setActiveName] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // The delay keeps a swipe over the rows scrolling the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const move = (id: number, listId: number, beforeId: number | null) =>
    run({ type: "move", id, listId, beforeId }, () => backend.moveTodo(id, listId, beforeId));

  const handleDrop = ({ active, over }: DragEndEvent) => {
    setActiveName(null);
    const source = getDragData(active);
    const target = getDragData(over);
    if (source?.type !== "todo" || !target) return;
    if (target.type === "today") update(source.id, { due_on: today });
    else if (target.type === "trash") moveToTrash(todos.filter(({ id }) => id === source.id));
    else if (target.type === "list" && target.id !== source.listId) move(source.id, target.id, null);
    else if (target.type === "todo" && target.id !== source.id && source.siblingIds) {
      const position = source.siblingIds.indexOf(target.id);
      const order = source.siblingIds.filter((id) => id !== source.id).toSpliced(position, 0, source.id);
      move(source.id, source.listId, order[position + 1] ?? null);
    }
  };

  return (
    <DndContext
      id="board"
      sensors={sensors}
      collisionDetection={detectCollision}
      accessibility={{ announcements, screenReaderInstructions }}
      onDragStart={({ active }) => setActiveName(getDragData(active)?.name ?? null)}
      onDragCancel={() => setActiveName(null)}
      onDragEnd={handleDrop}
    >
      <div onDragOver={preventFileNavigation} onDrop={preventFileNavigation}>
        {children}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeName !== null && (
          <div className="w-fit max-w-80 cursor-grabbing truncate rounded-xl bg-solid px-4 py-2.5 font-bold text-white shadow-raised">
            {activeName}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function getDragData(entry: Active | Over | null): DragData | undefined {
  return entry?.data.current as DragData | undefined;
}

/** The sidebar wins while the pointer is on it. Otherwise the nearest row does, if rows can be reordered. */
const detectCollision: CollisionDetection = (args) => {
  const getTargetType = (container: (typeof args.droppableContainers)[number]) => (container.data.current as DragData).type;
  const inSidebar = pointerWithin({
    ...args,
    droppableContainers: args.droppableContainers.filter((container) => getTargetType(container) !== "todo"),
  });
  const source = getDragData(args.active);
  if (inSidebar.length > 0 || source?.type !== "todo" || !source.siblingIds) return inSidebar;
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter((container) => getTargetType(container) === "todo"),
  });
};

/** Stops the browser from leaving the app when a file misses its target. */
function preventFileNavigation(event: DragEvent): void {
  if (event.dataTransfer.types.includes("Files")) event.preventDefault();
}

const screenReaderInstructions = {
  draggable: "スペースキーで持ち上げ、上下の矢印キーで動かします。もう一度スペースキーで置き、エスケープキーで取り消します。",
};

const announcements: Announcements = {
  onDragStart: ({ active }) => `「${getDragData(active)?.name}」を持ち上げました。`,
  onDragOver: ({ over }) => (over ? `「${getDragData(over)?.name}」の位置です。` : "置ける場所ではありません。"),
  onDragEnd: ({ active, over }) =>
    over ? `「${getDragData(active)?.name}」を「${getDragData(over)?.name}」の位置に置きました。` : "元の位置に戻しました。",
  onDragCancel: () => "移動を取り消しました。",
};
