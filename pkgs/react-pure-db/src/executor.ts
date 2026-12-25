import type { Connection, SqlValue } from "./connection.ts";
import { getRegion, hasPending } from "./elements.ts";
import type { ActivityMode, HostNode, SuspenseNode, TreeNode } from "./elements.ts";
import { isEqual } from "./equality.ts";
import type { ChangeHandler } from "./model.ts";
import type { Context, FallbackRow, Handlers, OpenCollection, Parent, Progress } from "./progress.ts";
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
  readonly #progress: Progress;
  /** Collect the rows added by the fallbacks that are being written, from the outside in. */
  readonly #fallbacks: FallbackRow[][] = [];

  constructor(
    connection: Connection,
    cache: RowCache,
    uploads: ReadonlyMap<Blob, StoredFile>,
    now: string,
    progress: Progress,
  ) {
    this.#connection = connection;
    this.#cache = cache;
    this.#uploads = uploads;
    this.#now = now;
    this.#progress = progress;
  }

  /** Writes the regions of a tree that were not written before. */
  execute(root: SuspenseNode): void {
    this.#enter(root, {});
  }

  #enter(node: SuspenseNode, context: Context): void {
    const { writtenRegions, contexts, fallbackRows } = this.#progress;
    const region = getRegion(node);
    if (writtenRegions.has(region)) {
      this.#revisit(node.children);
      return;
    }
    writtenRegions.add(region);
    contexts.set(node.path, context);

    if (!node.isPending) {
      this.#removeFallback(node);
      this.#writeNodes(node.children, context);
      return;
    }
    const added: FallbackRow[] = [];
    fallbackRows.set(node.path, added);
    this.#fallbacks.push(added);
    this.#writeNodes(node.children, context);
    this.#fallbacks.pop();
  }

  /** Looks for new regions inside of nodes that were written in an earlier transaction. */
  #revisit(nodes: TreeNode[]): void {
    for (const node of nodes) {
      if (node.type === "suspense") {
        const context = this.#progress.contexts.get(node.path);
        if (context) this.#enter(node, context);
        continue;
      }
      const collection = this.#progress.openCollections.get(node.path);
      if (collection && !hasPending(node.children)) {
        this.#progress.openCollections.delete(node.path);
        this.#deleteMissing(collection, node.children);
      }
      this.#revisit(node.children);
    }
  }

  #writeNodes(nodes: TreeNode[], context: Context): void {
    const { parent, collection } = context;
    for (const node of nodes) {
      if (node.type === "suspense") this.#enter(node, context);
      else if (context.isUnmounting) this.#unmount(node, parent);
      else if (collection) this.#mountInCollection(node, collection);
      else this.#writeNode(node, parent);
    }
  }

  #writeNode(node: HostNode, parent?: Parent): void {
    switch (node.type) {
      case "db-row":
        this.#mount(node, {}, node.mode, [node.props.onChange], parent);
        break;
      case "db-collection":
        this.#reconcile(node, parent);
        break;
      case "db-unmount":
        this.#writeNodes(node.children, { ...(parent && { parent }), isUnmounting: true });
        break;
      case "db-transaction":
        this.#runNested(node.children, parent);
        break;
      case "db-fallback":
        throw new Error("A fallback can only be rendered by <Transaction>.");
    }
  }

  #mount(node: RowNode, scope: RawRow, mode: ActivityMode | null, handlers: Handlers, parent?: Parent): RawRow {
    const { table } = node.props;
    const resolved = this.#resolveValues(node, scope, parent);
    const current = this.#cache.find(table, resolved);
    const values = { ...resolved, ...this.#resolveSoftDelete(table, mode, current) };
    const row = current ? this.#update(table, current, values) : this.#insert(table, values);
    if (row !== current) this.#notify(table, handlers, row, current ?? null);
    if (this.#fallbacks.length === 0) this.rows.push({ table: table.name, row: decodeRow(table, row) });
    if (!current) for (const added of this.#fallbacks) added.push({ table, row, handlers });
    this.#writeNodes(node.children, { parent: { table, row } });
    return row;
  }

  #mountInCollection(node: HostNode, { table, scope, mode, onChange, written }: OpenCollection): void {
    assertRowOf(table, node);
    const row = this.#mount(node, scope, node.mode ?? mode, [node.props.onChange, onChange]);
    if (this.#fallbacks.length === 0) written.push(row);
  }

  #reconcile(node: CollectionNode, parent?: Parent): void {
    const { table, where, onChange } = node.props;
    const missing = Object.keys(where).find((name) => where[name] === undefined);
    // Ignoring it would widen the scope, and everything in the scope that is not rendered gets deleted.
    if (missing) throw new Error(`<Collection> condition "${table.name}.${missing}" is undefined.`);
    const scope = { ...(parent && resolveForeignKey(table, parent, where)), ...this.#encodeValues(table, where) };
    const collection: OpenCollection = { table, scope, mode: node.mode ?? "visible", onChange, written: [] };

    if (hasPending(node.children)) this.#progress.openCollections.set(node.path, collection);
    else this.#deleteMissing(collection, node.children);
    this.#writeNodes(node.children, { collection });
  }

  /** Deletes before writing, so that a rendered row can take over a UNIQUE value from a row that is going away. */
  #deleteMissing({ table, scope, mode, onChange, written }: OpenCollection, nodes: TreeNode[]): void {
    const rendered = flattenSuspense(nodes)
      .map((node) => {
        assertRowOf(table, node);
        return this.#resolveValues(node, scope);
      })
      .filter((values) => hasPrimaryKey(table, values));
    for (const deleted of this.#deleteExcept(table, scope, mode, [...written, ...rendered])) {
      this.#notify(table, [onChange], null, deleted);
    }
    this.#cache.prefetch(table, rendered);
  }

  /** Deletes the rows that a fallback added, unless the content that replaces it renders them as well. */
  #removeFallback({ path, children }: SuspenseNode): void {
    const added = this.#progress.fallbackRows.get(path) ?? [];
    this.#progress.fallbackRows.delete(path);
    const kept = added.length > 0 ? collectRows(children) : [];
    for (const { table, row, handlers } of added.toReversed()) {
      const current = this.#cache.find(table, row);
      // Another write may have changed the row since, or added a new one under the same id.
      if (!current || !isEqual(current, row)) continue;
      const isKept = kept.some((node) => {
        if (node.props.table.name !== table.name) return false;
        const values = this.#encodeValues(table, node.props.values);
        return hasPrimaryKey(table, values) && isEqual(this.#cache.find(table, values), current);
      });
      if (isKept) continue;
      for (const deleted of this.#delete(table, buildPrimaryKeyMatch(table, [row]))) {
        this.#notify(table, handlers, null, deleted);
      }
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

  #runNested(children: TreeNode[], parent?: Parent): void {
    const context: Context = parent ? { parent } : {};
    const fallback = children.find((child) => child.type === "db-fallback");
    const statementCount = this.statements.length;
    const rowCount = this.rows.length;
    const notificationCount = this.notifications.length;
    const fallbackCounts = this.#fallbacks.map((added) => added.length);

    this.#connection.exec("SAVEPOINT react_pure_db");
    try {
      this.#writeNodes(children.filter((child) => child !== fallback), context);
      this.#connection.exec("RELEASE react_pure_db");
    } catch (error) {
      // SQLite aborts the outer transaction by itself on errors such as a full disk.
      if (!this.#connection.isTransaction) throw error;
      this.#connection.exec("ROLLBACK TO react_pure_db; RELEASE react_pure_db");
      this.#cache.clear();
      this.statements.length = statementCount;
      this.rows.length = rowCount;
      this.notifications.length = notificationCount;
      for (const [index, added] of this.#fallbacks.entries()) added.length = fallbackCounts[index]!;
      if (!fallback) throw error;
      this.#writeNodes(fallback.children, context);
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

function assertRowOf(table: TableDefinition, node: HostNode): asserts node is RowNode {
  if (node.type === "db-row" && node.props.table.name === table.name) return;
  throw new Error(`<Collection> of "${table.name}" accepts only rows of that table.`);
}

function flattenSuspense(nodes: TreeNode[]): HostNode[] {
  return nodes.flatMap((node) => (node.type === "suspense" ? flattenSuspense(node.children) : [node]));
}

function collectRows(nodes: TreeNode[]): RowNode[] {
  return nodes.flatMap((node) => [...(node.type === "db-row" ? [node] : []), ...collectRows(node.children)]);
}
