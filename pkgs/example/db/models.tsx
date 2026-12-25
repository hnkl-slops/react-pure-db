import { Column, defineModel, Index, Table } from "react-pure-db";

export const List = defineModel(
  "lists",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="name" type="TEXT" unique />
    <Column name="created_at" type="TEXT" />
  </Table>,
);

export const Todo = defineModel(
  "todos",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="list_id" type="INTEGER" references="lists.id" onDelete="cascade" />
    <Column name="title" type="TEXT" />
    <Column name="notes" type="TEXT" default="" />
    <Column name="priority" type="INTEGER" default={0} check="priority BETWEEN 0 AND 2" />
    <Column name="due_on" type="TEXT" nullable />
    <Column name="done" type="BOOLEAN" default={false} />
    <Column name="position" type="INTEGER" default={0} />
    <Column name="created_at" type="TEXT" />
    <Column name="deleted_at" type="TEXT" nullable softDelete />
    <Index columns={["list_id"]} />
  </Table>,
);

export const TodoTag = defineModel(
  "todo_tags",
  <Table>
    <Column name="todo_id" type="INTEGER" primaryKey references="todos.id" onDelete="cascade" />
    <Column name="name" type="TEXT" primaryKey />
  </Table>,
);

export const Attachment = defineModel(
  "attachments",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="todo_id" type="INTEGER" references="todos.id" onDelete="cascade" />
    <Column name="file" type="FILE" />
    <Column name="created_at" type="TEXT" />
    <Index columns={["todo_id"]} />
  </Table>,
);

/** What the app wrote recently, shown in the SQL history. */
export const Commit = defineModel(
  "commits",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="component" type="TEXT" />
    <Column name="statements" type="TEXT" />
    <Column name="created_at" type="TEXT" />
  </Table>,
);
