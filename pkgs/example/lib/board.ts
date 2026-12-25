import type { Rows } from "react-pure-db";
import { formatDate } from "./dates";

type TodoRow = Rows["todos"];
export type ListRow = Rows["lists"];
export type AttachmentRow = Rows["attachments"];

export interface TodoItem extends TodoRow {
  tags: string[];
  attachments: AttachmentRow[];
}

/** The parts of a todo that the user decides. */
export type TodoInput = Pick<TodoItem, "title" | "notes" | "priority" | "due_on" | "done" | "tags">;

export type View =
  | { type: "today" | "upcoming" | "all" | "trash" }
  | { type: "list"; id: number }
  | { type: "tag"; name: string };

export interface Group {
  key: string;
  /** `null` when the view has only one group. */
  title: string | null;
  isUrgent?: boolean;
  items: TodoItem[];
}

/** A change shown before the server confirms it. */
export type Change =
  | { type: "add"; todo: TodoItem }
  | { type: "update"; id: number; changes: Partial<TodoItem> }
  /** `deletedAt` is `null` for todos that come back from the trash. */
  | { type: "trash"; ids: number[]; deletedAt: string | null }
  | { type: "remove"; ids: number[] }
  | { type: "move"; id: number; listId: number; beforeId: number | null };

export function applyChange(todos: TodoItem[], change: Change): TodoItem[] {
  switch (change.type) {
    case "add":
      return [...todos, change.todo];
    case "update":
      return todos.map((todo) => (todo.id === change.id ? { ...todo, ...change.changes } : todo));
    case "trash":
      return todos.map((todo) => (change.ids.includes(todo.id) ? { ...todo, deleted_at: change.deletedAt } : todo));
    case "remove":
      return todos.filter(({ id }) => !change.ids.includes(id));
    case "move": {
      const moved = todos.find(({ id }) => id === change.id);
      if (!moved) return todos;
      const others = todos.filter((todo) => todo !== moved);
      const index = others.findIndex(({ id }) => id === change.beforeId);
      return others.toSpliced(index === -1 ? others.length : index, 0, { ...moved, list_id: change.listId });
    }
  }
}

export type ViewParams = Record<string, string | string[] | undefined>;

export function parseView(params: ViewParams, lists: ListRow[]): View {
  const { view, list, tag } = params;
  if (typeof tag === "string") return { type: "tag", name: tag };
  const current = lists.find(({ id }) => String(id) === list);
  if (current) return { type: "list", id: current.id };
  return { type: view === "upcoming" || view === "all" || view === "trash" ? view : "today" };
}

/** Decides about todos outside of the trash, which has a screen of its own. */
export function isInView(todo: TodoItem, view: View, today: string): boolean {
  switch (view.type) {
    case "today":
      return todo.due_on !== null && (todo.done ? todo.due_on === today : todo.due_on <= today);
    case "upcoming":
      return todo.due_on !== null && todo.due_on > today;
    case "all":
      return true;
    case "trash":
      return false;
    case "list":
      return todo.list_id === view.id;
    case "tag":
      return todo.tags.includes(view.name);
  }
}

/** Splits the open todos of a view under headings. Todos arrive in list order. */
export function groupTodos(todos: TodoItem[], view: View, lists: ListRow[], today: string): Group[] {
  switch (view.type) {
    case "today":
      return [
        { key: "overdue", title: "期限切れ", isUrgent: true, items: sortByDue(todos.filter(isOverdue)) },
        { key: "today", title: "今日", items: sortByPriority(todos.filter((todo) => !isOverdue(todo))) },
      ].filter(({ items }) => items.length > 0);
    case "upcoming":
      return [...Map.groupBy(sortByDue(todos), (todo) => todo.due_on!)].map(([date, items]) => ({
        key: date,
        title: formatDate(date, today),
        items: sortByPriority(items),
      }));
    case "trash":
      return [];
    case "all":
      return lists
        .map(({ id, name }) => ({ key: String(id), title: name, items: todos.filter((todo) => todo.list_id === id) }))
        .filter(({ items }) => items.length > 0);
    case "list":
    case "tag":
      return todos.length > 0 ? [{ key: "all", title: null, items: todos }] : [];
  }

  function isOverdue(todo: TodoItem): boolean {
    return todo.due_on !== null && todo.due_on < today;
  }
}

function sortByDue(todos: TodoItem[]): TodoItem[] {
  return todos.toSorted((left, right) => left.due_on!.localeCompare(right.due_on!));
}

function sortByPriority(todos: TodoItem[]): TodoItem[] {
  return todos.toSorted((left, right) => right.priority - left.priority);
}
