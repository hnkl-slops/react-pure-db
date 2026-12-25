import { expect, test } from "vitest";
import { formatDate } from "../lib/dates";
import { parseQuickInput, removeTags } from "../lib/quick-add";

// 2026-12-26 is a Saturday.
const TODAY = "2026-12-26";

test("dates, priority and tags are taken out of the title", () => {
  expect(parseQuickInput("牛乳 を買う 明日 !! #買い物 ＃冷蔵", TODAY)).toEqual({
    title: "牛乳 を買う",
    tags: ["買い物", "冷蔵"],
    priority: 2,
    due_on: "2026-12-27",
  });
});

test("words inside a title are left alone", () => {
  expect(parseQuickInput("明日の会議で#1を話す!", TODAY)).toEqual({
    title: "明日の会議で#1を話す!",
    tags: [],
    priority: null,
    due_on: null,
  });
});

test.each([
  ["今日", "2026-12-26"],
  ["月曜", "2026-12-28"],
  ["土曜日", "2027-01-02"],
  ["12/31", "2026-12-31"],
  ["1/8", "2027-01-08"],
])("%s means %s", (word, date) => {
  expect(parseQuickInput(`x ${word}`, TODAY).due_on).toBe(date);
});

test("only the tags are cut out of the text", () => {
  expect(removeTags("#家 牛乳 #買い物 明日 C#")).toBe(" 牛乳 明日 C#");
});

test("impossible dates stay in the title", () => {
  expect(parseQuickInput("x 2/31", TODAY)).toMatchObject({ title: "x 2/31", due_on: null });
});

test("dates are shown the way people say them", () => {
  expect(["2026-12-25", "2026-12-27", "2027-01-08", "2025-03-01"].map((date) => formatDate(date, TODAY))).toEqual([
    "昨日",
    "明日",
    "1月8日(金)",
    "2025年3月1日(土)",
  ]);
});
