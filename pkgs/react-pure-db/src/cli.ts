import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { tsImport } from "tsx/esm/api";
import { generateRows } from "./generate.ts";
import type { Models } from "./schema.ts";

const [command, source, output] = process.argv.slice(2);

if (command !== "generate" || !source || !output) {
  console.error("Usage: react-pure-db generate <models.tsx> <rows.gen.d.ts>");
  process.exit(1);
}

const models: Models = await tsImport(pathToFileURL(resolve(source)).href, import.meta.url);
writeFileSync(output, generateRows(models));
console.log(`Wrote the row types of ${source} to ${output}`);
