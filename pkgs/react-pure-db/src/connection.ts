export type SqlValue = null | number | bigint | string | Uint8Array;

/** The part of `DatabaseSync` from `node:sqlite` that this library uses. */
export interface Connection {
  readonly isTransaction: boolean;
  exec(sql: string): void;
  prepare(sql: string): {
    all(...params: SqlValue[]): unknown[];
    get(...params: SqlValue[]): unknown;
  };
}
