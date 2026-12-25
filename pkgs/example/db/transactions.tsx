import { Activity } from "react";
import { Collection, Unmount, useNow, useRows } from "react-pure-db";
import type { Rows } from "react-pure-db";
import type { TodoInput } from "@/lib/board";
import { Attachment, Commit, List, Todo, TodoTag } from "./models";

const COMMITS_KEPT = 30;
const INBOX_NAME = "インボックス";

/** An expected failure whose message can be shown to the user. */
export class UserError extends Error {}

export function CreateList({ name }: { name: string }) {
  return <List name={name} created_at={useNow()} />;
}

export function RenameList({ id, name }: { id: number; name: string }) {
  return <List {...useList(id)} name={name} />;
}

export function DeleteList({ id }: { id: number }) {
  return (
    <Unmount>
      <List id={id} />
    </Unmount>
  );
}

interface CreateTodoProps {
  /** `null` puts the todo in the inbox, which is created when it does not exist. */
  listId: number | null;
  input: TodoInput;
}

export function CreateTodo({ listId, input: { tags, ...todo } }: CreateTodoProps) {
  const now = useNow();
  const [list]: Rows["lists"][] = useRows(<List.Query where={listId === null ? { name: INBOX_NAME } : { id: listId }} />);
  const [last]: Rows["todos"][] = useRows(<Todo.Query where={{ list_id: list?.id ?? 0 }} orderBy={{ position: "desc" }} limit={1} />);
  if (!list && listId !== null) throw new UserError("リストが見つかりません。");
  return (
    <List {...(list ?? { name: INBOX_NAME, created_at: now })}>
      <Todo {...todo} position={last ? last.position + 1 : 0} created_at={now}>
        {tags.map((name) => (
          <TodoTag key={name} name={name} />
        ))}
      </Todo>
    </List>
  );
}

export function UpdateTodo({ id, changes: { tags, ...changes } }: { id: number; changes: Partial<TodoInput> }) {
  return (
    <Todo {...useTodo(id)} {...changes}>
      {tags && (
        <Collection of={TodoTag}>
          {tags.map((name) => (
            <TodoTag key={name} name={name} />
          ))}
        </Collection>
      )}
    </Todo>
  );
}

export function TrashTodos({ ids }: { ids: number[] }) {
  return (
    <Activity mode="hidden">
      <Todo.Query where={{ id: ids }}>
        {(todos) => todos.map(({ id }) => <Todo key={id} id={id} />)}
      </Todo.Query>
    </Activity>
  );
}

export function RestoreTodos({ ids }: { ids: number[] }) {
  return (
    <Activity mode="visible">
      <Todo.Query mode="hidden" where={{ id: ids }}>
        {(todos) => todos.map(({ id }) => <Todo key={id} id={id} />)}
      </Todo.Query>
    </Activity>
  );
}

export function PurgeTodo({ id }: { id: number }) {
  return (
    <Unmount>
      <Todo id={id} />
    </Unmount>
  );
}

export function EmptyTrash() {
  return (
    <Activity mode="hidden">
      <Collection of={Todo} />
    </Activity>
  );
}

export interface MoveTodoProps {
  id: number;
  listId: number;
  /** The todo that comes right after the moved one, or `null` to move it to the end. */
  beforeId: number | null;
}

/** Renders the target list in its new order. Only todos whose position changed are written. */
export function MoveTodo({ id, listId, beforeId }: MoveTodoProps) {
  const moved = useTodo(id);
  return (
    <List {...useList(listId)}>
      <Todo.Query where={{ list_id: listId }} orderBy={{ position: "asc" }}>
        {(todos) => {
          const others = todos.filter((todo) => todo.id !== moved.id).map((todo) => todo.id);
          const index = others.indexOf(beforeId ?? -1);
          return others
            .toSpliced(index === -1 ? others.length : index, 0, moved.id)
            .map((todoId, position) => <Todo key={todoId} id={todoId} position={position} />);
        }}
      </Todo.Query>
    </List>
  );
}

export function AttachFiles({ id, files }: { id: number; files: File[] }) {
  const now = useNow();
  return (
    <Todo {...useTodo(id)}>
      {files.map((file, index) => (
        <Attachment key={index} file={file} created_at={now} />
      ))}
    </Todo>
  );
}

export function DeleteAttachment({ id }: { id: number }) {
  return (
    <Unmount>
      <Attachment id={id} />
    </Unmount>
  );
}

export function RecordCommit({ component, statements }: { component: string; statements: string }) {
  const now = useNow();
  return (
    <Collection of={Commit}>
      <Commit.Query orderBy={{ id: "desc" }} limit={COMMITS_KEPT - 1}>
        {(recent) => recent.map(({ id }) => <Commit key={id} id={id} />)}
      </Commit.Query>
      <Commit component={component} statements={statements} created_at={now} />
    </Collection>
  );
}

function useList(id: number) {
  const [list]: Rows["lists"][] = useRows(<List.Query where={{ id }} />);
  if (!list) throw new UserError("リストが見つかりません。");
  return list;
}

function useTodo(id: number) {
  const [todo]: Rows["todos"][] = useRows(<Todo.Query where={{ id }} />);
  if (!todo) throw new UserError("タスクが見つかりません。");
  return todo;
}
