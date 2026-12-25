import { Children, createElement, isValidElement } from "react";
import type { FunctionComponent, ReactElement, ReactNode } from "react";
import { createQueryComponent } from "./query.ts";
import type { QueryComponent } from "./query.ts";
import type { ColumnDefinition, ColumnType, DeleteAction, IndexDefinition, Literal, TableDefinition } from "./schema.ts";
import type { StoredFile } from "./storage.ts";

export interface ColumnProps {
  name: string;
  type: ColumnType;
  primaryKey?: boolean;
  /** Columns are `NOT NULL` unless this is set. */
  nullable?: boolean;
  unique?: boolean;
  default?: Literal;
  /** A SQL expression that must hold for every row. */
  check?: string;
  /** A SQL expression that computes the column. */
  generated?: string;
  /** `table.column` */
  references?: string;
  onDelete?: DeleteAction;
  /** Holds the time at which `<Activity mode="hidden">` hid the row. Must be a nullable `TEXT` column. */
  softDelete?: boolean;
}

export interface IndexProps {
  columns: string[];
  unique?: boolean;
}

export interface TableProps {
  children: ReactNode;
}

/** Describes a column inside `<Table>`. It is read by `defineModel` and never rendered. */
export const Column: FunctionComponent<ColumnProps> = () => null;

/** Describes an index inside `<Table>`. It is read by `defineModel` and never rendered. */
export const Index: FunctionComponent<IndexProps> = () => null;

/** Describes a table. It is read by `defineModel` and never rendered. */
export const Table: FunctionComponent<TableProps> = () => null;

/** The row type of every table, by table name. `react-pure-db generate` fills it in. */
export interface Rows {}

type Input<Value> = Value extends StoredFile ? StoredFile | Blob : Value;

export type Values<Row> = { [Name in keyof Row]?: Input<Row[Name]> | undefined };

/**
 * Receives a row that a write changed, once the write is committed.
 * `previous` is `null` for a new row, and `row` is `null` for a deleted one.
 */
export type ChangeHandler<Row> = (row: Row | null, previous: Row | null) => void | Promise<void>;

export type ModelProps<Row> = Values<Row> & { children?: ReactNode; onChange?: ChangeHandler<Row> };

/** A component whose rendered output is a row. */
export interface Model<Row> {
  (props: ModelProps<Row>): ReactElement;
  readonly table: TableDefinition;
  readonly Query: QueryComponent<Row>;
  /** Type-only marker from which `Row` is inferred. */
  readonly $row?: Row;
}

const RESERVED_PROPS = new Set(["children", "key", "onChange", "ref"]);

/** Turns a `<Table>` element into a component that renders rows of that table. */
export function defineModel<Name extends keyof Rows>(name: Name, element: ReactElement<TableProps>): Model<Rows[Name]> {
  const table = parseTable(name, element);
  const model = ({ children, onChange, ...values }: ModelProps<Rows[Name]>) =>
    createElement("db-row", { table, values, onChange }, children);
  return Object.assign(model, { displayName: name, table, Query: createQueryComponent<Rows[Name]>(table) });
}

function parseTable(name: string, element: ReactElement<TableProps>): TableDefinition {
  const table: TableDefinition = { name, columns: [], indexes: [] };
  for (const node of Children.toArray(element.props.children)) {
    if (isValidElement<ColumnProps>(node) && node.type === Column) table.columns.push(parseColumn(node.props));
    else if (isValidElement<IndexProps>(node) && node.type === Index) table.indexes.push(parseIndex(node.props));
    else throw new TypeError("<Table> accepts only <Column> and <Index> children.");
  }
  if (!table.columns.some(({ primaryKey }) => primaryKey)) {
    throw new Error(`Table "${name}" has no primary key, so its rows cannot be reconciled.`);
  }
  if (table.columns.filter(({ softDelete }) => softDelete).length > 1) {
    throw new Error(`Table "${name}" has several softDelete columns.`);
  }
  return table;
}

function parseColumn(props: ColumnProps): ColumnDefinition {
  const { name, references, onDelete = null } = props;
  if (RESERVED_PROPS.has(name)) {
    throw new Error(`Column "${name}" cannot be a prop because the name is reserved.`);
  }
  if (props.softDelete && !(props.type === "TEXT" && props.nullable)) {
    throw new Error(`The softDelete column "${name}" must be a nullable TEXT column.`);
  }
  const [table, column] = references?.split(".") ?? [];
  if (references && !(table && column)) throw new Error(`"${references}" must have the form "table.column".`);
  return {
    name,
    type: props.type,
    primaryKey: props.primaryKey ?? false,
    nullable: props.nullable ?? false,
    unique: props.unique ?? false,
    default: props.default,
    check: props.check ?? null,
    generated: props.generated ?? null,
    references: table && column ? { table, column, onDelete } : null,
    softDelete: props.softDelete ?? false,
  };
}

function parseIndex({ columns, unique = false }: IndexProps): IndexDefinition {
  return { columns, unique };
}
