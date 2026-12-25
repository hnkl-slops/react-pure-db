/** Compares plain objects, arrays and bytes by content, and everything else by identity. */
export function isEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (left instanceof Uint8Array && right instanceof Uint8Array) return isEqualList(left, right);
  if (Array.isArray(left) && Array.isArray(right)) return isEqualList(left, right);
  if (!isPlainObject(left) || !isPlainObject(right)) return false;

  const names = Object.keys(left);
  return (
    names.length === Object.keys(right).length &&
    names.every((name) => Object.hasOwn(right, name) && isEqual(left[name], right[name]))
  );
}

function isEqualList(left: ArrayLike<unknown>, right: ArrayLike<unknown>): boolean {
  return left.length === right.length && Array.from(left).every((value, index) => isEqual(value, right[index]));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
