import { createElement } from "react";
import type { ReactElement, ReactNode } from "react";
import type { ChangeHandler, Model, Values } from "./model.ts";
import type { TableDefinition } from "./schema.ts";

/** The elements the SQLite host understands, in the way the DOM host understands `div`. */
export interface HostProps {
  "db-row": { table: TableDefinition; values: Record<string, unknown>; onChange?: ChangeHandler<any> };
  "db-collection": { table: TableDefinition; where: Record<string, unknown>; onChange?: ChangeHandler<any> };
  "db-unmount": object;
  "db-transaction": object;
  "db-fallback": object;
}

export type ActivityMode = "visible" | "hidden";

export type HostNode = {
  [Type in keyof HostProps]: {
    type: Type;
    props: HostProps[Type];
    /** The mode of the `<Activity>` around the element, or `null` outside of one. */
    mode: ActivityMode | null;
    /** Stays the same when the element is rendered again. */
    path: string;
    children: TreeNode[];
  };
}[keyof HostProps];

export interface SuspenseNode {
  type: "suspense";
  path: string;
  /** Whether `children` are the fallback. */
  isPending: boolean;
  children: TreeNode[];
}

export type TreeNode = HostNode | SuspenseNode;

/** Names what a `<Suspense>` currently shows. */
export function getRegion({ path, isPending }: Pick<SuspenseNode, "path" | "isPending">): string {
  return `${path}:${isPending ? "fallback" : "content"}`;
}

export function hasPending(nodes: TreeNode[]): boolean {
  return nodes.some((node) => (node.type === "suspense" && node.isPending) || hasPending(node.children));
}

export interface CollectionProps<Row> {
  of: Model<Row>;
  /** Limits which rows this collection owns. Rendered rows also receive these values. */
  where?: Values<Row>;
  /** Called for every row of the collection that is added, updated or deleted. */
  onChange?: ChangeHandler<Row>;
  children?: ReactNode;
}

/** Declares the complete set of rows in a scope. Rows in that scope that are not rendered are deleted. */
export function Collection<Row>({ of, where = {}, onChange, children }: CollectionProps<Row>): ReactElement {
  return createElement("db-collection", { table: of.table, where, onChange }, children);
}

/** Deletes the rows rendered inside it. */
export function Unmount({ children }: { children: ReactNode }): ReactElement {
  return createElement("db-unmount", null, children);
}

export interface TransactionProps {
  children: ReactNode;
  /** Written instead of `children` when writing them fails. Without it the failure propagates. */
  fallback?: ReactNode;
}

/** A nested transaction. Its children are written completely or not at all. */
export function Transaction({ children, fallback }: TransactionProps): ReactElement {
  return createElement(
    "db-transaction",
    null,
    children,
    fallback === undefined ? null : createElement("db-fallback", null, fallback),
  );
}
