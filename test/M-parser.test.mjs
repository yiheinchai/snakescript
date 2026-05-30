// =============================================================================
// test/M-parser.test.mjs  —  [M-parser] unit tests
//
// Validates the recursive-descent + Pratt parser in src/parser/index.mjs:
//   - it round-trips every TEST-PROVEN snakescript construct, and
//   - it builds the M-contract Import / ImportFrom node shapes (the one
//     additive change vs. the monolith, which used to drop them).
//
// This file depends on src/errors.mjs and src/parser/ast.mjs (M-contract).
// When those exist, run with:  node test/M-parser.test.mjs
// A self-contained inline tokenizer feeds the parser, so this test exercises
// the parser's exact token-consumption contract without the lexer module.
//
// Inline eq/ok harness (DRY-copied style from transpiler.test.mjs).
// =============================================================================

import { parse } from "../src/parser/index.mjs";

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; }
  else { fail++; console.error("FAIL:", msg); }
}
function eq(got, expected, msg) {
  const a = JSON.stringify(got), b = JSON.stringify(expected);
  ok(a === b, `${msg}\n   got:      ${a}\n   expected: ${b}`);
}

// ---------------------------------------------------------------------------
// Minimal tokenizer — just enough to drive the parser for these tests.
// Emits the same token shapes the real lexer must: INDENT/DEDENT/NEWLINE/
// STRING/FSTRING/NUMBER/NAME/KEYWORD/OP/EOF.
// ---------------------------------------------------------------------------
const KEYWORDS = new Set([
  "False","None","True","and","as","assert","async","await","break","class",
  "continue","def","del","elif","else","except","finally","for","from","global",
  "if","import","in","is","lambda","nonlocal","not","or","pass","raise","return",
  "try","while","with","yield"
]);
// Multi-char operators, longest first.
const OPS = [
  "**=","//=","<<=",">>=","...","->","**","//","<<",">>","<=",">=","==","!=",
  "+=","-=","*=","/=","%=","&=","|=","^=",
  "+","-","*","/","%","@","&","|","^","~","<",">","(",")","[","]","{","}",
  ":",",",".",";","=",
];

function tokenize(src) {
  const lines = src.replace(/\t/g, "    ").split("\n");
  const toks = [];
  const indents = [0];
  let ln = 0;
  for (let raw of lines) {
    ln++;
    // strip comments (no '#' inside strings in our test snippets)
    const hash = raw.indexOf("#");
    let line = hash >= 0 ? raw.slice(0, hash) : raw;
    if (line.trim() === "") continue; // blank line: no NEWLINE in this mini-lexer
    const indent = line.match(/^ */)[0].length;
    if (indent > indents[indents.length - 1]) {
      indents.push(indent);
      toks.push({ type: "INDENT", value: "INDENT", line: ln, col: 1 });
    }
    while (indent < indents[indents.length - 1]) {
      indents.pop();
      toks.push({ type: "DEDENT", value: "DEDENT", line: ln, col: 1 });
    }
    let i = indent, col = indent + 1;
    const rest = line;
    while (i < rest.length) {
      const c = rest[i];
      if (c === " ") { i++; col++; continue; }
      // strings
      if (c === '"' || c === "'") {
        let j = i + 1, buf = "";
        while (j < rest.length && rest[j] !== c) { buf += rest[j]; j++; }
        toks.push({ type: "STRING", value: buf, line: ln, col });
        col += (j - i + 1); i = j + 1; continue;
      }
      // numbers
      if (/[0-9]/.test(c)) {
        let j = i, buf = "";
        while (j < rest.length && /[0-9.]/.test(rest[j])) { buf += rest[j]; j++; }
        toks.push({ type: "NUMBER", value: buf, line: ln, col });
        col += (j - i); i = j; continue;
      }
      // names / keywords
      if (/[A-Za-z_]/.test(c)) {
        let j = i, buf = "";
        while (j < rest.length && /[A-Za-z0-9_]/.test(rest[j])) { buf += rest[j]; j++; }
        toks.push({ type: KEYWORDS.has(buf) ? "KEYWORD" : "NAME", value: buf, line: ln, col });
        col += (j - i); i = j; continue;
      }
      // operators
      let matched = null;
      for (const op of OPS) { if (rest.startsWith(op, i)) { matched = op; break; } }
      if (!matched) throw new Error(`mini-lexer: bad char '${c}' at line ${ln}`);
      toks.push({ type: "OP", value: matched, line: ln, col });
      col += matched.length; i += matched.length;
    }
    toks.push({ type: "NEWLINE", value: "\n", line: ln, col });
  }
  while (indents.length > 1) { indents.pop(); toks.push({ type: "DEDENT", value: "DEDENT", line: ln, col: 1 }); }
  toks.push({ type: "EOF", value: "", line: ln + 1, col: 1 });
  return toks;
}

const P = (src) => parse(tokenize(src));

// ---------------------------------------------------------------------------
// Acceptance: the four required snippets parse without throwing and produce
// the right top-level node kinds.
// ---------------------------------------------------------------------------

// 1) def with defaults, *rest, **kw
{
  const ast = P("def f(a, b=[1,2], *rest, **kw): return a");
  const fn = ast.body[0];
  ok(fn.type === "FunctionDef" && fn.name === "f", "def: FunctionDef node");
  eq(fn.params.map(p => p.kind), ["param","param","args","kwargs"], "def: param kinds");
  eq(fn.params.map(p => p.name), ["a","b","rest","kw"], "def: param names");
  ok(fn.params[1].default && fn.params[1].default.type === "List", "def: b default is a List");
}

// 2) ternary  x = a if cond else b
{
  const ast = P("x = a if cond else b");
  const asn = ast.body[0];
  ok(asn.type === "Assign", "ternary: Assign node");
  ok(asn.value.type === "Conditional", "ternary: value is Conditional");
  ok(asn.value.body.type === "Name" && asn.value.body.id === "a", "ternary: body=a");
  ok(asn.value.test.type === "Name" && asn.value.test.id === "cond", "ternary: test=cond");
  ok(asn.value.orelse.type === "Name" && asn.value.orelse.id === "b", "ternary: orelse=b");
}

// 3) comprehension, single + nested-two-for
{
  const ast = P("[c for c in xs if c > 0]");
  const comp = ast.body[0].expr;
  ok(comp.type === "Comprehension" && comp.kind === "list", "comp: Comprehension list");
  ok(comp.generators.length === 1, "comp: one generator");
  ok(comp.generators[0].ifs.length === 1, "comp: one if-filter");

  const ast2 = P("[x for row in grid for x in row]");
  const comp2 = ast2.body[0].expr;
  ok(comp2.type === "Comprehension", "comp2: Comprehension");
  ok(comp2.generators.length === 2, "comp2: two generators (nested for)");
}

// 4) imports — the additive change. Real Import / ImportFrom node shapes.
{
  const a = P("import os.path as p");
  const imp = a.body[0];
  eq(imp, { type: "Import", names: [{ module: "os.path", alias: "p" }] }, "import os.path as p shape");

  const b = P("from itertools import chain, count");
  const fimp = b.body[0];
  eq(fimp, {
    type: "ImportFrom", module: "itertools",
    names: [{ name: "chain", alias: null }, { name: "count", alias: null }],
    star: false
  }, "from itertools import chain, count shape");

  // plain import, multiple, with/without alias
  const c = P("import math");
  eq(c.body[0], { type: "Import", names: [{ module: "math", alias: null }] }, "import math shape");

  const d = P("import numpy as np, pandas");
  eq(d.body[0], {
    type: "Import",
    names: [{ module: "numpy", alias: "np" }, { module: "pandas", alias: null }]
  }, "import numpy as np, pandas shape");

  // from ... import *
  const e = P("from os import *");
  eq(e.body[0], { type: "ImportFrom", module: "os", names: [], star: true }, "from os import * shape");

  // from ... import (parenthesized, with alias)
  const f = P("from collections import (OrderedDict, defaultdict as dd)");
  eq(f.body[0], {
    type: "ImportFrom", module: "collections",
    names: [{ name: "OrderedDict", alias: null }, { name: "defaultdict", alias: "dd" }],
    star: false
  }, "from collections import (...) shape");

  // relative import
  const g = P("from . import sibling");
  eq(g.body[0], { type: "ImportFrom", module: ".", names: [{ name: "sibling", alias: null }], star: false },
     "relative from . import sibling shape");
}

// 5) try / except ... as / finally
{
  const ast = P([
    "try:",
    "  g()",
    "except ValueError as e:",
    "  h()",
    "finally:",
    "  k()",
  ].join("\n"));
  const tr = ast.body[0];
  ok(tr.type === "Try", "try: Try node");
  ok(tr.handlers.length === 1, "try: one handler");
  ok(tr.handlers[0].etype.type === "Name" && tr.handlers[0].etype.id === "ValueError", "try: handler etype ValueError");
  ok(tr.handlers[0].ename === "e", "try: handler binds e");
  ok(tr.finalbody.length === 1, "try: finally body present");
}

// ---------------------------------------------------------------------------
// A spread of additional TEST-PROVEN constructs (grammar regression guard).
// ---------------------------------------------------------------------------
ok(P("a = 2 ** 10").body[0].value.op === "**", "power op");
ok(P("q = 7 // 2").body[0].value.op === "//", "floordiv op");
ok(P("y = a and b or c").body[0].value.type === "BoolOp", "boolop");
ok(P("z = not x").body[0].value.type === "UnaryOp", "unary not");
ok(P("w = a < b <= c").body[0].value.type === "Compare", "chained compare");
ok(P("s = xs[1:2:3]").body[0].value.index.type === "Slice", "slice subscript");
ok(P("d = {'a': 1, 'b': 2}").body[0].value.type === "Dict", "dict literal");
ok(P("st = {1, 2, 3}").body[0].value.type === "Set", "set literal");
ok(P("t = (1, 2, 3)").body[0].value.type === "Tuple", "tuple literal");
ok(P("f = lambda x, y=1: x + y").body[0].value.type === "Lambda", "lambda");
ok(P("o = obj.attr.method(1, k=2)").body[0].value.type === "Call", "attr+call chain");
ok(P("a, b = 1, 2").body[0].targets[0].type === "Tuple", "tuple unpack assign");
ok(P("x += 1").body[0].type === "AugAssign", "augassign");
{
  const ast = P([
    "class C(Base):",
    "  def m(self):",
    "    return self.x",
  ].join("\n"));
  ok(ast.body[0].type === "ClassDef" && ast.body[0].bases.length === 1, "classdef with base");
}
{
  const ast = P([
    "async def fetch(u):",
    "  r = await get(u)",
    "  return r",
  ].join("\n"));
  ok(ast.body[0].type === "FunctionDef" && ast.body[0].async === true, "async def");
}
{
  const ast = P([
    "with open('f') as fh:",
    "  read(fh)",
  ].join("\n"));
  ok(ast.body[0].type === "With" && ast.body[0].items[0].asName === "fh", "with-as");
}
{
  const ast = P([
    "for i in range(3):",
    "  print(i)",
    "else:",
    "  done()",
  ].join("\n"));
  ok(ast.body[0].type === "For" && ast.body[0].orelse.length === 1, "for-else");
}

console.log(`\n[M-parser] ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
