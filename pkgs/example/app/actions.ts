"use server";

import { revalidatePath } from "next/cache";
import { getDatabase } from "@/db/database";
import { UserError } from "@/db/transactions";
import { createWrites } from "@/db/writes";
import type { ActionResult, Writes } from "@/lib/backend";
import type { TodoInput } from "@/lib/board";

export async function createList(name: string): Promise<ActionResult> {
  return runWrite((writes) => writes.createList(parseRequiredText(name)));
}

export async function renameList(id: number, name: string): Promise<ActionResult> {
  return runWrite((writes) => writes.renameList(parseInteger(id), parseRequiredText(name)));
}

export async function deleteList(id: number): Promise<ActionResult> {
  return runWrite((writes) => writes.deleteList(parseInteger(id)));
}

export async function createTodo(listId: number | null, input: TodoInput): Promise<ActionResult> {
  return runWrite((writes) =>
    writes.createTodo(listId === null ? null : parseInteger(listId), {
      title: parseRequiredText(input.title),
      notes: "",
      priority: 0,
      due_on: null,
      done: false,
      tags: [],
      ...parseTodoChanges(input),
    }),
  );
}

export async function updateTodo(id: number, changes: Partial<TodoInput>): Promise<ActionResult> {
  return runWrite((writes) => writes.updateTodo(parseInteger(id), parseTodoChanges(changes)));
}

export async function trashTodos(ids: number[]): Promise<ActionResult> {
  return runWrite((writes) => writes.trashTodos(parseIds(ids)));
}

export async function restoreTodos(ids: number[]): Promise<ActionResult> {
  return runWrite((writes) => writes.restoreTodos(parseIds(ids)));
}

export async function purgeTodo(id: number): Promise<ActionResult> {
  return runWrite((writes) => writes.purgeTodo(parseInteger(id)));
}

export async function emptyTrash(): Promise<ActionResult> {
  return runWrite((writes) => writes.emptyTrash());
}

export async function moveTodo(id: number, listId: number, beforeId: number | null): Promise<ActionResult> {
  return runWrite((writes) =>
    writes.moveTodo(parseInteger(id), parseInteger(listId), beforeId === null ? null : parseInteger(beforeId)),
  );
}

export async function attachFiles(id: number, files: File[]): Promise<ActionResult> {
  return runWrite((writes) => writes.attachFiles(parseInteger(id), parseFiles(files)));
}

export async function deleteAttachment(id: number): Promise<ActionResult> {
  return runWrite((writes) => writes.deleteAttachment(parseInteger(id)));
}

async function runWrite(write: (writes: Writes) => Promise<ActionResult>): Promise<ActionResult> {
  try {
    const result = await write(createWrites(getDatabase()));
    revalidatePath("/server");
    return result;
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}

// Arguments of a server function come from the network, so none of the declared types is guaranteed.

function parseTodoChanges(input: Partial<Record<keyof TodoInput, unknown>>): Partial<TodoInput> {
  const { title, notes, priority, due_on: dueOn, done, tags } = input;
  return {
    ...(title !== undefined && { title: parseRequiredText(title) }),
    ...(notes !== undefined && { notes: parseText(notes) }),
    ...(priority !== undefined && { priority: parseInteger(priority, 2) }),
    ...(dueOn !== undefined && { due_on: dueOn === null ? null : parseDate(dueOn) }),
    ...(done !== undefined && { done: done === true }),
    ...(tags !== undefined && { tags: parseTagNames(tags) }),
  };
}

function parseText(value: unknown): string {
  if (typeof value !== "string") throw new UserError("リクエストが正しくありません。");
  return value.trim();
}

function parseRequiredText(value: unknown): string {
  const result = parseText(value);
  if (result === "") throw new UserError("名前を入力してください。");
  return result;
}

function parseInteger(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > max) {
    throw new UserError("リクエストが正しくありません。");
  }
  return value;
}

function parseIds(value: unknown): number[] {
  if (!Array.isArray(value)) throw new UserError("リクエストが正しくありません。");
  return value.map((id) => parseInteger(id));
}

function parseFiles(value: unknown): File[] {
  if (!Array.isArray(value) || !value.every((file) => file instanceof File)) {
    throw new UserError("リクエストが正しくありません。");
  }
  return value;
}

function parseDate(value: unknown): string {
  const result = parseText(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) throw new UserError("期限が正しくありません。");
  return result;
}

function parseTagNames(value: unknown): string[] {
  if (!Array.isArray(value)) throw new UserError("リクエストが正しくありません。");
  return [...new Set(value.map(parseRequiredText))];
}
