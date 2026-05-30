/**
 * [M-tests] test/stdlib.test.mjs
 *
 * Validates the stdlib shims (M-stdlib) against the documented contract and the
 * acceptance Python snippets. Standalone-runnable: `node test/stdlib.test.mjs`.
 * Uses inline eq/ok helpers (DRY-copied harness style; not shared-imported).
 *
 * Tests the LIVE factory form of each shim with a minimal kernel stub so it
 * runs even before runtime/kernel.mjs exists. JSON-identity invariant is
 * asserted via JSON.stringify equality where relevant.
 */

import math from '../src/stdlib/math.mjs';
import random from '../src/stdlib/random.mjs';
import json from '../src/stdlib/json.mjs';
import re from '../src/stdlib/re.mjs';
import datetime from '../src/stdlib/datetime.mjs';
import collections from '../src/stdlib/collections.mjs';
import itertools from '../src/stdlib/itertools.mjs';
import functools from '../src/stdlib/functools.mjs';
import typing from '../src/stdlib/typing.mjs';
import { SHIMS, registerAll, sourceFor } from '../src/stdlib/index.mjs';

let pass = 0;
let fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; } else { fail++; console.error('FAIL:', msg); }
}
function eq(got, expected, msg) {
  const g = JSON.stringify(got);
  const e = JSON.stringify(expected);
  ok(g === e, `${msg} :: got ${g} expected ${e}`);
}

// Minimal kernel stub: real value-equality + iter so factories behave like
// they will under the real kernel.
const kernel = {
  eq(a, b) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) { if (a.length !== b.length) return false; return a.every((x, i) => kernel.eq(x, b[i])); }
    return false;
  },
  repr(v) { return typeof v === 'string' ? JSON.stringify(v) : String(v); },
  iter(v) {
    if (v == null) return [];
    if (typeof v === 'string') return Array.from(v);
    if (typeof v[Symbol.iterator] === 'function') return v;
    if (typeof v === 'object') return Object.keys(v);
    return [v];
  },
  truthy(v) { return Boolean(v); },
};

// ---- contract shape ----
for (const key of Object.keys(SHIMS)) {
  const s = SHIMS[key];
  ok(s.name === key, `SHIMS[${key}].name === '${key}'`);
  ok(Array.isArray(s.all), `${key}.all is array`);
  ok(typeof s.factory === 'function', `${key}.factory is function`);
  ok(typeof s.SOURCE === 'string' && s.SOURCE.length > 0, `${key}.SOURCE is non-empty string`);
}

// ---- math ----
{
  const m = math.factory(kernel);
  ok(m.sqrt(16) === 4, 'math.sqrt(16) === 4');
  ok(Math.abs(m.pi - Math.PI) < 1e-12, 'math.pi');
  ok(Math.abs(m.sqrt(16) + m.pi - (4 + Math.PI)) < 1e-12, 'ACCEPT: math.sqrt(16)+math.pi');
  ok(m.floor(3.7) === 3 && m.ceil(3.2) === 4, 'math floor/ceil');
  ok(m.factorial(5) === 120, 'math.factorial(5)');
  ok(m.gcd(12, 18) === 6, 'math.gcd(12,18)');
  ok(m.inf === Infinity && Number.isNaN(m.nan), 'math.inf/nan');
}

// ---- collections ----
{
  const c = collections.factory(kernel);
  const cnt = c.Counter([1, 1, 2]);
  eq(cnt, { 1: 2, 2: 1 }, 'ACCEPT: Counter([1,1,2])');
  ok(JSON.stringify(cnt) === '{"1":2,"2":1}', 'Counter JSON-identical to plain object');
  const dd = c.defaultdict(() => 0);
  dd.a += 5; dd.b += 1;
  eq({ a: dd.a, b: dd.b }, { a: 5, b: 1 }, 'defaultdict auto-vivify');
  const Point = c.namedtuple('Point', ['x', 'y']);
  const p = Point(1, 2);
  ok(p.x === 1 && p.y === 2 && p[0] === 1, 'namedtuple field + index access');
  eq(p, [1, 2], 'namedtuple JSON-identical to plain array');
  const dq = c.deque([1, 2]); dq.appendleft(0); dq.append(3);
  eq(dq, [0, 1, 2, 3], 'deque append/appendleft');
}

// ---- json ----
{
  const j = json.factory(kernel);
  ok(j.dumps({ a: [1, 2] }) === '{"a":[1,2]}', 'ACCEPT: json.dumps({a:[1,2]})');
  eq(j.loads('[1,2]'), [1, 2], 'ACCEPT: json.loads("[1,2]")');
  ok(j.dumps(new Set([1, 2])) === '[1,2]', 'json.dumps(set) -> array');
}

// ---- itertools ----
{
  const it = itertools.factory(kernel);
  eq(Array.from(it.chain([1], [2, 3])), [1, 2, 3], 'ACCEPT: list(chain([1],[2,3]))');
  eq(Array.from(it.islice(it.count(0), 0, 3)), [0, 1, 2], 'islice(count(),3)');
  eq(Array.from(it.combinations([1, 2, 3], 2)), [[1, 2], [1, 3], [2, 3]], 'combinations');
  eq(Array.from(it.permutations([1, 2], 2)), [[1, 2], [2, 1]], 'permutations');
  eq(Array.from(it.product([1, 2], ['a'])), [[1, 'a'], [2, 'a']], 'product');
  const groups = Array.from(it.groupby([1, 1, 2, 2, 1])).map(([k, g]) => [k, g.length]);
  eq(groups, [[1, 2], [2, 2], [1, 1]], 'groupby consecutive');
  eq(Array.from(it.accumulate([1, 2, 3, 4])), [1, 3, 6, 10], 'accumulate');
}

// ---- functools ----
{
  const f = functools.factory(kernel);
  ok(f.reduce((a, b) => a + b, [1, 2, 3], 0) === 6, 'ACCEPT: reduce(+,[1,2,3],0)');
  ok(f.reduce((a, b) => a + b, [1, 2, 3]) === 6, 'reduce no-initial');
  const add = f.partial((a, b, c) => a + b + c, 1, 2);
  ok(add(3) === 6, 'partial');
  let calls = 0;
  const memo = f.lru_cache()((n) => { calls++; return n * 2; });
  ok(memo(5) === 10 && memo(5) === 10 && calls === 1, 'lru_cache memoizes');
}

// ---- random (deterministic via seed) ----
{
  const r = random.factory(kernel);
  r.seed(42); const a = [r.random(), r.random()];
  r.seed(42); const b = [r.random(), r.random()];
  eq(a, b, 'random.seed reproducible');
  r.seed(1); const ri = r.randint(1, 6);
  ok(ri >= 1 && ri <= 6, 'randint in range');
  const arr = [1, 2, 3, 4, 5]; r.seed(7); r.shuffle(arr);
  eq([...arr].sort((x, y) => x - y), [1, 2, 3, 4, 5], 'shuffle preserves elements');
  ok(typeof r.choice([10, 20, 30]) === 'number', 'choice returns element');
}

// ---- re ----
{
  const R = re.factory(kernel);
  const m = R.search('(\\d+)', 'abc123def');
  ok(m && m.group(0) === '123' && m.group(1) === '123', 're.search group');
  eq(R.findall('\\d+', 'a1b22c333'), ['1', '22', '333'], 're.findall');
  ok(R.sub('\\d', '#', 'a1b2') === 'a#b#', 're.sub');
  ok(R.match('hello', 'hello world') && !R.match('world', 'hello world'), 're.match anchored');
  eq(R.split(',', 'a,b,c'), ['a', 'b', 'c'], 're.split');
}

// ---- datetime ----
{
  const dt = datetime.factory(kernel);
  const d = new dt.date(2020, 1, 15);
  ok(d.year === 2020 && d.month === 1 && d.day === 15, 'date fields');
  ok(d.isoformat() === '2020-01-15', 'date.isoformat');
  const td = new dt.timedelta(5);
  const d2 = d.__add__(td);
  ok(d2.isoformat() === '2020-01-20', 'date + timedelta');
  ok(td.total_seconds() === 5 * 86400, 'timedelta.total_seconds');
}

// ---- typing (no-op) ----
{
  const t = typing.factory(kernel);
  ok(t.cast('int', 42) === 42, 'typing.cast identity');
  ok(t.TYPE_CHECKING === false, 'typing.TYPE_CHECKING false');
  ok(typeof t.List === 'function' || typeof t.List === 'object', 'typing.List present');
  ok(t.TypeVar('T') === 'T', 'typing.TypeVar');
}

// ---- index: registerAll + sourceFor ----
{
  const registered = {};
  const fakeRegistry = { register(name, factory) { registered[name] = factory; } };
  registerAll(fakeRegistry);
  ok(Object.keys(registered).length === Object.keys(SHIMS).length, 'registerAll registers all shims');
  ok(typeof registered.math === 'function', 'registered math is a lazy factory');
  const ns = registered.math();
  ok(ns.sqrt(9) === 3, 'resolved math namespace works');

  const src = sourceFor(['math', 'json']);
  ok(src.includes('__ss_math') && src.includes('__ss_json'), 'sourceFor includes requested fragments');
  ok(!src.includes('__ss_itertools'), 'sourceFor excludes unimported fragments (tree-shaken)');
  ok(sourceFor([]) === '', 'sourceFor([]) empty');
  ok(sourceFor(['unknownmod']) === '', 'sourceFor unknown -> empty');
}

console.log(`\nstdlib.test: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
