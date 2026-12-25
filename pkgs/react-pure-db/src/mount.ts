import type { Connection } from "./connection.ts";
import { isEqual } from "./equality.ts";
import { createDefinitions } from "./schema.ts";
import type { Definition, Models } from "./schema.ts";
import { quoteIdentifier } from "./sql.ts";

/**
 * Gives a database the tables that the models describe, and reports whether it had to.
 * A database with any other schema is unmounted first: every table is dropped with all of its rows.
 */
export function mount(connection: Connection, models: Models): boolean {
  if (isMounted(connection, models)) return false;

  // Dropping a referenced table would otherwise fail or cascade, depending on the order.
  connection.exec("PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE");
  try {
    for (const { type, name } of readDefinitions(connection)) {
      if (type === "table" || type === "view") connection.exec(`DROP ${type} IF EXISTS main.${quoteIdentifier(name)}`);
    }
    for (const { sql } of createDefinitions(models)) connection.exec(sql);
    connection.exec("COMMIT");
  } finally {
    if (connection.isTransaction) connection.exec("ROLLBACK");
    connection.exec("PRAGMA foreign_keys = ON");
  }
  return true;
}

export function isMounted(connection: Connection, models: Models): boolean {
  return isEqual(sortByName(readDefinitions(connection)), sortByName(createDefinitions(models)));
}

/** Virtual tables come first, because dropping one also drops the tables it manages. */
function readDefinitions(connection: Connection): Definition[] {
  return connection
    .prepare(`
      SELECT type, name, sql FROM main.sqlite_schema
      WHERE name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
      ORDER BY sql LIKE 'CREATE VIRTUAL%' DESC
    `)
    .all() as Definition[];
}

function sortByName(definitions: Definition[]): Definition[] {
  return definitions.toSorted((left, right) => (left.name < right.name ? -1 : 1));
}
