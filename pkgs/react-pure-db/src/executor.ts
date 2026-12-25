import type { Connection, SqlValue } from "./connection.ts";
import type { ActivityMode, HostNode } from "./elements.ts";
import { isEqual } from "./equality.ts";
import type { ChangeHandler } from "./model.ts";
import type { RowCache } from "./row-cache.ts";
import { findSoftDeleteColumn } from "./schema.ts";
import type { TableDefinition } from "./schema.ts";
import { buildCondition, buildModeCondition, buildPrimaryKeyMatch, decodeRow, encodeValue, findColumn, hasPrimaryKey, HidingNotSupportedError, quoteIdentifier } from "./sql.ts";
import type { RawRow, Statement } from "./sql.ts";
import type { StoredFile } from "./storage.ts";

/** A call of an `onChange` that is due once the transaction is committed. */
export interface Notification {
  handler: ChangeHandler<any>;
  row: Record<string, unknown> | null;
  previous: Record<string, unknown> | null;
}

export interface WrittenRow {
  table: string;
  row: Record<string, unknown>;
}

type RowNode = Extract<HostNode, { type: "db-row" }>;
type CollectionNode = Extract<HostNode, { type: "db-collection" }>;

type Handlers = (ChangeHandler<any> | undefined)[];

/** The row whose element encloses the one being written. */
interface Parent {
  table: TableDefinition;
  row: RawRow;
}

/** Diffs a host tree against the database and writes the difference in document order. */
export class Executor {
  /** The writes that took effect. Statements undone by a nested rollback are not included. */
  readonly statements: Statement[] = [];
  readonly rows: WrittenRow[] = [];
  readonly notifications: Notification[] = [];
  readonly #connection: Connection;
  readonly #cache: RowCache;
  readonly #uploads: ReadonlyMap<Blob, StoredFile>;
  readonly #now: string;

  constructor(connection: Connection, cache: RowCache, uploads: ReadonlyMap<Blob, StoredFile>, now: string) {
    this.#connection = connection;
    this.#cache = cache;
    this.#uploads = uploads;
    this.#now = now;
  }

  execute(nodes: HostNode[], parent?: Parent): void {
    for (const node of nodes) {
      switch (node.type) {
        case "db-row":
          this.#mount(node, {}, node.mode, [node.props.onChange], parent);
          break;
        case "db-collection":
          this.#reconcile(node, parent);
          break;
        case "db-unmount":
          for (const child of node.children) this.#unmount(child, parent);
          break;
        case "db-transaction":
          this.#runNested(node.children, parent);
          break;
        case "db-fallback":
          throw new Error("A fallback can only be rendered by <Transaction>.");
      }
    }
  }

  #mount(node: RowNode, scope: RawRow, mode: ActivityMode | null, handlers: Handlers, parent?: Parent): void {
    const { table } = node.props;
    const resolved = this.#resolveValues(node, scope, parent);
    const current = this.#cache.find(table, resolved);
    const values = { ...resolved, ...this.#resolveSoftDelete(table, mode, current) };
    const row = current ? this.#update(table, current, values) : this.#insert(table, values);
    if (row !== current) this.#notify(table, handlers, row, current ?? null);
    this.rows.push({ table: table.name, row: decodeRow(table, row) });
    this.execute(node.children, { table, row });
  }

  #reconcile({ props: { table, where, onChange }, mode, children }: CollectionNode, parent?: Parent): void {
    const missing = Object.keys(where).find((name) => where[name] === undefined);
    // Ignoring it would widen the scope, and everything in the scope that is not rendered gets deleted.
    if (missing) throw new Error(`<Collection> condition "${table.name}.${missing}" is undefined.`);
    const scope = { ...(parent && resolveForeignKey(table, parent, where)), ...this.#encodeValues(table, where) };
    const rows = children.map((child) => {
      if (child.type === "db-row" && child.props.table.name === table.name) return child;
      throw new Error(`<Collection> of "${table.name}" accepts only rows of that table.`);
    });

    const kept = rows
      .map((child) => this.#resolveValues(child, scope))
      .filter((values) => hasPrimaryKey(table, values));
    // Deleting first lets a rendered row take over a UNIQUE value from a row that is going away.
    for (const deleted of this.#deleteExcept(table, scope, mode ?? "visible", kept)) {
      this.#notify(table, [onChange], null, deleted);
    }
    this.#cache.prefetch(table, kept);
    for (const child of rows) {
      this.#mount(child, scope, child.mode ?? mode ?? "visible", [child.props.onChange, onChange]);
    }
  }

  #unmount(node: HostNode, parent?: Parent): void {
    if (node.type !== "db-row" || node.children.length > 0) {
      throw new Error("<Unmount> accepts only rows without children.");
    }
    const { table, onChange } = node.props;
    const values = this.#resolveValues(node, {}, parent);
    if (!hasPrimaryKey(table, values)) {
      throw new Error(`<Unmount> needs the primary key of "${table.name}".`);
    }
    for (const deleted of this.#delete(table, buildPrimaryKeyMatch(table, [values]))) {
      this.#notify(table, [onChange], null, deleted);
    }
  }

  #runNested(children: HostNode[], parent?: Parent): void {
    const fallback = children.find((child) => child.type === "db-fallback");
    const statementCount = this.statements.length;
    const rowCount = this.rows.length;
    const notificationCount = this.notifications.length;

    this.#connection.exec("SAVEPOINT react_pure_db");
    try {
      this.execute(children.filter((child) => child !== fallback), parent);
      this.#connection.exec("RELEASE react_pure_db");
    } catch (error) {
      // SQLite aborts the outer transaction by itself on errors such as a full disk.
      if (!this.#connection.isTransaction) throw error;
      this.#connection.exec("ROLLBACK TO react_pure_db; RELEASE react_pure_db");
      this.#cache.clear();
      this.statements.length = statementCount;
      this.rows.length = rowCount;
      this.notifications.length = notificationCount;
      if (!fallback) throw error;
      this.execute(fallback.children, parent);
    }
  }

  /** Keeps the time at which an already hidden row was hidden. */
  #resolveSoftDelete(table: TableDefinition, mode: ActivityMode | null, current: RawRow | undefined): RawRow {
    if (mode === null) return {};
    const column = findSoftDeleteColumn(table);
    if (column) return { [column.name]: mode === "hidden" ? (current?.[column.name] ?? this.#now) : null };
    if (mode === "visible") return {};
    throw new HidingNotSupportedError(table);
  }

  /** Merges what an element says with what its position implies. Position wins, so moving an element moves the row. */
  #resolveValues({ props: { table, values } }: RowNode, scope: RawRow, parent?: Parent): RawRow {
    return {
      ...this.#encodeValues(table, values),
      ...(parent && resolveForeignKey(table, parent, values)),
      ...scope,
    };
  }

  #encodeValues(table: TableDefinition, values: Record<string, unknown>): RawRow {
    return Object.fromEntries(
      Object.entries(values)
        .filter(([name, value]) => !findColumn(table, name).generated && value !== undefined)
        .map(([name, value]) => [name, encodeValue(value instanceof Blob ? this.#uploads.get(value) : value)]),
    );
  }

  #insert(table: TableDefinition, values: RawRow): RawRow {
    const names = Object.keys(values);
    const body =
      names.length > 0
        ? `(${names.map(quoteIdentifier).join(", ")}) VALUES (${names.map(() => "?").join(", ")})`
        : "DEFAULT VALUES";
    return this.#write(table, `INSERT INTO ${quoteIdentifier(table.name)} ${body} RETURNING *`, Object.values(values));
  }

  #update(table: TableDefinition, current: RawRow, values: RawRow): RawRow {
    const changes = Object.entries(values).filter(
      ([name, value]) => !findColumn(table, name).primaryKey && !isEqual(current[name], value),
    );
    if (changes.length === 0) return current;

    const { sql, params } = buildPrimaryKeyMatch(table, [current]);
    const assignments = changes.map(([name]) => `${quoteIdentifier(name)} = ?`).join(", ");
    return this.#write(table, `UPDATE ${quoteIdentifier(table.name)} SET ${assignments} WHERE ${sql} RETURNING *`, [
      ...changes.map(([, value]) => value),
      ...params,
    ]);
  }

  #deleteExcept(table: TableDefinition, scope: RawRow, mode: ActivityMode, kept: RawRow[]): RawRow[] {
    const { sql: matches, params } = buildCondition(table, scope);
    const sql = `${matches}${buildModeCondition(table, mode)}`;
    if (kept.length === 0) return this.#delete(table, { sql, params });
    const match = buildPrimaryKeyMatch(table, kept);
    return this.#delete(table, { sql: `${sql} AND NOT (${match.sql})`, params: [...params, ...match.params] });
  }

  /** Returns the rows as they were before they were deleted. */
  #delete(table: TableDefinition, condition: Statement): RawRow[] {
    const statement = {
      sql: `DELETE FROM ${quoteIdentifier(table.name)} WHERE ${condition.sql} RETURNING *`,
      params: condition.params,
    };
    const deleted = this.#connection.prepare(statement.sql).all(...statement.params) as RawRow[];
    if (deleted.length === 0) return [];
    this.#cache.remove(table, deleted);
    this.statements.push(statement);
    return deleted;
  }

  #notify(table: TableDefinition, handlers: Handlers, row: RawRow | null, previous: RawRow | null): void {
    for (const handler of handlers) {
      if (!handler) continue;
      this.notifications.push({
        handler,
        row: row && decodeRow(table, row),
        previous: previous && decodeRow(table, previous),
      });
    }
  }

  /** Runs an INSERT or an UPDATE of a single row and returns the row as it is stored. */
  #write(table: TableDefinition, sql: string, params: SqlValue[]): RawRow {
    const row = this.#connection.prepare(sql).get(...params) as RawRow;
    this.#cache.store(table, row);
    this.statements.push({ sql, params });
    return row;
  }
}

/** Finds the columns that tie a nested row to the row around it. */
function resolveForeignKey(table: TableDefinition, parent: Parent, specified: Record<string, unknown>): RawRow {
  const candidates = table.columns.filter(({ references }) => references?.table === parent.table.name);
  if (candidates.length === 0) {
    throw new Error(`"${table.name}" is nested in "${parent.table.name}" but has no foreign key to it.`);
  }
  const open = candidates.length === 1 ? candidates : candidates.filter(({ name }) => specified[name] === undefined);
  if (open.length > 1) {
    throw new Error(
      `"${table.name}" has several foreign keys to "${parent.table.name}". Specify all but one of: ${open.map(({ name }) => name).join(", ")}.`,
    );
  }
  return Object.fromEntries(open.map(({ name, references }) => [name, parent.row[references!.column]!]));
}
