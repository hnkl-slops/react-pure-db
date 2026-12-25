import type { Connection } from "./connection.ts";
import { getPrimaryKey } from "./schema.ts";
import type { TableDefinition } from "./schema.ts";
import { buildPrimaryKeyMatch, buildSelect, hasPrimaryKey, quoteIdentifier } from "./sql.ts";
import type { Query, RawRow } from "./sql.ts";

/** Remembers the rows read during one write, so that rendering and diffing do not read them again. */
export class RowCache {
  readonly #connection: Connection;
  readonly #tables: TableDefinition[];
  readonly #rows = new Map<string, Map<string, RawRow>>();
  readonly #results = new Map<string, Map<string, RawRow[]>>();

  constructor(connection: Connection, tables: TableDefinition[]) {
    this.#connection = connection;
    this.#tables = tables;
  }

  select<Row>(table: TableDefinition, query: Query<Row>): RawRow[] {
    const { sql, params } = buildSelect(table, query);
    const results = getOrCreateMap(this.#results, table.name);
    const key = JSON.stringify([sql, params]);
    const known = results.get(key);
    if (known) return known;

    const rows = this.#connection.prepare(sql).all(...params) as RawRow[];
    results.set(key, rows);
    this.#remember(table, rows);
    return rows;
  }

  /** Finds the row with the primary key in `values`, if there is a complete one. */
  find(table: TableDefinition, values: RawRow): RawRow | undefined {
    if (!hasPrimaryKey(table, values)) return undefined;
    return this.#getRow(table, values) ?? this.#load(table, [values])[0];
  }

  /** Reads all rows that `find` is about to ask for with a single query. */
  prefetch(table: TableDefinition, keys: RawRow[]): void {
    const unknown = keys.filter((key) => !this.#getRow(table, key));
    if (unknown.length > 0) this.#load(table, unknown);
  }

  /** Takes over a row that was just inserted or updated. */
  store(table: TableDefinition, row: RawRow): void {
    this.#results.delete(table.name);
    this.#remember(table, [row]);
  }

  /** Forgets deleted rows, and every row that may have changed with them through a foreign key. */
  remove(table: TableDefinition, deleted: RawRow[]): void {
    this.#results.delete(table.name);
    for (const row of deleted) this.#rows.get(table.name)?.delete(serializePrimaryKey(table, row));
    for (const name of this.#findDependentTables(table.name)) {
      this.#results.delete(name);
      this.#rows.delete(name);
    }
  }

  clear(): void {
    this.#results.clear();
    this.#rows.clear();
  }

  #getRow(table: TableDefinition, values: RawRow): RawRow | undefined {
    return this.#rows.get(table.name)?.get(serializePrimaryKey(table, values));
  }

  #load(table: TableDefinition, keys: RawRow[]): RawRow[] {
    const { sql, params } = buildPrimaryKeyMatch(table, keys);
    const rows = this.#connection
      .prepare(`SELECT * FROM ${quoteIdentifier(table.name)} WHERE ${sql}`)
      .all(...params) as RawRow[];
    this.#remember(table, rows);
    return rows;
  }

  #remember(table: TableDefinition, rows: RawRow[]): void {
    const known = getOrCreateMap(this.#rows, table.name);
    for (const row of rows) known.set(serializePrimaryKey(table, row), row);
  }

  #findDependentTables(name: string, found = new Set<string>()): Set<string> {
    for (const { name: dependent, columns } of this.#tables) {
      if (found.has(dependent) || !columns.some(({ references }) => references?.table === name)) continue;
      found.add(dependent);
      this.#findDependentTables(dependent, found);
    }
    return found;
  }
}

function serializePrimaryKey(table: TableDefinition, row: RawRow): string {
  return JSON.stringify(getPrimaryKey(table).map(({ name }) => row[name]));
}

function getOrCreateMap<Value>(maps: Map<string, Map<string, Value>>, name: string): Map<string, Value> {
  const map = maps.get(name) ?? new Map<string, Value>();
  maps.set(name, map);
  return map;
}
