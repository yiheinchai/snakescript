/*
 * test/lexer.test.mjs — standalone unit tests for [M-lexer].
 *
 * Validates the behavior-preserving port of the tokenizer + string/f-string
 * scanners. Inline eq/ok helpers (DRY-copied harness style from
 * transpiler.test.mjs) keep this file independent of any shared test util.
 *
 * Dependency note: src/lexer/index.mjs imports { SnakeSyntaxError, KEYWORDS }
 * from ../errors.mjs (the M-contract module). If that file does not exist yet,
 * this test transparently shims it so the lexer can be exercised in isolation.
 * Run: node test/lexer.test.mjs
 */

import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const errorsPath = resolve(__dirname, "../src/errors.mjs");

// --- ensure the M-contract dependency exists so the lexer module can load ---
let createdShim = false;
if (!existsSync(errorsPath)) {
  createdShim = true;
  writeFileSync(
    errorsPath,
    `// TEMP shim created by test/lexer.test.mjs for isolated runs.\n` +
    `// Replace with the real M-contract errors.mjs.\n` +
    `export class SnakeSyntaxError extends Error {\n` +
    `  constructor(msg, line, col) {\n` +
    `    super(\`\${msg} (line \${line}, col \${col})\`);\n` +
    `    this.name = "SnakeSyntaxError"; this.line = line; this.col = col;\n` +
    `  }\n}\n` +
    `export const KEYWORDS = new Set([\n` +
    `  "and","or","not","in","is","if","elif","else","for","while",\n` +
    `  "def","return","pass","break","continue","None","True","False",\n` +
    `  "lambda","class","try","except","finally","raise","import","from",\n` +
    `  "as","global","nonlocal","del","yield","async","await","with","assert",\n` +
    `]);\n`
  );
}

const { tokenize } = await import("../src/lexer/index.mjs");
const { decodeStr, scanFStringParts } = await import("../src/lexer/strings.mjs");

// --- tiny harness ---
let passed = 0, failed = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) { passed++; }
  else { failed++; failures.push(msg); console.error("FAIL:", msg); }
}
function eq(got, expected, msg) {
  const g = JSON.stringify(got), e = JSON.stringify(expected);
  ok(g === e, `${msg}\n    expected: ${e}\n    got:      ${g}`);
}
/** strip line/col for structural comparison of token type/value */
function tv(src) { return tokenize(src).map((t) => ({ type: t.type, value: t.value })); }

// ---------------------------------------------------------------------------
// 1) "a = 1 + 2 * 3" — NAME/OP/NUMBER maximal-munch
// ---------------------------------------------------------------------------
eq(tv("a = 1 + 2 * 3"), [
  { type: "NAME", value: "a" },
  { type: "OP", value: "=" },
  { type: "NUMBER", value: "1" },
  { type: "OP", value: "+" },
  { type: "NUMBER", value: "2" },
  { type: "OP", value: "*" },
  { type: "NUMBER", value: "3" },
  { type: "NEWLINE", value: "\n" },
  { type: "EOF", value: null },
], "a = 1 + 2 * 3 token stream");

// ---------------------------------------------------------------------------
// 2) f"hi {name!r:>{width}}" — FSTRING token with structured parts
// ---------------------------------------------------------------------------
{
  const toks = tokenize('s = f"hi {name!r:>{width}}"');
  const fstr = toks.find((t) => t.type === "FSTRING");
  ok(!!fstr, "FSTRING token produced");
  // NOTE: behavior-preserving port. The monolith scanner does NOT track brace
  // nesting *inside* the format-spec — once inSpec is true, every char (incl
  // the nested '{'/'}') is appended to spec until the FIRST top-level '}' ends
  // the field. So '>{width}' yields spec '>{width' and the trailing '}' lands
  // as a separate text part. This asserts that exact (quirky) monolith behavior.
  eq(fstr.parts, [
    { type: "text", value: "hi " },
    { type: "expr", source: "name", conv: "r", spec: ">{width" },
    { type: "text", value: "}" },
  ], "f-string structured parts (conv=r, spec capture matches monolith)");
}

// f-string with no interpolation is still an FSTRING with a single text part
eq(scanFStringParts("plain text", false), [
  { type: "text", value: "plain text" },
], "scanFStringParts plain text");

// f-string with brace-nested dict subexpression does not terminate early
eq(scanFStringParts("{d['a']:>5}", false), [
  { type: "expr", source: "d['a']", conv: null, spec: ">5" },
], "scanFStringParts nested subscript + spec");

// literal {{ }} escapes
eq(scanFStringParts("{{x}}", false), [
  { type: "text", value: "{x}" },
], "scanFStringParts literal braces");

// ---------------------------------------------------------------------------
// 3) x = 'a\n\t\x41' — decodeStr escapes (STRING value already decoded)
// ---------------------------------------------------------------------------
{
  const toks = tokenize("x = 'a\\n\\t\\x41'");
  const str = toks.find((t) => t.type === "STRING");
  ok(!!str, "STRING token produced");
  eq(str.value, "a\n\tA", "decodeStr: \\n \\t \\x41 -> newline tab 'A'");
}
eq(decodeStr("\\u0041\\u{1F600}", false), "A\u{1F600}", "decodeStr unicode escapes");
eq(decodeStr("a\\\\b", true), "a\\b", "decodeStr raw collapses doubled backslash");

// ---------------------------------------------------------------------------
// 4) if x:\n    y = 1 — INDENT / DEDENT / NEWLINE emission
// ---------------------------------------------------------------------------
eq(tv("if x:\n    y = 1"), [
  { type: "KEYWORD", value: "if" },
  { type: "NAME", value: "x" },
  { type: "OP", value: ":" },
  { type: "NEWLINE", value: "\n" },
  { type: "INDENT", value: 4 },
  { type: "NAME", value: "y" },
  { type: "OP", value: "=" },
  { type: "NUMBER", value: "1" },
  { type: "NEWLINE", value: "\n" },
  { type: "DEDENT", value: null },
  { type: "EOF", value: null },
], "if/INDENT/DEDENT/NEWLINE stream");

// ---------------------------------------------------------------------------
// 5) n = 0xFF + 1_000 + 3.14e2 — number forms
// ---------------------------------------------------------------------------
eq(tv("n = 0xFF + 1_000 + 3.14e2"), [
  { type: "NAME", value: "n" },
  { type: "OP", value: "=" },
  { type: "NUMBER", value: "0xFF" },
  { type: "OP", value: "+" },
  { type: "NUMBER", value: "1000" },     // underscores stripped
  { type: "OP", value: "+" },
  { type: "NUMBER", value: "3.14e2" },
  { type: "NEWLINE", value: "\n" },
  { type: "EOF", value: null },
], "hex / underscore-grouped / float-exponent numbers");

// extra: imaginary suffix dropped, binary/octal forms
eq(tokenize("0b1010").find((t) => t.type === "NUMBER").value, "0b1010", "binary literal");
eq(tokenize("3j").find((t) => t.type === "NUMBER").value, "3", "imaginary suffix stripped");

// ---------------------------------------------------------------------------
// extra: maximal-munch operators + bracket-depth newline suppression
// ---------------------------------------------------------------------------
eq(tv("a **= 2").map((t) => t.value).filter((v) => v === "**="), ["**="], "OPS3 **= munch");
eq(tv("x = (1 +\n  2)"), [
  { type: "NAME", value: "x" },
  { type: "OP", value: "=" },
  { type: "OP", value: "(" },
  { type: "NUMBER", value: "1" },
  { type: "OP", value: "+" },
  { type: "NUMBER", value: "2" },
  { type: "OP", value: ")" },
  { type: "NEWLINE", value: "\n" },
  { type: "EOF", value: null },
], "newline suppressed inside parentheses");

// ---------------------------------------------------------------------------
console.log(`\nlexer.test: ${passed} passed, ${failed} failed${createdShim ? " (used temp errors.mjs shim)" : ""}`);
try {
  writeFileSync("/tmp/ss_lexer_result.json",
    JSON.stringify({ passed, failed, failures }, null, 2));
} catch {}
if (failed) process.exit(1);
