/*
 * test/M-runtime-builtins.test.mjs — standalone unit tests for builtins + install.
 *
 * The builtins fragment only needs `G` (and console/TypeError, which are globals)
 * to run; it does not depend on the kernel for these acceptance snippets. So we
 * eval wrapCtorSource + BUILTINS_SOURCE into a sandbox `G` and assert the brief's
 * acceptance snippets. install.mjs is imported in a try/catch so the file still
 * runs before runtime/kernel.mjs exists.
 *
 * Run: node test/M-runtime-builtins.test.mjs
 */

import { BUILTINS_SOURCE, wrapCtorSource } from "../src/runtime/builtins.mjs";

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) pass++;
  else { fail++; console.error("FAIL:", msg); }
}
function eq(got, expected, msg) {
  const a = JSON.stringify(got), b = JSON.stringify(expected);
  ok(a === b, (msg || "") + " expected " + b + " got " + a);
}

// Build a sandbox G and install wrapCtor + builtins into it. The fragments
// reference an outer `G`, so wrap them in a Function that receives G.
function makeRuntime() {
  const G = {};
  // Mirror real globals the fragments rely on.
  G.Set = Set; G.Map = Map; G.Date = Date; G.WeakMap = WeakMap;
  G.WeakSet = WeakSet; G.RegExp = RegExp; G.Promise = Promise;
  G.__repr = function (x) { return typeof x === "string" ? JSON.stringify(x) : String(x); };
  const runner = new Function("G", wrapCtorSource + "\n" + BUILTINS_SOURCE + "\nreturn G;");
  return runner(G);
}

const G = makeRuntime();

// Acceptance: print(len(range(3)))  -> len is 3
eq(G.range(3), [0, 1, 2], "range(3)");
eq(G.len(G.range(3)), 3, "len(range(3))");

// Acceptance: sorted([3,1,2], key=lambda x:-x, reverse=True)
eq(G.sorted([3, 1, 2], { key: (x) => -x, reverse: true }), [1, 2, 3], "sorted key+reverse");
eq(G.sorted([3, 1, 2]), [1, 2, 3], "sorted basic");
eq(G.sorted([3, 1, 2], { reverse: true }), [3, 2, 1], "sorted reverse");

// Acceptance: str(int('7')+float('1.5'))
eq(G.int("7"), 7, "int('7')");
eq(G.float("1.5"), 1.5, "float('1.5')");
eq(G.str(G.int("7") + G.float("1.5")), "8.5", "str(int('7')+float('1.5'))");

// Acceptance: x = Set([1,2,2]); x.size  (wrapCtor callable without new)
const s = G.Set([1, 2, 2]);
ok(s instanceof Set, "wrapCtor Set returns a Set");
eq(s.size, 2, "Set([1,2,2]).size");
ok(G.Date() instanceof Date, "wrapCtor Date callable without new");

// Acceptance: sum([1,2,3]); max([1,2]); any([0,1])
eq(G.sum([1, 2, 3]), 6, "sum");
eq(G.sum([1, 2, 3], 10), 16, "sum start");
eq(G.max([1, 2]), 2, "max iterable");
eq(G.min([1, 2]), 1, "min iterable");
eq(G.max(1, 2, 3), 3, "max varargs");
eq(G.any([0, 1]), true, "any");
eq(G.any([0, 0]), false, "any false");
eq(G.all([1, 2]), true, "all");
eq(G.all([1, 0]), false, "all false");

// Tier-0 shape invariants
ok(Array.isArray(G.list(new Set([1, 2]))), "list(set) -> Array");
ok(G.set([1, 2, 2]) instanceof Set, "set(...) -> Set");
eq(G.set([1, 2, 2]).size, 2, "set dedups");
const d = G.dict({ a: 1, b: 2 });
ok(d && typeof d === "object" && !Array.isArray(d), "dict -> plain object");
eq(d, { a: 1, b: 2 }, "dict copy");
eq(G.tuple([1, 2, 3]), [1, 2, 3], "tuple -> Array");

// enumerate / zip (monolith behavior)
eq(G.enumerate(["a", "b"]), [[0, "a"], [1, "b"]], "enumerate");
eq(G.enumerate(["a", "b"], 1), [[1, "a"], [2, "b"]], "enumerate start");
eq(G.zip([1, 2], ["a", "b"]), [[1, "a"], [2, "b"]], "zip");
eq(G.zip([1, 2, 3], ["a", "b"]), [[1, "a"], [2, "b"]], "zip ragged");

// numeric / misc
eq(G.abs(-5), 5, "abs");
eq(G.round(2.5), 3, "round 2.5 (monolith Math.round)");
eq(G.round(3.14159, 2), 3.14, "round nd");
eq(G.bool([]), true, "bool [] (monolith JS truthiness: array is truthy)");
eq(G.bool(0), false, "bool 0");
eq(G.reversed([1, 2, 3]), [3, 2, 1], "reversed");
eq(G.len("hello"), 5, "len string");
eq(G.len({ a: 1, b: 2 }), 2, "len dict");
eq(G.type_of(5), "number", "type_of");

// isinstance with array classinfo + str/int builtins as type tags
ok(G.isinstance("hi", G.str), "isinstance str");
ok(G.isinstance(5, G.int), "isinstance int");
ok(G.isinstance(5, [G.str, G.int]), "isinstance tuple");
ok(!G.isinstance(5, G.str), "isinstance negative");

// Optional integration with kernel + install, if present
try {
  const install = await import("../src/runtime/install.mjs");
  ok(typeof install.BASE_PRELUDE === "string" && install.BASE_PRELUDE.length > 0, "BASE_PRELUDE string");
  ok(install.assemblePrelude([]) === install.BASE_PRELUDE, "assemblePrelude([]) === BASE_PRELUDE");
  ok(install.BASE_PRELUDE.includes("__ssInstalled"), "BASE_PRELUDE has guard");
  const withShim = install.assemblePrelude(["G.__shimMarker = 42;"]);
  ok(withShim.includes("__shimMarker"), "assemblePrelude splices fragment");
  ok(withShim.length > install.BASE_PRELUDE.length, "assembled longer than base");
  ok(withShim.trim().endsWith("})();"), "assembled still closes the IIFE");
  console.log("  (install.mjs integration checks ran)");
} catch (e) {
  console.log("  (skipped install.mjs integration: " + e.message + ")");
}

console.log("\nM-runtime-builtins: " + pass + " passed, " + fail + " failed");
if (fail > 0) process.exit(1);
