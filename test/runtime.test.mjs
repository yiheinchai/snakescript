// test/runtime.test.mjs
//
// Unit tests for [M-runtime-kernel] src/runtime/kernel.mjs.
//
// Two halves:
//   A. LIVE  — exercises the exported live functions (truthy/eq/repr/iter/
//              pySlice/pyIndex/mkexc/isexc/ops...). Requires the M-contract
//              src/codegen/runtime-names.mjs to exist (kernel imports it).
//   B. SOURCE — evals KERNEL_SOURCE in a fresh sandbox and asserts it installs
//              the byte-compatible runtime names on G and behaves identically to
//              the live functions. Has NO dependency on runtime-names.mjs, so it
//              runs even before the contract module lands.
//
// Run:  node test/runtime.test.mjs
//
// Inline eq/ok harness (DRY-copied from transpiler.test.mjs style, ~10 lines).

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

let pass = 0;
let fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; }
  else { fail++; console.error('  FAIL: ' + msg); }
}
function eq(got, expected, msg) {
  const g = JSON.stringify(got);
  const e = JSON.stringify(expected);
  ok(g === e, (msg || '') + ' expected ' + e + ' got ' + g);
}
function throws(fn, name, msg) {
  try { fn(); ok(false, (msg || '') + ' expected throw ' + name); }
  catch (e) { ok(e && e.__excName === name, (msg || '') + ' expected ' + name + ' got ' + (e && e.__excName)); }
}

/* ------------------------------------------------------------------ *
 * Part B: KERNEL_SOURCE sandbox (no contract dependency).            *
 * We read kernel.mjs as text and extract the KERNEL_SOURCE template   *
 * literal so this part runs standalone even if runtime-names.mjs is   *
 * absent. If kernel.mjs imports cleanly we instead use the export.    *
 * ------------------------------------------------------------------ */

const RTNAMES_PATH = resolve(ROOT, 'src/codegen/runtime-names.mjs');
const haveContract = existsSync(RTNAMES_PATH);

let KERNEL_SOURCE = null;
let live = null;

if (haveContract) {
  const mod = await import('../src/runtime/kernel.mjs');
  live = mod;
  KERNEL_SOURCE = mod.KERNEL_SOURCE;
} else {
  // Extract KERNEL_SOURCE by re-deriving it: import the module with a temporary
  // in-memory runtime-names shim via a data: URL loader is non-trivial, so we
  // instead read the source text and eval just the template. Simpler + robust:
  // provide a transient stub on disk's absence by parsing the backtick block.
  const txt = readFileSync(resolve(ROOT, 'src/runtime/kernel.mjs'), 'utf8');
  const start = txt.indexOf('export const KERNEL_SOURCE = `');
  ok(start !== -1, 'KERNEL_SOURCE template found in source');
  if (start !== -1) {
    const open = txt.indexOf('`', start);
    const close = txt.indexOf('`;', open + 1);
    let raw = txt.slice(open + 1, close);
    // The template interpolates ${JSON.stringify(exceptionNames)}; substitute it.
    const exceptionNames = ['Exception','ValueError','KeyError','TypeError','RuntimeError','IndexError','AttributeError','ZeroDivisionError','StopIteration','NotImplementedError','AssertionError'];
    raw = raw.replace('${JSON.stringify(exceptionNames)}', JSON.stringify(exceptionNames));
    KERNEL_SOURCE = raw;
  }
  console.warn('[runtime.test] contract runtime-names.mjs missing -> running SOURCE-only checks (live fns skipped).');
}

// Evaluate KERNEL_SOURCE in a sandbox object acting as globalThis (G).
function buildSandbox(src) {
  const G = {};
  G.globalThis = G;
  G.Set = Set; G.Map = Map; G.Symbol = Symbol; G.Array = Array;
  G.Object = Object; G.Error = Error; G.Math = Math; G.String = String;
  G.Infinity = Infinity; G.JSON = JSON;
  // eslint-disable-next-line no-new-func
  const fn = new Function('globalThis', 'window', src + '\nreturn globalThis;');
  return fn(G, G);
}

const S = buildSandbox(KERNEL_SOURCE);

// --- SOURCE: runtime names installed ---
for (const nm of ['__slice','__index','__in','__repr','__matmul','__mkexc','__isexc','__ops']) {
  ok(typeof S[nm] !== 'undefined', 'KERNEL_SOURCE defines ' + nm);
}
ok('__lastexc' in S, 'KERNEL_SOURCE defines __lastexc');
for (const ex of ['Exception','ValueError','KeyError','TypeError','RuntimeError','IndexError','AttributeError','ZeroDivisionError','StopIteration','NotImplementedError','AssertionError']) {
  ok(typeof S[ex] === 'function', 'KERNEL_SOURCE defines exception ctor ' + ex);
}

// --- SOURCE: __repr (acceptance: repr([1,'a'])) ---
eq(S.__repr([1, 'a']), "[1, 'a']", "source __repr([1,'a'])");
eq(S.__repr(null), 'None', 'source __repr(None)');
eq(S.__repr(true), 'True', 'source __repr(True)');
eq(S.__repr({ a: 1 }), "{'a': 1}", 'source __repr dict');

// --- SOURCE: __index / __slice (acceptance: a[-1]; a[1:3]; a[::2]) ---
const arr = [10, 20, 30, 40, 50];
eq(S.__index(arr, -1), 50, 'source __index a[-1]');
eq(S.__index(arr, 0), 10, 'source __index a[0]');
eq(S.__slice(arr, 1, 3, null), [20, 30], 'source __slice a[1:3]');
eq(S.__slice(arr, null, null, 2), [10, 30, 50], 'source __slice a[::2]');
eq(S.__slice(arr, null, null, -1), [50, 40, 30, 20, 10], 'source __slice a[::-1]');
eq(S.__slice('hello', 1, 4, null), 'ell', 'source __slice string');

// --- SOURCE: floordiv sign (acceptance: 7//2==3 and (-7)//2==-4) ---
eq(S.__pyfloordiv(7, 2), 3, 'source 7//2');
eq(S.__pyfloordiv(-7, 2), -4, 'source (-7)//2');
eq(S.__pymod(-7, 2), 1, 'source (-7)%2');

// --- SOURCE: ops table value-equality (acceptance: [1,2]==[1,2] py-mode true) ---
ok(S.__ops.eq([1, 2], [1, 2]) === true, 'source __ops.eq([1,2],[1,2]) true');
ok(S.__ops.eq([1, 2], [1, 3]) === false, 'source __ops.eq([1,2],[1,3]) false');
ok(S.__ops.eq({ a: 1 }, { a: 1 }) === true, 'source __ops.eq dict true');
ok(S.__pyeq([1, 2], [1, 2]) === true, 'source __pyeq list true');
// js-tier proof: raw === is false for distinct arrays (both tiers coexist)
ok(([1, 2] === [1, 2]) === false, 'js-mode === false for distinct arrays');

// --- SOURCE: mkexc + lastexc + isexc (acceptance: raise ValueError('x')) ---
const ve = S.__mkexc('ValueError', 'x');
ok(ve.__excName === 'ValueError', 'source mkexc name');
ok(ve.message === 'x', 'source mkexc message');
ok(S.__lastexc === ve, 'source __lastexc set');
ok(S.__isexc(ve, S.ValueError) === true, 'source isexc ValueError ctor');
ok(S.__isexc(ve, S.Exception) === true, 'source isexc base Exception');
ok(S.__isexc(ve, 'Exception') === true, 'source isexc base by name');
ok(S.__isexc(ve, S.TypeError) === false, 'source isexc unrelated false');
const ke = S.__mkexc('KeyError', 'k');
ok(S.__isexc(ke, 'LookupError') === true, 'source KeyError is LookupError');

// --- SOURCE: __in membership ---
ok(S.__in(2, [1, 2, 3]) === true, 'source __in array hit');
ok(S.__in(9, [1, 2, 3]) === false, 'source __in array miss');
ok(S.__in('e', 'hello') === true, 'source __in substring');
ok(S.__in('a', { a: 1 }) === true, 'source __in dict key');

// --- SOURCE: __ops getitem KeyError ---
throws(() => S.__ops.getitem({ a: 1 }, 'z'), 'KeyError', 'source getitem missing key');
eq(S.__ops.getitem({ a: 5 }, 'a'), 5, 'source getitem hit');
throws(() => S.__index(arr, 99), 'IndexError', 'source index OOB');

// --- SOURCE: __ops.mul sequence repetition ---
eq(S.__ops.mul([1, 2], 3), [1, 2, 1, 2, 1, 2], 'source list*int');
eq(S.__ops.mul('ab', 3), 'ababab', 'source str*int');
eq(S.__ops.add([1], [2]), [1, 2], 'source list+list');

// --- SOURCE: matmul py-tier dot ---
eq(S.__ops.matmul([1, 2, 3], [4, 5, 6]), 32, 'source vector dot');
// js-tier __matmul throws
throws(() => S.__matmul([1], [2]), 'TypeError', 'source __matmul js-tier throws');

// --- SOURCE: JSON identity invariant (no BigInt / no subclassing) ---
eq(S.__slice([1, 2, 3, 4], 0, 2, null), [1, 2], 'slice stays plain Array');
ok(Array.isArray(S.__slice([1, 2, 3], 0, 2, null)), 'slice result is plain Array');
ok(typeof S.__pyfloordiv(10, 3) === 'number', 'floordiv stays Number (no BigInt)');

/* ------------------------------------------------------------------ *
 * Part A: live function checks (only if contract present).           *
 * ------------------------------------------------------------------ */

if (live) {
  const { truthy, eq: keq, repr, iter, pySlice, pyIndex, mkexc, isexc, lastexc, ops, missingRuntimeNames } = live;

  // truthy (py falsiness)
  ok(truthy([]) === false, 'live truthy([])');
  ok(truthy([0]) === true, 'live truthy([0])');
  ok(truthy({}) === false, 'live truthy({})');
  ok(truthy('') === false, "live truthy('')");
  ok(truthy('x') === true, "live truthy('x')");
  ok(truthy(0) === false, 'live truthy(0)');
  ok(truthy(null) === false, 'live truthy(None)');
  ok(truthy(new Set()) === false, 'live truthy(empty set)');

  // eq value-equality
  ok(keq([1, 2], [1, 2]) === true, 'live eq list');
  ok(keq({ a: [1, 2] }, { a: [1, 2] }) === true, 'live eq nested');
  ok(keq(new Set([1, 2]), new Set([2, 1])) === true, 'live eq set');
  ok(keq([1, 2], [1, 2, 3]) === false, 'live eq len mismatch');

  // repr
  eq(repr([1, 'a']), "[1, 'a']", 'live repr');

  // iter / next
  const it = iter([1, 2, 3]);
  eq(it.next().value, 1, 'live iter next 1');
  const dit = iter({ x: 1, y: 2 });
  eq(dit.next().value, 'x', 'live iter dict yields keys');

  // pySlice / pyIndex
  eq(pySlice([1, 2, 3, 4, 5], null, null, 2), [1, 3, 5], 'live pySlice ::2');
  eq(pyIndex([1, 2, 3], -1), 3, 'live pyIndex -1');

  // floordiv via ops
  eq(ops.floordiv(7, 2), 3, 'live ops floordiv 7//2');
  eq(ops.floordiv(-7, 2), -4, 'live ops floordiv -7//2');

  // mkexc / isexc / lastexc
  const e = mkexc('ValueError', 'boom');
  ok(e.__excName === 'ValueError', 'live mkexc name');
  ok(lastexc() === e, 'live lastexc');
  ok(isexc(e, 'Exception') === true, 'live isexc base');

  // self-check: KERNEL_SOURCE defines all required names
  const missing = missingRuntimeNames();
  ok(missing.length === 0, 'no missing runtime names (got: ' + JSON.stringify(missing) + ')');
} else {
  console.warn('[runtime.test] live-function checks skipped (contract module not present yet).');
}

/* ------------------------------------------------------------------ */
console.log(`\nruntime.test.mjs: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
