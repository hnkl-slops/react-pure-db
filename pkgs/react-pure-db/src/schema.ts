import type { Model } from "./model.ts";
import { quoteIdentifier } from "./sql.ts";

/** `BOOLEAN` and `FILE` are ordinary names to SQLite. They tell react-pure-db how to decode the value. */
export type ColumnType = "INTEGER" | "REAL" | "TEXT" | "BLOB" | "BOOLEAN" | "FILE";

export type Literal = string | number | boolean | null;

export type DeleteAction = "cascade" | "set null" | "restrict";

export interface Reference {
  table: string;
  column: string;
  onDelete: DeleteAction | null;
}

export interface ColumnDefinition {
  name: string;
  type: ColumnType;
  primaryKey: boolean;
  nullable: boolean;
  unique: boolean;
  default: Literal | undefined;
  check: string | null;
  generated: string | null;
  references: Reference | null;
  softDelete: boolean;
}

export interface IndexDefinition {
  columns: string[];
  unique: boolean;
}

export interface TableDefinition {
  name: string;
  columns: ColumnDefinition[];
  indexes: IndexDefinition[];
}

export type Models = Record<string, Model<any>>;

export function getPrimaryKey(table: TableDefinition): ColumnDefinition[] {
  return table.columns.filter((column) => column.primaryKey);
}

export function findSoftDeleteColumn(table: TableDefinition): ColumnDefinition | undefined {
  return table.columns.find((column) => column.softDelete);
}

/** An entry of SQLite's own schema table. */
export interface Definition {
  type: string;
  name: string;
  sql: string;
}

/** Writes the SQL that creates every table and index of the models, exactly as SQLite stores it. */
export function createDefinitions(models: Models): Definition[] {
  const tables = Object.values(models).map(({ table }) => table);
  assertReferences(tables);
  return tables.flatMap((table) => [createTable(table), ...table.indexes.map((index) => createIndex(table, index))]);
}

function createTable(table: TableDefinition): Definition {
  const primaryKey = getPrimaryKey(table).map(({ name }) => quoteIdentifier(name)).join(", ");
  const lines = [...table.columns.map(createColumn), `PRIMARY KEY (${primaryKey})`];
  const body = lines.map((line) => `  ${line}`).join(",\n");
  return { type: "table", name: table.name, sql: `CREATE TABLE ${quoteIdentifier(table.name)} (\n${body}\n)` };
}

function createColumn(column: ColumnDefinition): string {
  const { name, type, nullable, unique, default: value, check, generated, references } = column;
  return [
    quoteIdentifier(name),
    type,
    !nullable && "NOT NULL",
    unique && "UNIQUE",
    value !== undefined && `DEFAULT ${formatLiteral(value)}`,
    check && `CHECK (${check})`,
    generated && `GENERATED ALWAYS AS (${generated}) STORED`,
    references && `REFERENCES ${quoteIdentifier(references.table)} (${quoteIdentifier(references.column)})`,
    references?.onDelete && `ON DELETE ${references.onDelete.toUpperCase()}`,
  ]
    .filter(Boolean)
    .join(" ");
}

function createIndex(table: TableDefinition, { columns, unique }: IndexDefinition): Definition {
  const name = `${table.name}_by_${columns.join("_")}`;
  const target = `${quoteIdentifier(table.name)} (${columns.map(quoteIdentifier).join(", ")})`;
  return { type: "index", name, sql: `CREATE ${unique ? "UNIQUE " : ""}INDEX ${quoteIdentifier(name)} ON ${target}` };
}

function formatLiteral(value: Literal): string {
  if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
  if (typeof value === "boolean") return value ? "1" : "0";
  return String(value ?? "NULL");
}

/** SQLite accepts a reference to nothing and fails only at the first write. */
function assertReferences(tables: TableDefinition[]): void {
  for (const { name: source, columns } of tables) {
    for (const { name, references } of columns) {
      if (!references) continue;
      const target = tables.find((table) => table.name === references.table);
      if (!target?.columns.some((column) => column.name === references.column)) {
        throw new Error(`"${source}.${name}" references "${references.table}.${references.column}", which does not exist.`);
      }
    }
  }
}
