// test/M-bridge-replacement.test.mjs
// Standalone unit tests for the numpy-lite C-extension replacement bridge.
// Run: node test/M-bridge-replacement.test.mjs
import numpy, { factory, SOURCE } from '../src/bridge/replacements/numpy.mjs';
import { REPLACEMENTS, registerReplacements, sourceFor } from '../src/bridge/replacements/index.mjs';

let passed = 0, failed = 0;
function ok(cond, msg) { if (cond) { passed++; } else { failed++; console.error('FAIL:', msg); } }
function eq(got, expected, msg) {
  const a = JSON.stringify(got), b = JSON.stringify(expected);
  ok(a === b, (msg || '') + ` (got ${a} expected ${b})`);
}

// Minimal kernel stub providing iter (the only kernel fn used).
const kernel = { iter: function* (v) { yield* (v == null ? [] : v); }, eq: (a, b) => a === b };
const np = factory(kernel);

// --- descriptor shape ---
eq(numpy.name, 'numpy', 'descriptor name');
eq(numpy.aliases, ['np'], 'descriptor aliases');
eq(numpy.all, ['array', 'arange', 'zeros', 'ones', 'dot', 'sum', 'mean'], 'descriptor all');
ok(typeof numpy.factory === 'function', 'descriptor factory');
ok(typeof numpy.SOURCE === 'string' && numpy.SOURCE.length > 0, 'descriptor SOURCE');

// --- acceptance snippet 1: np.array + np.sum ---
const a1 = np.array([1, 2, 3]);
eq(np.sum(a1), 6, 'sum of array');

// --- acceptance snippet 2: np.arange(5) ---
eq(np.arange(5), [0, 1, 2, 3, 4], 'arange(5)');

// --- acceptance snippet 3: np.dot on plain lists ---
eq(np.dot([1, 2, 3], [4, 5, 6]), 32, 'dot([1,2,3],[4,5,6])');

// --- acceptance snippet 4: np.add of two arrays ---
const r = np.add(np.array([1, 2]), np.array([3, 4]));
eq(r, [4, 6], 'add elementwise');

// --- acceptance snippet 5: zeros + ones ---
eq(np.zeros(3), [0, 0, 0], 'zeros(3)');
eq(np.ones(2), [1, 1], 'ones(2)');

// --- JSON-identity invariant: ndarray serializes as plain Array ---
ok(Array.isArray(a1), 'ndarray is a plain Array');
eq(a1, [1, 2, 3], 'ndarray JSON == plain Array');
ok(a1.__ndarray__ === true, 'ndarray tagged');
ok(Object.keys(a1).join(',') === '0,1,2', 'tag is non-enumerable (keys only indices)');
eq(a1.shape, [3], 'shape attribute');

// --- nested / shape / mean ---
const m = np.array([[1, 2], [3, 4]]);
eq(m.shape, [2, 2], '2x2 shape');
eq(m, [[1, 2], [3, 4]], '2x2 JSON identity');
eq(np.mean([2, 4, 6]), 4, 'mean');
eq(np.dot(np.array([1, 2, 3]), np.array([4, 5, 6])), 32, 'dot on ndarrays');

// --- arange variants ---
eq(np.arange(2, 5), [2, 3, 4], 'arange(2,5)');
eq(np.arange(0, 10, 2), [0, 2, 4, 6, 8], 'arange step');

// --- scalar broadcasting in add ---
eq(np.add(np.array([1, 2, 3]), 10), [11, 12, 13], 'add scalar broadcast');

// --- index.mjs: REPLACEMENTS map ---
ok(REPLACEMENTS.numpy === numpy, 'REPLACEMENTS.numpy is the descriptor');

// --- registerReplacements via cextLoader convention (mock registry) ---
const calls = { register: [], alias: [] };
const mockRegistry = {
  kernel,
  register(name, fac) { calls.register.push({ name, fac }); },
  registerAlias(py, target) { calls.alias.push({ py, target }); },
};
registerReplacements(mockRegistry);
ok(calls.register.map((c) => c.name).includes('numpy'), 'registered numpy');
eq(calls.alias.map((c) => c.py), ['np'], 'registered alias np');
eq(calls.alias[0].target, 'numpy', 'alias np -> numpy');
// the registered factory builds the live namespace lazily over kernel
const builtNs = calls.register[0].fac();
eq(builtNs.sum(builtNs.array([1, 2, 3])), 6, 'lazy factory builds working ns');

// --- sourceFor: by name and by alias, dedup ---
ok(sourceFor(['numpy']) === SOURCE, 'sourceFor(numpy) == SOURCE');
ok(sourceFor(['np']) === SOURCE, 'sourceFor(np) == SOURCE (alias)');
ok(sourceFor(['numpy', 'np']) === SOURCE, 'sourceFor dedups numpy+np');
eq(sourceFor(['unknown']), '', 'sourceFor unknown -> empty');

// --- SOURCE fragment actually runs and self-registers against a global registry ---
(function () {
  const G = globalThis;
  const reg = { _m: {}, _a: {}, register(n, f) { this._m[n] = f; }, registerAlias(a, t) { this._a[a] = t; } };
  const prevReg = G.__ss_registry, prevInstalled = G.__ss_numpy_installed, prevNs = G.__ss_numpy;
  G.__ss_registry = reg;
  G.__ss_numpy_installed = false;
  // eslint-disable-next-line no-eval
  (0, eval)(SOURCE);
  ok(typeof reg._m.numpy === 'function', 'SOURCE registered numpy on registry');
  ok(reg._a.np === 'numpy', 'SOURCE registered alias np');
  const ns = reg._m.numpy();
  eq(ns.sum(ns.array([1, 2, 3])), 6, 'SOURCE ns sum works');
  eq(ns.arange(5), [0, 1, 2, 3, 4], 'SOURCE ns arange works');
  eq(ns.add(ns.array([1, 2]), ns.array([3, 4])), [4, 6], 'SOURCE ns add works');
  ok(Array.isArray(ns.array([1, 2, 3])) && JSON.stringify(ns.array([1, 2, 3])) === '[1,2,3]', 'SOURCE ndarray JSON identity');
  // restore globals
  G.__ss_registry = prevReg;
  G.__ss_numpy_installed = prevInstalled;
  G.__ss_numpy = prevNs;
})();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
