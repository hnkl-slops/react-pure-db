import type { SqlValue } from "./connection.ts";
import type { ActivityMode } from "./elements.ts";
import { findSoftDeleteColumn, getPrimaryKey } from "./schema.ts";
import type { ColumnDefinition, TableDefinition } from "./schema.ts";
import type { StoredFile } from "./storage.ts";

/** A row as SQLite stores it, before booleans and files are decoded. */
export type RawRow = Record<string, SqlValue>;

export interface Query<Row> {
  /** `null` matches NULL and an array matches any of its members. */
  where?: { [Name in keyof Row]?: Row[Name] | readonly Row[Name][] };
  orderBy?: { [Name in keyof Row]?: "asc" | "desc" };
  limit?: number;
  /** Which rows to read from a table with a `softDelete` column. Defaults to `visible`. */
  mode?: ActivityMode | "all";
}

export interface Statement {
  sql: string;
  params: SqlValue[];
}

export function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

/** Resolves a name to a declared column. Every identifier that reaches SQL passes through here. */
export function findColumn(table: TableDefinition, name: string): ColumnDefinition {
  const column = table.columns.find((candidate) => candidate.name === name);
  if (!column) throw new Error(`Table "${table.name}" has no column "${name}".`);
  return column;
}

export function encodeValue(value: unknown): SqlValue {
  if (typeof value === "boolean") return Number(value);
  if (isStoredFile(value)) {
    const { key, name, type, size } = value;
    return JSON.stringify({ key, name, type, size });
  }
  return value as SqlValue;
}

export function decodeRow(table: TableDefinition, raw: RawRow): Record<string, unknown> {
  return Object.fromEntries(
    table.columns.map((column) => [column.name, decodeValue(column, raw[column.name] ?? null)]),
  );
}

/** Builds `a = ? AND b IS NULL` from a condition object. */
export function buildCondition(table: TableDefinition, where: object): Statement {
  const params: SqlValue[] = [];
  const terms = Object.entries(where).map(([name, value]) => {
    const column = quoteIdentifier(findColumn(table, name).name);
    // Dropping the term instead would silently widen the match to rows nobody asked for.
    if (value === undefined) throw new Error(`Condition "${table.name}.${name}" is undefined.`);
    if (value === null) return `${column} IS NULL`;
    if (Array.isArray(value)) {
      params.push(...value.map(encodeValue));
      return `${column} IN (${value.map(() => "?").join(", ")})`;
    }
    params.push(encodeValue(value));
    return `${column} = ?`;
  });
  return { sql: terms.length > 0 ? terms.join(" AND ") : "TRUE", params };
}

/** Builds the ` AND ...` that leaves only the visible or only the hidden rows. */
export function buildModeCondition(table: TableDefinition, mode: ActivityMode): string {
  const column = findSoftDeleteColumn(table);
  if (column) return ` AND ${quoteIdentifier(column.name)} IS ${mode === "hidden" ? "NOT NULL" : "NULL"}`;
  if (mode === "visible") return "";
  throw new HidingNotSupportedError(table);
}

export class HidingNotSupportedError extends Error {
  constructor({ name }: TableDefinition) {
    super(`"${name}" has no softDelete column, so its rows cannot be hidden.`);
  }
}

export function hasPrimaryKey(table: TableDefinition, values: RawRow): boolean {
  return getPrimaryKey(table).every(({ name }) => values[name] !== undefined && values[name] !== null);
}

/** Builds a condition that matches the rows whose primary key is one of `keys`. */
export function buildPrimaryKeyMatch(table: TableDefinition, keys: RawRow[]): Statement {
  const names = getPrimaryKey(table).map(({ name }) => name);
  if (keys.length === 1) {
    return buildCondition(table, Object.fromEntries(names.map((name) => [name, keys[0]![name]])));
  }
  const params = keys.flatMap((key) => names.map((name) => key[name]!));
  const columns = names.map(quoteIdentifier).join(", ");
  if (names.length === 1) return { sql: `${columns} IN (${keys.map(() => "?").join(", ")})`, params };
  const placeholders = `(${names.map(() => "?").join(", ")})`;
  return { sql: `(${columns}) IN (VALUES ${keys.map(() => placeholders).join(", ")})`, params };
}

/** Builds a SELECT that always ends with the primary key, so ties never come back in a random order. */
export function buildSelect<Row>(table: TableDefinition, { where = {}, orderBy = {}, limit, mode = "visible" }: Query<Row>): Statement {
  const { sql: matches, params } = buildCondition(table, where);
  const sql = mode === "all" ? matches : `${matches}${buildModeCondition(table, mode)}`;
  const requested = Object.entries(orderBy).map(
    ([name, direction]) => `${quoteIdentifier(findColumn(table, name).name)} ${direction === "desc" ? "DESC" : "ASC"}`,
  );
  const order = [...requested, ...getPrimaryKey(table).map(({ name }) => `${quoteIdentifier(name)} ASC`)].join(", ");
  return {
    sql: `SELECT * FROM ${quoteIdentifier(table.name)} WHERE ${sql} ORDER BY ${order}${limit === undefined ? "" : " LIMIT ?"}`,
    params: limit === undefined ? params : [...params, limit],
  };
}

function decodeValue(column: ColumnDefinition, value: SqlValue): unknown {
  if (value === null) return null;
  if (column.type === "BOOLEAN") return Boolean(value);
  if (column.type === "FILE") return JSON.parse(value as string);
  return value;
}

function isStoredFile(value: unknown): value is StoredFile {
  return typeof value === "object" && value !== null && "key" in value && "size" in value;
}
