import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import { generateRows } from "../src/generate.ts";
import { Column, defineModel, Index, mount, Table } from "../src/index.ts";
import { createDefinitions } from "../src/schema.ts";

declare module "../src/model.ts" {
  interface Rows {
    categories: { id: number; name: string };
    posts: { id: string; category_id: number | null };
  }
}

const Category = defineModel(
  "categories",
  <Table>
    <Column name="id" type="INTEGER" primaryKey />
    <Column name="name" type="TEXT" unique default="it's" />
  </Table>,
);
const Post = defineModel(
  "posts",
  <Table>
    <Column name="id" type="TEXT" primaryKey />
    <Column name="category_id" type="INTEGER" nullable references="categories.id" onDelete="set null" />
    <Column name="cover" type="FILE" nullable />
    <Column name="published" type="BOOLEAN" default={false} />
    <Column name="stars" type="INTEGER" default={0} check="stars BETWEEN 0 AND 5" />
    <Column name="slug" type="TEXT" generated="lower(id)" />
    <Index columns={["category_id", "stars"]} />
    <Index columns={["slug"]} unique />
  </Table>,
);
const models = { Category, Post };

test("models become SQL", () => {
  expect(createDefinitions(models).map(({ sql }) => sql).join(";\n")).toMatchSnapshot();
});

test("models become row types", () => {
  expect(generateRows(models)).toMatchSnapshot();
});

test("definitions that cannot work are refused", () => {
  expect(() => defineModel("posts", <Table><Column name="id" type="INTEGER" /></Table>)).toThrow("no primary key");
  expect(() => defineModel("posts", <Table><Column name="key" type="TEXT" primaryKey /></Table>)).toThrow("reserved");
  expect(() => defineModel("posts", <Table><p /></Table>)).toThrow("accepts only");
  expect(() => createDefinitions({ Post })).toThrow('"categories.id", which does not exist');
});

describe("mount", () => {
  let connection: DatabaseSync;
  const countCategories = () => connection.prepare("SELECT count(*) AS count FROM categories").get()!.count;

  beforeEach(() => {
    connection = new DatabaseSync(":memory:");
    mount(connection, models);
    connection.exec("INSERT INTO categories (name) VALUES ('a'); INSERT INTO posts (id, category_id) VALUES ('X', 1)");
  });

  test("integer primary keys are assigned by SQLite", () => {
    expect(connection.prepare("SELECT id FROM categories").get()!.id).toBe(1);
  });

  test("the same models keep the rows", () => {
    expect(mount(connection, models)).toBe(false);
    expect(countCategories()).toBe(1);
  });

  test("any other schema is dropped with every row", () => {
    connection.exec("CREATE TABLE leftovers (id INTEGER PRIMARY KEY); CREATE VIEW ids AS SELECT id FROM posts");
    expect(mount(connection, models)).toBe(true);
    expect(countCategories()).toBe(0);
    expect(mount(connection, models)).toBe(false);
  });

  test("models that SQLite rejects leave the database alone", () => {
    const Broken = defineModel(
      "categories",
      <Table>
        <Column name="id" type="INTEGER" primaryKey />
        <Column name="name" type="TEXT" check="(" />
      </Table>,
    );
    expect(() => mount(connection, { Broken })).toThrow("syntax error");
    expect(countCategories()).toBe(1);
  });
});
