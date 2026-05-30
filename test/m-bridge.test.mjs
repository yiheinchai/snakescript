// test/m-bridge.test.mjs
// [M-bridge] Unit tests for the import/library-bridge registry + loaders.
// Run: node test/m-bridge.test.mjs
//
// Self-contained harness (DRY-copied ~10-line style from transpiler.test.mjs).

import { makeRegistry, makeNoopNamespace, REGISTRY_SOURCE } from '../src/bridge/registry.mjs';
import {
  shimLoader, globalLoader, cextLoader, urlLoader, noopFallback,
  LOADER_PRECEDENCE, LOADERS_SOURCE, CEXT_REGISTER_PREFIX,
} from '../src/bridge/loaders.mjs';

let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; }
  else { failed++; console.error('FAIL:', msg); }
}
function eq(got, expected, msg) {
  ok(JSON.stringify(got) === JSON.stringify(expected), `${msg} (got ${JSON.stringify(got)}, want ${JSON.stringify(expected)})`);
}

// --- no-op namespace mimics strip semantics --------------------------------
const ns = makeNoopNamespace();
ok(ns.anything !== null, 'noop attr access returns something (chainable)');
ok(typeof ns.foo === 'function' || typeof ns.foo === 'object', 'noop attr is usable');
ok(ns.bar() === undefined, 'calling a noop attr returns undefined');
ok(ns.a.b.c.d() === undefined, 'deep chain + call is harmless');
eq(ns.__all__, [], 'noop __all__ is empty (from m import * -> nothing)');
ok(ns() === undefined, 'calling the namespace itself is a no-op');

// --- registry: unknown module -> no-op (== today strip) --------------------
const r = makeRegistry();
const unk = r.resolve('unknown_pkg');
ok(unk.whatever() === undefined, 'unknown_pkg resolves to no-op (harmless)');
// from mystery import a, b -> destructure binds a,b to no-op callables
const mystery = r.__import('mystery');
const { a, b } = mystery;
ok(a() === undefined && b() === undefined, 'from mystery import a,b -> no-op callables');

// --- registry: registered factory ------------------------------------------
r.register('foo', () => ({ bar: () => 42 }));
ok(r.__import('foo').bar() === 42, 'registerModule(foo) then foo.bar() === 42');

// --- memoization: factory invoked at most once -----------------------------
let calls = 0;
r.register('memoed', () => { calls++; return { n: calls }; });
const m1 = r.resolve('memoed');
const m2 = r.resolve('memoed');
ok(calls === 1, 'factory invoked exactly once (memoized)');
ok(m1 === m2, 'resolve returns the same cached namespace');

// --- registerAlias -> JS global stand-in -----------------------------------
globalThis.__np_test = { eye: (n) => n };
r.registerAlias('numpy', '__np_test');
ok(r.__import('numpy').eye(3) === 3, 'import numpy as np -> globalLoader to globalThis.__np_test');
// alias whose target is absent falls back to no-op
r.registerAlias('ghost', '__definitely_absent_global__');
ok(r.__import('ghost').x() === undefined, 'alias with absent target -> no-op fallback');

// --- loaders: standalone behavior ------------------------------------------
const tableCtx = { table: { math: () => ({ pi: 3.14 }) }, aliases: {}, G: globalThis };
eq(shimLoader('math', tableCtx).pi, 3.14, 'shimLoader surfaces a registered shim');
ok(shimLoader('nope', tableCtx) === undefined, 'shimLoader defers on miss');

globalThis.__lib_test = { v: 7 };
const aliasCtx = { table: {}, aliases: { mylib: '__lib_test' }, G: globalThis };
eq(globalLoader('mylib', aliasCtx).v, 7, 'globalLoader maps alias to JS global');
ok(globalLoader('absent', aliasCtx) === undefined, 'globalLoader defers on miss');

const cextCtx = { table: { [CEXT_REGISTER_PREFIX + 'numpy']: () => ({ array: () => 'nd' }) } };
eq(cextLoader('numpy', cextCtx).array(), 'nd', 'cextLoader resolves __cext__: replacement');
ok(cextLoader('numpy', { table: {} }) === undefined, 'cextLoader defers without replacement');

ok(urlLoader('x', { table: {} }) === undefined, 'urlLoader defers by default (no async injection)');
ok(noopFallback('x', { noop: makeNoopNamespace }).y() === undefined, 'noopFallback returns a no-op via ctx');

// --- precedence order is fixed ---------------------------------------------
eq(LOADER_PRECEDENCE.map((f) => f.name),
  ['shimLoader', 'globalLoader', 'cextLoader', 'urlLoader', 'noopFallback'],
  'fixed loader precedence');

// --- SOURCE fragments execute and produce a working runtime ----------------
{
  const G = {};
  // Emulate the assembled PRELUDE scope: a `G` alias + the two fragments.
  // RT.import_ is '__import' per contract.
  const run = new Function('G', REGISTRY_SOURCE + '\n' + LOADERS_SOURCE);
  run(G);
  ok(typeof G.__import === 'function', 'REGISTRY_SOURCE defines G.__import');
  ok(typeof G.registerModule === 'function', 'REGISTRY_SOURCE defines G.registerModule');
  ok(typeof G.registerAlias === 'function', 'REGISTRY_SOURCE defines G.registerAlias');
  ok(Array.isArray(G.__ssLoaders) && G.__ssLoaders.length === 5, 'LOADERS_SOURCE installs 5 loaders');
  // strip-equivalent unknown
  ok(G.__import('whatever').foo() === undefined, 'SOURCE: unknown -> no-op');
  // registered
  G.registerModule('greet', () => ({ hi: () => 'hi' }));
  ok(G.__import('greet').hi() === 'hi', 'SOURCE: registerModule then resolve works');
  // memoized at runtime
  let c = 0; G.registerModule('once', () => { c++; return {}; });
  G.__import('once'); G.__import('once');
  ok(c === 1, 'SOURCE: runtime resolve is memoized');
  // alias via runtime
  G.__alias_target = { ping: () => 'pong' };
  G.registerAlias('aliased', '__alias_target');
  ok(G.__import('aliased').ping() === 'pong', 'SOURCE: registerAlias resolves global');
}

console.log(`\n[m-bridge] ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
