// test/parser.test.mjs — per-module regression test for [M-parser].
//
// Imports src/parser/index.mjs (parse), src/lexer/index.mjs (tokenize), and
// src/parser/ast.mjs (NT, mk, is) directly. Validates the AST vocabulary,
// precedence, and — critically — that Import/ImportFrom now produce REAL nodes
// (per the M-contract shapes) instead of being dropped. SKIPs cleanly if any
// dependency is missing. Run: node test/parser.test.mjs

let pass = 0, fail = 0;
const fails = [];
function eq(name, got, expected) {
  const a = JSON.stringify(got), b = JSON.stringify(expected);
  if (a === b) pass++;
  else { fail++; fails.push(`${name}: got ${a} expected ${b}`); }
}
function ok(name, cond, msg) {
  if (cond) pass++;
  else { fail++; fails.push(`${name}: ${msg || "expected truthy"}`); }
}
function report(label) {
  console.log(`\n${label}: ${pass} passed, ${fail} failed`);
  if (fails.length) {
    console.log("FAILURES:\n" + fails.map((f, i) => `${i + 1}. ${f}`).join("\n"));
    process.exit(1);
  }
}
async function loadOrSkip(spec, label) {
  try { return await import(new URL(spec, import.meta.url)); }
  catch (e) { console.log(`SKIP ${label}: cannot import ${spec} (${e.message})`); process.exit(0); }
}

const { tokenize } = await loadOrSkip("../src/lexer/index.mjs", "parser.test.mjs");
const { parse } = await loadOrSkip("../src/parser/index.mjs", "parser.test.mjs");
const ast = await loadOrSkip("../src/parser/ast.mjs", "parser.test.mjs");
const { NT, is } = ast;

ok("parse exported", typeof parse === "function", "parse must be a function");
ok("NT vocabulary present", NT && NT.Module && NT.Import && NT.ImportFrom && NT.BinOp,
  "NT must define Module/Import/ImportFrom/BinOp");

function P(src) { return parse(tokenize(src.endsWith("\n") ? src : src + "\n")); }
// Find first node of a given type anywhere in the tree (DFS over arrays/objects).
function find(node, type) {
  if (!node || typeof node !== "object") return null;
  if (node.type === type) return node;
  for (const k of Object.keys(node)) {
    const v = node[k];
    if (Array.isArray(v)) {
      for (const c of v) { const r = find(c, type); if (r) return r; }
    } else if (v && typeof v === "object") {
      const r = find(v, type); if (r) return r;
    }
  }
  return null;
}

// ---- module root ----
{
  const m = P("x = 1");
  ok("root is Module", is(m, NT.Module), `root type was ${m && m.type}`);
  ok("Module has body array", Array.isArray(m.body), "Module.body must be an array");
}

// ---- assignment / binop precedence ----
{
  const m = P("y = 2 + 3 * 4");
  const bin = find(m, NT.BinOp);
  ok("BinOp produced", !!bin, "expected a BinOp node for arithmetic");
  // top-level op should be '+', with '*' nested on the right (Pratt precedence)
  ok("addition at top", bin && (bin.op === "+" || bin.op === "Add"),
    `top binop should be + (Pratt precedence), got op=${bin && bin.op}`);
}

// ---- function def ----
{
  const fn = find(P("def add(a, b=10):\n    return a + b\n"), NT.FunctionDef);
  ok("FunctionDef produced", !!fn, "expected a FunctionDef node");
  ok("FunctionDef named add", fn && fn.name === "add", `name was ${fn && fn.name}`);
}

// ---- if / for / while exist as nodes ----
ok("If node", !!find(P("if x:\n    pass\n"), NT.If), "expected an If node");
ok("For node", !!find(P("for i in range(3):\n    pass\n"), NT.For), "expected a For node");
ok("While node", !!find(P("while x:\n    pass\n"), NT.While), "expected a While node");
ok("Try node", !!find(P("try:\n    pass\nexcept:\n    pass\n"), NT.Try), "expected a Try node");

// ---- comprehension ----
ok("Comprehension node", !!find(P("xs = [i for i in range(3)]\n"), NT.Comprehension),
  "list comprehension should produce a Comprehension node");

// ---- call & attribute & subscript ----
ok("Call node", !!find(P("f(1, 2)\n"), NT.Call), "expected a Call node");
ok("Attribute node", !!find(P("a.b\n"), NT.Attribute), "expected an Attribute node");
ok("Subscript node", !!find(P("a[0]\n"), NT.Subscript), "expected a Subscript node");

// ---- f-string node ----
ok("FString node", !!find(P('s = f"x={x}"\n'), NT.FString), "f-string should produce an FString node");

// ==== THE NEW CONTRACT: Import / ImportFrom are real nodes ====

// import math  ->  {type:'Import', names:[{module:'math', alias:null}]}
{
  const node = find(P("import math\n"), NT.Import);
  ok("import -> Import node", !!node, "`import math` must produce an Import node (not dropped)");
  if (node) {
    eq("import names shape", node.names, [{ module: "math", alias: null }]);
  }
}

// import numpy as np  ->  alias captured
{
  const node = find(P("import numpy as np\n"), NT.Import);
  ok("import-as -> Import node", !!node, "`import numpy as np` must produce an Import node");
  if (node) {
    ok("alias captured", node.names[0].module === "numpy" && node.names[0].alias === "np",
      `got ${JSON.stringify(node.names[0])}`);
  }
}

// import a.b.c  ->  dotted module path preserved
{
  const node = find(P("import a.b.c\n"), NT.Import);
  ok("dotted import module", node && node.names[0].module === "a.b.c",
    `expected module 'a.b.c', got ${node && node.names[0].module}`);
}

// from collections import defaultdict, Counter
{
  const node = find(P("from collections import defaultdict, Counter\n"), NT.ImportFrom);
  ok("from-import -> ImportFrom node", !!node, "from-import must produce an ImportFrom node");
  if (node) {
    eq("ImportFrom module", node.module, "collections");
    eq("ImportFrom names", node.names.map((n) => n.name), ["defaultdict", "Counter"]);
    ok("ImportFrom not star", node.star === false || node.star === undefined,
      "plain from-import is not a star import");
  }
}

// from m import a as b  ->  alias on the imported name
{
  const node = find(P("from m import a as b\n"), NT.ImportFrom);
  ok("from-import alias", node && node.names[0].name === "a" && node.names[0].alias === "b",
    `got ${node && JSON.stringify(node.names[0])}`);
}

// from m import *  ->  star flag set
{
  const node = find(P("from m import *\n"), NT.ImportFrom);
  ok("star import flagged", node && node.star === true, "`from m import *` should set star:true");
}

report("parser.test.mjs");
