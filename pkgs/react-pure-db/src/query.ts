import type { ReactElement, ReactNode } from "react";
import { useTransaction } from "./hooks.ts";
import type { Model } from "./model.ts";
import type { TableDefinition } from "./schema.ts";
import { decodeRow } from "./sql.ts";
import type { Query } from "./sql.ts";

export type QueryProps<Row> = Query<Row> & {
  /** Renders the rows that were read. */
  children?: (rows: Row[]) => ReactNode;
};

/** Describes which rows to read, such as `<Todo.Query where={{ done: false }} />`. */
export interface QueryComponent<Row> {
  (props: QueryProps<Row>): ReactNode;
  readonly table: TableDefinition;
}

export function createQueryComponent<Row>(table: TableDefinition): QueryComponent<Row> {
  const component = ({ children, ...query }: QueryProps<Row>) => {
    const rows = useTransaction().cache.select(table, query);
    if (!children) throw new Error("A rendered query needs a function as its child.");
    return children(rows.map((row) => decodeRow(table, row) as Row));
  };
  return Object.assign(component, { displayName: `${table.name}.Query`, table });
}

/** Accepts a model, which stands for all of its rows, or a query element. */
export function parseQuery(source: Model<any> | ReactElement): { table: TableDefinition; query: Query<any> } {
  if ("table" in source) return { table: source.table, query: {} };
  if (!isQueryElement(source) || source.props.children) {
    throw new TypeError("Pass a model or a query without children, such as <Todo.Query where={{ done: false }} />.");
  }
  return { table: source.type.table, query: source.props };
}

/** Models carry a table as well, but only they have a query of their own. */
function isQueryElement(element: ReactElement): element is ReactElement<QueryProps<any>, QueryComponent<any>> {
  return typeof element.type === "function" && "table" in element.type && !("Query" in element.type);
}
