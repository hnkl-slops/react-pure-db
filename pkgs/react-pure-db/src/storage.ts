/** What a `FILE` column holds. The bytes live in a `FileStorage` under `key`. */
export interface StoredFile {
  key: string;
  name: string;
  type: string;
  size: number;
}

/** Where file contents live. Keys are content hashes, so writing a key twice is harmless. */
export interface FileStorage {
  put(key: string, content: Blob): Promise<void>;
  get(key: string): Promise<Blob>;
  delete(key: string): Promise<void>;
  list(): Promise<string[]>;
}

const KEY_PATTERN = /^sha256-[0-9a-f]{64}$/;

export function isStorageKey(name: string): boolean {
  return KEY_PATTERN.test(name);
}

/** Keeps keys from reaching files outside of a storage directory. */
export function assertStorageKey(key: string): void {
  if (!isStorageKey(key)) throw new Error(`Invalid storage key: ${key}`);
}

/** Derives a file's identity from its content, so that retrying an upload always yields the same key. */
export async function describeFile(blob: Blob): Promise<StoredFile> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return {
    key: `sha256-${hex}`,
    name: blob instanceof File ? blob.name : "blob",
    type: blob.type || "application/octet-stream",
    size: blob.size,
  };
}
