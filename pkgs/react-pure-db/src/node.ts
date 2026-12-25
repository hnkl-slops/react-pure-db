import { randomUUID } from "node:crypto";
import { createWriteStream, openAsBlob } from "node:fs";
import { access, mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { assertStorageKey, isStorageKey } from "./storage.ts";
import type { FileStorage } from "./storage.ts";

/** Keeps files in a directory on disk. */
export class DiskStorage implements FileStorage {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = directory;
  }

  async put(key: string, content: Blob): Promise<void> {
    const destination = this.#resolvePath(key);
    const exists = await access(destination).then(() => true, () => false);
    if (exists) return;

    await mkdir(this.#directory, { recursive: true });
    // A crash in the middle of a write must not leave a truncated file under a valid key.
    const temporary = join(this.#directory, `${randomUUID()}.tmp`);
    try {
      await pipeline(Readable.from(content.stream()), createWriteStream(temporary));
      await rename(temporary, destination);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  async get(key: string): Promise<Blob> {
    return openAsBlob(this.#resolvePath(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.#resolvePath(key), { force: true });
  }

  async list(): Promise<string[]> {
    await mkdir(this.#directory, { recursive: true });
    return (await readdir(this.#directory)).filter(isStorageKey).toSorted();
  }

  #resolvePath(key: string): string {
    assertStorageKey(key);
    return join(this.#directory, key);
  }
}
