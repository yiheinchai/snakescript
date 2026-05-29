#!/usr/bin/env node
// Assemble: combine chunks/chunk*.py into one snakescript block and inject it into
// index.html (built from index.original.html), replacing the original <script> JS.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ss = require("./src/snakescript.js");

const N = 15;
const parts = [];
const missing = [];
for (let i = 1; i <= N; i++) {
  const f = `chunks/chunk${String(i).padStart(2, "0")}.py`;
  if (!existsSync(f)) { missing.push(f); continue; }
  parts.push(`# ===== chunk ${i} =====\n` + readFileSync(f, "utf8").replace(/\s+$/,"") + "\n");
}
if (missing.length) { console.error("MISSING chunks:", missing.join(", ")); process.exit(2); }

const python = parts.join("\n");

// transpile the whole thing first as a gate
try {
  ss.transpile(python, { filename: "omnimed.py" });
  console.log("[build] full program transpiles cleanly (" + python.split("\n").length + " lines snakescript)");
} catch (e) {
  console.error("[build] FULL TRANSPILE FAILED:", e.message);
  // write the combined python anyway for debugging
  writeFileSync("chunks/_combined.py", python);
  console.error("[build] wrote chunks/_combined.py for inspection");
  process.exit(1);
}
writeFileSync("chunks/_combined.py", python);

const orig = readFileSync("index.original.html", "utf8");
const openIdx = orig.indexOf("<script>");
const closeIdx = orig.lastIndexOf("</script>");
if (openIdx < 0 || closeIdx < 0) { console.error("could not locate <script> block"); process.exit(1); }
const pre = orig.slice(0, openIdx);
const post = orig.slice(closeIdx + "</script>".length);

const injected =
  '<script src="src/snakescript.js"></script>\n' +
  '<script type="text/python">\n' +
  python +
  "\n</script>";

writeFileSync("index.html", pre + injected + post);
console.log("[build] wrote index.html (snakescript edition)");
