#!/usr/bin/env node
// snakescript CLI: transpile .py -> .js, or --run to execute.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ss = await import(join(here, "..", "src", "index.mjs"));

const args = process.argv.slice(2);
const doRun = args.includes("--run");
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("usage: ssc <file.py> [--run]");
  process.exit(1);
}
const src = readFileSync(file, "utf8");
if (doRun) {
  const js = ss.compile(src, { filename: file });
  (0, eval)(js);
} else {
  process.stdout.write(ss.transpile(src, { filename: file }) + "\n");
}
