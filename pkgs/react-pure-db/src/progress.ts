import type { ActivityMode } from "./elements.ts";
import type { ChangeHandler } from "./model.ts";
import type { TableDefinition } from "./schema.ts";
import type { RawRow } from "./sql.ts";

export type Handlers = (ChangeHandler<any> | undefined)[];

/** The row whose element encloses the one being written. */
export interface Parent {
  table: TableDefinition;
  row: RawRow;
}

export interface OpenCollection {
  table: TableDefinition;
  scope: RawRow;
  mode: ActivityMode;
  onChange: ChangeHandler<any> | undefined;
  /** Rows written so far, except the ones of fallbacks. */
  written: RawRow[];
}

/** What the position of an element implies for the rows in it. */
export interface Context {
  parent?: Parent;
  collection?: OpenCollection;
  isUnmounting?: boolean;
}

export interface FallbackRow extends Parent {
  handlers: Handlers;
}

/**
 * What a commit remembers while parts of its element still wait for promises.
 * A region is the content or the fallback of one `<Suspense>`, and each region is written once.
 */
export interface Progress {
  writtenRegions: Set<string>;
  /** By the path of the `<Suspense>`. */
  contexts: Map<string, Context>;
  /** Rows that a fallback added, by the path of its `<Suspense>`. */
  fallbackRows: Map<string, FallbackRow[]>;
  /** Collections that still show a fallback, by their path. Until it is gone, they delete nothing. */
  openCollections: Map<string, OpenCollection>;
}

export function createProgress(): Progress {
  return { writtenRegions: new Set(), contexts: new Map(), fallbackRows: new Map(), openCollections: new Map() };
}
