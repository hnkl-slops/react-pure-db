import { createContext, useContext } from "react";
import type { ReactElement } from "react";
import type { Model } from "./model.ts";
import { parseQuery } from "./query.ts";
import type { RowCache } from "./row-cache.ts";
import { decodeRow } from "./sql.ts";

export const TransactionContext = createContext<{ cache: RowCache; now: string } | null>(null);

/**
 * Reads rows as they are when the render starts.
 * The rows of a query element have no type of their own, so give the variable one.
 */
export function useRows<Row>(model: Model<Row>): Row[];
export function useRows<Row>(query: ReactElement): Row[];
export function useRows<Row>(source: Model<Row> | ReactElement): Row[] {
  const { cache } = useTransaction();
  const { table, query } = parseQuery(source);
  return cache.select(table, query).map((row) => decodeRow(table, row) as Row);
}

/** Returns the transaction's timestamp in ISO 8601. */
export function useNow(): string {
  return useTransaction().now;
}

export function useTransaction() {
  const transaction = useContext(TransactionContext);
  if (!transaction) throw new Error("react-pure-db hooks work only in components rendered by a Database.");
  return transaction;
}
