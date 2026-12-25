import { createElement } from "react";
import type { ReactElement, ReactNode } from "react";
import type { Connection } from "./connection.ts";
import type { HostNode } from "./elements.ts";
import { isEqual } from "./equality.ts";
import { Executor } from "./executor.ts";
import type { WrittenRow } from "./executor.ts";
import { TransactionContext } from "./hooks.ts";
import type { Model } from "./model.ts";
import { isMounted } from "./mount.ts";
import { parseQuery } from "./query.ts";
import { renderToTree, Suspended } from "./renderer.ts";
import type { RenderedTree } from "./renderer.ts";
import { RowCache } from "./row-cache.ts";
import type { Models, TableDefinition } from "./schema.ts";
import { decodeRow, quoteIdentifier, buildSelect } from "./sql.ts";
import type { Query, RawRow, Statement } from "./sql.ts";
import { describeFile } from "./storage.ts";
import type { FileStorage, StoredFile } from "./storage.ts";

export interface DatabaseOptions {
  connection: Connection;
  /** Every model of the database, usually `import * as models`. */
  models: Models;
  storage: FileStorage;
  /** The only clock a render can see. */
  now?: () => Date;
}

export interface WriteResult {
  /** Every row of the element as it is stored, in document order. */
  rows: WrittenRow[];
  statements: Statement[];
}

export interface TransactionHandle {
  /** Fixed for the whole transaction, including retries. */
  readonly now: string;
  /** Makes the database match an element, within this transaction. */
  write(element: ReactNode): WriteResult;
}

/** Interrupts a transaction whose files are not in storage yet. */
class UploadRequired extends Error {}

/** One run of a transaction callback. */
interface Attempt {
  /** Files that must be in storage before the callback can run again. */
  missingFiles: Set<Blob>;
  /** A promise that must resolve before the callback can run again. */
  resumed: Promise<void> | null;
  afterCommit: (() => unknown)[];
}

const MAX_SUSPENSIONS = 100;

export class Database {
  readonly storage: FileStorage;
  readonly #connection: Connection;
  readonly #tables: TableDefinition[];
  readonly #fileColumns: { table: string; column: string }[];
  readonly #now: () => Date;
  #queue: Promise<unknown> = Promise.resolve();

  constructor({ connection, models, storage, now = () => new Date() }: DatabaseOptions) {
    this.storage = storage;
    this.#connection = connection;
    this.#now = now;

    this.#tables = Object.values(models).map(({ table }) => table);
    if (!isMounted(connection, models)) {
      throw new Error("The database does not have the schema of the models. Call mount() first.");
    }

    this.#fileColumns = this.#tables.flatMap((table) =>
      table.columns
        .filter((column) => column.type === "FILE")
        .map((column) => ({ table: table.name, column: column.name })),
    );
    connection.exec("PRAGMA foreign_keys = ON");
    this.#trackReplacedFiles();
  }

  /** The rows of a query element have no type of their own, so give the variable one. */
  find<Row>(model: Model<Row>): Row[];
  find<Row>(query: ReactElement): Row[];
  find(source: Model<any> | ReactElement): unknown[] {
    const { table, query } = parseQuery(source);
    return this.#select(table, query);
  }

  /** Returns the first row that `find` would return. */
  first<Row>(model: Model<Row>): Row | undefined;
  first<Row>(query: ReactElement): Row | undefined;
  first(source: Model<any> | ReactElement): unknown {
    const { table, query } = parseQuery(source);
    return this.#select(table, { ...query, limit: 1 })[0];
  }

  #select(table: TableDefinition, query: Query<any>): unknown[] {
    const { sql, params } = buildSelect(table, query);
    const rows = this.#connection.prepare(sql).all(...params) as RawRow[];
    return rows.map((row) => decodeRow(table, row));
  }

  /**
   * Runs `callback` between BEGIN and COMMIT. A throw rolls everything back.
   * The callback must be synchronous and pure, because it runs again after files are uploaded or promises are resolved.
   */
  transaction<Result>(callback: (transaction: TransactionHandle) => Result): Promise<Result> {
    return this.#runWithEffects(callback);
  }

  /** Runs effects and `onChange` after leaving the queue, because one that writes would otherwise wait for itself. */
  async #runWithEffects<Result>(callback: (transaction: TransactionHandle) => Result): Promise<Result> {
    const { result, afterCommit } = await this.#enqueue(() => this.#run(callback, "COMMIT"));
    const calls = await Promise.allSettled(afterCommit.map(async (run) => run()));
    const failure = calls.find(({ status }) => status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
    return result;
  }

  /** Makes the database match an element, in one transaction. */
  commit(element: ReactNode): Promise<WriteResult> {
    return this.transaction(({ write }) => write(element));
  }

  /** Returns what `commit` would do, without keeping any of it. */
  plan(element: ReactNode): Promise<WriteResult> {
    return this.#enqueue(async () => {
      const { result } = await this.#run(({ write }) => write(element), "ROLLBACK");
      return result;
    });
  }

  /** Deletes stored files that no row refers to, such as leftovers of a crashed process. */
  sweep(): Promise<string[]> {
    return this.#enqueue(async () => {
      const orphans = this.#findUnreferencedKeys(await this.storage.list());
      await Promise.all(orphans.map((key) => this.storage.delete(key)));
      return orphans;
    });
  }

  /** Runs writers one at a time, so that an upload is never swept before its row is committed. */
  #enqueue<Result>(task: () => Promise<Result>): Promise<Result> {
    const result = this.#queue.then(task);
    this.#queue = result.catch(() => {});
    return result;
  }

  async #run<Result>(
    callback: (transaction: TransactionHandle) => Result,
    ending: "COMMIT" | "ROLLBACK",
  ): Promise<{ result: Result; afterCommit: Attempt["afterCommit"] }> {
    const now = this.#now().toISOString();
    const uploads = new Map<Blob, StoredFile>();
    let replaced: string[] = [];
    let suspensions = 0;

    try {
      while (true) {
        const attempt: Attempt = { missingFiles: new Set(), resumed: null, afterCommit: [] };
        this.#connection.exec("BEGIN IMMEDIATE");
        try {
          const result = callback({ now, write: (element) => this.#write(element, now, uploads, attempt) });
          if (result instanceof Promise) {
            result.catch(() => {});
            throw new TypeError("A transaction callback must be synchronous.");
          }
          if (!isInterrupted(attempt)) {
            if (ending === "COMMIT") replaced = this.#takeReplacedFiles();
            this.#connection.exec(ending);
            return { result, afterCommit: attempt.afterCommit };
          }
        } catch (error) {
          if (!isInterrupted(attempt)) throw error;
        } finally {
          if (this.#connection.isTransaction) this.#connection.exec("ROLLBACK");
        }
        if (attempt.resumed && ++suspensions > MAX_SUSPENSIONS) {
          throw new Error("A component keeps waiting for new promises. Create promises outside components.");
        }
        await attempt.resumed;
        await this.#upload(attempt.missingFiles, uploads);
      }
    } finally {
      const orphans = this.#findUnreferencedKeys([...[...uploads.values()].map(({ key }) => key), ...replaced]);
      // The outcome of the transaction is already decided. `sweep` picks up whatever fails to be deleted here.
      await Promise.allSettled(orphans.map((key) => this.storage.delete(key)));
    }
  }

  #write(
    element: ReactNode,
    now: string,
    uploads: ReadonlyMap<Blob, StoredFile>,
    attempt: Attempt,
  ): WriteResult {
    const cache = new RowCache(this.#connection, this.#tables);
    const provided = createElement(TransactionContext, { value: { cache, now } }, element);
    let tree: RenderedTree;
    try {
      tree = renderToTree(provided);
    } catch (error) {
      if (error instanceof Suspended) attempt.resumed = error.resumed;
      throw error;
    }
    const files = collectFiles(tree.nodes);
    const secondTree = renderToTree(provided);
    const secondFiles = collectFiles(secondTree.nodes);
    if (
      files.length !== secondFiles.length ||
      files.some((file, index) => file !== secondFiles[index]) ||
      !isEqual(omitHandlers(tree.nodes), omitHandlers(secondTree.nodes))
    ) {
      throw new Error("Two renders of the same element produced different rows. Use useNow() instead of the clock and pass random values as props.");
    }

    for (const file of files) {
      if (!uploads.has(file)) attempt.missingFiles.add(file);
    }
    if (attempt.missingFiles.size > 0) throw new UploadRequired();

    const executor = new Executor(this.#connection, cache, uploads, now);
    executor.execute(tree.nodes);
    for (const runEffect of tree.layoutEffects) runEffect();
    attempt.afterCommit.push(
      ...executor.notifications.map(({ handler, row, previous }) => () => handler(row, previous)),
      ...tree.passiveEffects,
    );
    return { rows: executor.rows, statements: executor.statements };
  }

  async #upload(files: Set<Blob>, uploads: Map<Blob, StoredFile>): Promise<void> {
    const known = new Set([...uploads.values()].map(({ key }) => key));
    const results = await Promise.allSettled(
      [...files].map(async (file) => {
        const stored = await describeFile(file);
        // Without this check, a callback that calls `new File()` would be retried forever.
        if (known.has(stored.key)) throw new Error("Create files outside the transaction callback.");
        await this.storage.put(stored.key, file);
        uploads.set(file, stored);
      }),
    );
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
  }

  /** Uses triggers because rows removed by ON DELETE CASCADE are invisible to JavaScript. */
  #trackReplacedFiles(): void {
    this.#connection.exec("CREATE TEMP TABLE IF NOT EXISTS react_pure_db_replaced_files (key TEXT NOT NULL)");
    for (const { table, column } of this.#fileColumns) {
      const old = `OLD.${quoteIdentifier(column)}`;
      const body = `BEGIN INSERT INTO react_pure_db_replaced_files SELECT json_extract(${old}, '$.key') WHERE ${old} IS NOT NULL; END`;
      const name = `react_pure_db_${table}_${column}`;
      this.#connection.exec(`
        CREATE TEMP TRIGGER IF NOT EXISTS ${quoteIdentifier(`${name}_delete`)}
        AFTER DELETE ON main.${quoteIdentifier(table)} ${body};
        CREATE TEMP TRIGGER IF NOT EXISTS ${quoteIdentifier(`${name}_update`)}
        AFTER UPDATE OF ${quoteIdentifier(column)} ON main.${quoteIdentifier(table)} ${body};
      `);
    }
  }

  #takeReplacedFiles(): string[] {
    const rows = this.#connection.prepare("SELECT key FROM react_pure_db_replaced_files").all() as { key: string }[];
    this.#connection.exec("DELETE FROM react_pure_db_replaced_files");
    return rows.map(({ key }) => key);
  }

  #findUnreferencedKeys(keys: string[]): string[] {
    const lookups = this.#fileColumns.map(({ table, column }) =>
      this.#connection.prepare(`SELECT 1 FROM ${quoteIdentifier(table)} WHERE json_extract(${quoteIdentifier(column)}, '$.key') = ? LIMIT 1`),
    );
    return [...new Set(keys)].filter((key) => lookups.every((lookup) => lookup.get(key) === undefined));
  }
}

function isInterrupted({ missingFiles, resumed }: Attempt): boolean {
  return missingFiles.size > 0 || resumed !== null;
}

/** Handlers written inline are new functions in every render, which says nothing about the rows. */
function omitHandlers(nodes: HostNode[]): object[] {
  return nodes.map((node) => ({
    ...node,
    props: { ...node.props, onChange: undefined },
    children: omitHandlers(node.children),
  }));
}

function collectFiles(nodes: HostNode[]): Blob[] {
  return nodes.flatMap((node) => [
    ...(node.type === "db-row" ? Object.values(node.props.values).filter((value) => value instanceof Blob) : []),
    ...collectFiles(node.children),
  ]);
}
