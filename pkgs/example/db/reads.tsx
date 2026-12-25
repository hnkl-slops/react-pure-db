import type { Database, Rows } from "react-pure-db";
import type { BoardData } from "@/lib/backend";
import { Attachment, Commit, List, Todo, TodoTag } from "./models";

/** Reads everything the screen shows. */
export function readBoard(database: Database): BoardData {
  const tags = Map.groupBy(database.find(TodoTag), (tag) => tag.todo_id);
  const attachments = Map.groupBy(database.find(Attachment), (attachment) => attachment.todo_id);
  const todos: Rows["todos"][] = database.find(<Todo.Query mode="all" orderBy={{ position: "asc" }} />);
  return {
    lists: database.find(List),
    todos: todos.map((todo) => ({
      ...todo,
      tags: tags.get(todo.id)?.map(({ name }) => name) ?? [],
      attachments: attachments.get(todo.id) ?? [],
    })),
    commits: database.find(<Commit.Query orderBy={{ id: "desc" }} />),
  };
}
