import type { CSSProperties } from "react";

const HUES = [265, 20, 155, 65, 320, 215, 105, 350];

/** Picks a color that stays the same for a tag name or a list id. */
export function getHueStyle(key: string | number): CSSProperties {
  const sum = typeof key === "number" ? key : [...key].reduce((total, letter) => total * 31 + letter.codePointAt(0)!, 7) % 9973;
  return { "--hue": HUES[sum % HUES.length] } as CSSProperties;
}
