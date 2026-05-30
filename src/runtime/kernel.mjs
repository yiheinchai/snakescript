// src/runtime/kernel.mjs
//
// [M-runtime-kernel] The ONE shared runtime-primitives module.
//
// This module is dual-purpose:
//   1. It exports live JS functions (truthy/eq/repr/iter/pySlice/pyIndex/mkexc/isexc...)
//      so the kernel can be unit-tested in-process under Node.
//   2. It exports KERNEL_SOURCE: a self-contained JS *source string* that the bundler
//      inlines verbatim into the assembled PRELUDE. When evaluated inside the PRELUDE
//      IIFE it installs the byte-compatible runtime names on G = globalThis
//      (__slice/__index/__in/__repr/__matmul/__mkexc/__isexc/__lastexc + exception
//      ctors + the __ops dispatch table).
//
// DRY invariant: there is exactly one definition of each primitive. The live exports
// and KERNEL_SOURCE are kept semantically identical and are validated against each
// other by the accompanying test (test/runtime.test.mjs) which evals KERNEL_SOURCE in
// a sandbox and compares results to the live functions.
//
// JSON invariant: nothing here ever boxes ints into BigInt or subclasses Array/Object.
// list -> plain Array, dict -> plain Object, set -> real Set, int/float -> Number.
// Every value reachable in default ('js') output JSON.stringify-es identically to the
// pre-refactor monolith.
//
// Two tiers live behind the same names:
//   * Tier-0 ('js'):  passthrough helpers matching the monolith (=== equality,
//                     JS truthiness, JS prototype methods). __slice/__index/__in/
//                     __matmul/__repr are the Tier-0 contract names.
//   * Tier-1 ('py'):  value-semantics helpers (eq/truthy/pyFloordiv/pyMod...) that
//                     ops.mjs routes operators through when a file opts into 'py' mode.
//
// Imports only the M-contract runtime-name registry, to self-check that KERNEL_SOURCE
// defines every required name.

import { RT, REQUIRED_RUNTIME_NAMES } from '../codegen/runtime-names.mjs';

/* ------------------------------------------------------------------ *
 * Exception hierarchy (names + Python type chain)                     *
 * ------------------------------------------------------------------ */

/**
 * Ordered list of exception class names installed by the kernel.
 * Order matters only for deterministic emission; the chain is encoded separately.
 */
export const exceptionNames = [
  'Exception',
  'ValueError',
  'KeyError',
  'TypeError',
  'RuntimeError',
  'IndexError',
  'AttributeError',
  'ZeroDivisionError',
  'StopIteration',
  'NotImplementedError',
  'AssertionError',
];

/**
 * Python base-class chain for isinstance-style checks. Each entry maps a
 * concrete exception name to its ordered list of base names (self-inclusive,
 * ending at 'Exception'). LookupError/ArithmeticError intermediates are folded
 * in so isexc(KeyError, Exception) etc. behave like CPython's MRO subset the
 * monolith modelled.
 */
const EXC_BASES = {
  Exception: ['Exception'],
  ValueError: ['ValueError', 'Exception'],
  KeyError: ['KeyError', 'LookupError', 'Exception'],
  IndexError: ['IndexError', 'LookupError', 'Exception'],
  TypeError: ['TypeError', 'Exception'],
  RuntimeError: ['RuntimeError', 'Exception'],
  NotImplementedError: ['NotImplementedError', 'RuntimeError', 'Exception'],
  AttributeError: ['AttributeError', 'Exception'],
  ZeroDivisionError: ['ZeroDivisionError', 'ArithmeticError', 'Exception'],
  StopIteration: ['StopIteration', 'Exception'],
  AssertionError: ['AssertionError', 'Exception'],
};

/* ------------------------------------------------------------------ *
 * Live (Node-testable) kernel functions                              *
 * ------------------------------------------------------------------ */

/** Internal: is v a plain data Array (list/tuple representation)? */
function _isArr(v) {
  return Array.isArray(v);
}

/** Internal: is v a plain dict-like Object (not null/array/set/map/date/regexp)? */
function _isPlainObj(v) {
  if (v === null || typeof v !== 'object') return false;
  if (Array.isArray(v)) return false;
  if (v instanceof Set || v instanceof Map) return false;
  if (v instanceof Date || v instanceof RegExp) return false;
  return true;
}

/**
 * Python truthiness ('py' tier). Empty list/dict/tuple/str and 0/0.0/None/false
 * are falsy; everything else truthy. Sets are falsy when empty.
 * NOTE: Tier-0 ('js') codegen never calls this — it keeps native JS && / || so
 * short-circuit string/array results are preserved byte-for-byte.
 */
export function truthy(v) {
  if (v === null || v === undefined) return false;
  if (v === false) return false;
  if (v === true) return true;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v) ? v !== 0 : v !== 0;
  if (typeof v === 'string') return v.length !== 0;
  if (Array.isArray(v)) return v.length !== 0;
  if (v instanceof Set || v instanceof Map) return v.size !== 0;
  if (typeof v === 'object') {
    // dunder __bool__ / __len__ support
    if (typeof v.__bool__ === 'function') return !!v.__bool__();
    if (typeof v.__len__ === 'function') return v.__len__() !== 0;
    return Object.keys(v).length !== 0;
  }
  return !!v;
}

/**
 * Python value-equality ('py' tier) for primitives + list/tuple/dict/set.
 * Deep, structural. Falls back to === for unknown object identities.
 * Tier-0 codegen compiles `==` to `===`; this is only invoked when a file opts
 * into 'py' semantics.
 */
export function eq(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (a === undefined || b === undefined) return a === b;
  // number/NaN
  if (typeof a === 'number' && typeof b === 'number') {
    return a === b; // NaN !== NaN matches Python (nan != nan)
  }
  // dunder __eq__
  if (a && typeof a === 'object' && typeof a.__eq__ === 'function') {
    const r = a.__eq__(b);
    if (r !== undefined && r !== null && r !== 'NotImplemented') return !!r;
  }
  if (b && typeof b === 'object' && typeof b.__eq__ === 'function') {
    const r = b.__eq__(a);
    if (r !== undefined && r !== null && r !== 'NotImplemented') return !!r;
  }
  // arrays (list/tuple)
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!eq(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(a) || Array.isArray(b)) return false;
  // sets
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const x of a) if (!b.has(x)) return false;
    return true;
  }
  if (a instanceof Set || b instanceof Set) return false;
  // maps
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) {
      if (!b.has(k) || !eq(b.get(k), v)) return false;
    }
    return true;
  }
  if (a instanceof Map || b instanceof Map) return false;
  // plain dicts
  if (_isPlainObj(a) && _isPlainObj(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (const k of ka) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!eq(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

/**
 * Python repr(). Strings are quoted (single-quote preferred, like CPython),
 * lists/tuples/dicts/sets recurse, None/True/False rendered Python-style.
 * Also exported into the PRELUDE as __repr (satisfies RT.repr).
 */
export function repr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  const t = typeof v;
  if (t === 'number') {
    if (Number.isNaN(v)) return 'nan';
    if (v === Infinity) return 'inf';
    if (v === -Infinity) return '-inf';
    return String(v);
  }
  if (t === 'string') return _reprStr(v);
  if (t === 'function') return `<function ${v.name || 'anonymous'}>`;
  if (Array.isArray(v)) {
    // tuples are tagged with __istuple for py-tier; default to list brackets
    if (v.__istuple) {
      if (v.length === 1) return '(' + repr(v[0]) + ',)';
      return '(' + v.map(repr).join(', ') + ')';
    }
    return '[' + v.map(repr).join(', ') + ']';
  }
  if (v instanceof Set) {
    if (v.size === 0) return 'set()';
    return '{' + Array.from(v).map(repr).join(', ') + '}';
  }
  if (v instanceof Map) {
    const parts = [];
    for (const [k, val] of v) parts.push(repr(k) + ': ' + repr(val));
    return '{' + parts.join(', ') + '}';
  }
  if (v instanceof Date) return JSON.stringify(v);
  if (typeof v === 'object') {
    if (typeof v.__repr__ === 'function') return String(v.__repr__());
    if (typeof v.__str__ === 'function') return String(v.__str__());
    const parts = [];
    for (const k of Object.keys(v)) parts.push(_reprStr(k) + ': ' + repr(v[k]));
    return '{' + parts.join(', ') + '}';
  }
  return String(v);
}

/** Internal: Python-style string repr with single quotes and escapes. */
function _reprStr(s) {
  let out = "'";
  for (const ch of s) {
    if (ch === '\\') out += '\\\\';
    else if (ch === "'") out += "\\'";
    else if (ch === '\n') out += '\\n';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\r') out += '\\r';
    else out += ch;
  }
  return out + "'";
}

/**
 * Python iter() protocol ('py' tier). Returns an object with a next() method
 * (kernel-style) wrapping arrays/strings/sets/maps/objects-with-__iter__/
 * generators. Pair with kernel `next(it)`.
 */
export function iter(v) {
  if (v === null || v === undefined) {
    throw mkexc('TypeError', "argument is not iterable");
  }
  // already an iterator-protocol object
  if (typeof v.next === 'function' && typeof v[Symbol.iterator] !== 'function') {
    return v;
  }
  if (typeof v.__iter__ === 'function') {
    return iter(v.__iter__());
  }
  if (typeof v.__next__ === 'function') {
    return { next: () => v.__next__() };
  }
  if (typeof v[Symbol.iterator] === 'function') {
    return v[Symbol.iterator]();
  }
  if (_isPlainObj(v)) {
    // iterating a dict yields its keys (Python semantics)
    return Object.keys(v)[Symbol.iterator]();
  }
  throw mkexc('TypeError', "object is not iterable");
}

/**
 * Advance an iterator obtained from iter(). Returns {value, done}. If a default
 * sentinel is desired, callers handle done. Mirrors JS iterator result shape so
 * generators (function*) compose for free.
 */
export function next(it) {
  return it.next();
}

/**
 * Python sequence slicing with start/stop/step (negatives + None). Works on
 * arrays and strings. Returns the same kind it was given (string -> string).
 * Exposed in PRELUDE as __slice (RT.slice).
 */
export function pySlice(seq, start, stop, step) {
  const isStr = typeof seq === 'string';
  const n = seq.length;
  let st = step === undefined || step === null ? 1 : (step | 0);
  if (st === 0) throw mkexc('ValueError', 'slice step cannot be zero');

  let lo, hi;
  if (st > 0) {
    lo = start === undefined || start === null ? 0 : _clampIdx(start, n, 0, n);
    hi = stop === undefined || stop === null ? n : _clampIdx(stop, n, 0, n);
  } else {
    lo = start === undefined || start === null ? n - 1 : _clampIdx(start, n, -1, n - 1);
    hi = stop === undefined || stop === null ? -1 : _clampIdx(stop, n, -1, n - 1);
  }

  const out = [];
  if (st > 0) {
    for (let i = lo; i < hi; i += st) out.push(seq[i]);
  } else {
    for (let i = lo; i > hi; i += st) out.push(seq[i]);
  }
  return isStr ? out.join('') : out;
}

/** Internal: clamp a (possibly negative) slice bound into [min,max]. */
function _clampIdx(i, n, min, max) {
  let x = i | 0;
  if (x < 0) x += n;
  if (x < min) x = min;
  if (x > max) x = max;
  return x;
}

/**
 * Python negative-index element access for arrays/strings. Raises IndexError on
 * out-of-range (py tier). Exposed in PRELUDE as __index (RT.index).
 */
export function pyIndex(seq, i) {
  let idx = i | 0;
  const n = seq.length;
  if (idx < 0) idx += n;
  if (idx < 0 || idx >= n) {
    throw mkexc('IndexError', (typeof seq === 'string' ? 'string' : 'list') + ' index out of range');
  }
  return seq[idx];
}

/**
 * Python `in` containment ('js'+'py' tier shared). Arrays -> value membership
 * (value-equality in py spirit but === for js compat on primitives), strings ->
 * substring, Set/Map -> has, plain object -> key membership.
 */
export function in_(needle, hay) {
  if (typeof hay === 'string') return hay.indexOf(needle) !== -1;
  if (Array.isArray(hay)) {
    for (const x of hay) if (eq(x, needle)) return true;
    return false;
  }
  if (hay instanceof Set || hay instanceof Map) return hay.has(needle);
  if (hay && typeof hay === 'object') {
    return Object.prototype.hasOwnProperty.call(hay, needle);
  }
  throw mkexc('TypeError', 'argument is not iterable');
}

/**
 * Python floor division with Python sign semantics: 7//2==3, (-7)//2==-4.
 * Math.floor of true quotient (not truncation toward zero).
 */
export function pyFloordiv(a, b) {
  if (b === 0) throw mkexc('ZeroDivisionError', 'integer division or modulo by zero');
  return Math.floor(a / b);
}

/**
 * Python modulo with Python sign semantics: result takes the sign of the divisor.
 * (-7) % 2 == 1 ;  7 % -2 == -1.
 */
export function pyMod(a, b) {
  if (b === 0) throw mkexc('ZeroDivisionError', 'integer division or modulo by zero');
  return ((a % b) + b) % b;
}

/** Python power. Kept as Number (no BigInt) to preserve JSON identity. */
export function pyPow(a, b) {
  return Math.pow(a, b);
}

/**
 * Matrix-multiply (@). Tier-0 monolith threw for non-array operands; here we
 * support 1-D dot and 2-D matmul over plain arrays, else raise TypeError. The
 * PRELUDE __matmul keeps the throwing js-tier shape (see KERNEL_SOURCE) so
 * Tier-0 output is unchanged; this live impl is the py-tier one.
 */
export function matmul(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) {
    throw mkexc('TypeError', "unsupported operand type(s) for @");
  }
  const a2d = Array.isArray(a[0]);
  const b2d = Array.isArray(b[0]);
  if (!a2d && !b2d) {
    // vector dot
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }
  const A = a2d ? a : [a];
  const B = b2d ? b : b.map((x) => [x]);
  const rows = A.length;
  const inner = B.length;
  const cols = B[0].length;
  const out = [];
  for (let i = 0; i < rows; i++) {
    const row = [];
    for (let j = 0; j < cols; j++) {
      let s = 0;
      for (let k = 0; k < inner; k++) s += A[i][k] * B[k][j];
      row.push(s);
    }
    out.push(row);
  }
  // collapse if originally 1-D inputs
  if (!a2d) return out[0];
  return out;
}

/* ------------------------------------------------------------------ *
 * Exceptions (live)                                                   *
 * ------------------------------------------------------------------ */

// Live registry of exception ctors for Node tests, mirroring the PRELUDE ones.
const _liveExcCtors = {};
let _liveLastExc = null;

function _makeExcCtor(name) {
  function Ctor(...args) {
    const e = new Error(args.length ? String(args[0]) : name);
    e.name = name;
    e.__excName = name;
    e.__pytype = name;
    e.args = args;
    e.__bases = EXC_BASES[name] || ['Exception'];
    return e;
  }
  Ctor.__excName = name;
  Ctor.__pytype = name;
  return Ctor;
}
for (const nm of exceptionNames) _liveExcCtors[nm] = _makeExcCtor(nm);

/**
 * Construct a Python exception value by name. Records it as the "last exception"
 * (PRELUDE __lastexc / RT.lastexc) and returns it (caller `throw`s).
 */
export function mkexc(name, ...args) {
  const Ctor = _liveExcCtors[name] || _liveExcCtors.Exception;
  const e = Ctor(...args);
  _liveLastExc = e;
  return e;
}

/**
 * isinstance-style check: does exception value `e` match constructor/name `ctor`?
 * Accepts either a ctor function (with .__excName) or a string name. Walks the
 * Python base chain so isexc(KeyError(...), Exception) is true.
 */
export function isexc(e, ctor) {
  if (!e) return false;
  const targetName = typeof ctor === 'string' ? ctor : (ctor && ctor.__excName);
  if (!targetName) return false;
  const bases = e.__bases || EXC_BASES[e.__excName] || ['Exception'];
  if (e.__excName === targetName) return true;
  return bases.indexOf(targetName) !== -1;
}

/** The most recently constructed exception (for bare `raise`). */
export function lastexc() {
  return _liveLastExc;
}

/* ------------------------------------------------------------------ *
 * Ops dispatch table (live) — routed by codegen ops.mjs in 'py' mode  *
 * ------------------------------------------------------------------ */

/**
 * Live ops table mirroring the PRELUDE __ops. Each entry implements one
 * operator with Python value-semantics. ops.mjs keys into this table by
 * operator name when generating 'py'-mode code.
 */
export const ops = {
  eq: (a, b) => eq(a, b),
  ne: (a, b) => !eq(a, b),
  add: (a, b) => {
    if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
    if (typeof a === 'string' && typeof b === 'string') return a + b;
    return a + b;
  },
  sub: (a, b) => a - b,
  mul: (a, b) => {
    // sequence repetition: list*int / str*int
    if (Array.isArray(a) && typeof b === 'number') return _seqRepeat(a, b);
    if (typeof a === 'number' && Array.isArray(b)) return _seqRepeat(b, a);
    if (typeof a === 'string' && typeof b === 'number') return b > 0 ? a.repeat(b) : '';
    if (typeof a === 'number' && typeof b === 'string') return a > 0 ? b.repeat(a) : '';
    return a * b;
  },
  div: (a, b) => {
    if (b === 0) throw mkexc('ZeroDivisionError', 'division by zero');
    return a / b;
  },
  floordiv: pyFloordiv,
  mod: pyMod,
  pow: pyPow,
  matmul: matmul,
  getitem: (seq, i) => {
    if (typeof i === 'object' && i && i.__isslice) {
      return pySlice(seq, i.start, i.stop, i.step);
    }
    if (Array.isArray(seq) || typeof seq === 'string') return pyIndex(seq, i);
    if (seq instanceof Map) {
      if (!seq.has(i)) throw mkexc('KeyError', repr(i));
      return seq.get(i);
    }
    if (seq && typeof seq === 'object') {
      if (!Object.prototype.hasOwnProperty.call(seq, i)) throw mkexc('KeyError', repr(i));
      return seq[i];
    }
    throw mkexc('TypeError', 'object is not subscriptable');
  },
  setitem: (seq, i, val) => {
    if (Array.isArray(seq)) {
      let idx = i | 0;
      if (idx < 0) idx += seq.length;
      seq[idx] = val;
      return val;
    }
    if (seq instanceof Map) {
      seq.set(i, val);
      return val;
    }
    if (seq && typeof seq === 'object') {
      seq[i] = val;
      return val;
    }
    throw mkexc('TypeError', 'object does not support item assignment');
  },
  in_: (needle, hay) => in_(needle, hay),
  lt: (a, b) => _cmp(a, b) < 0,
  le: (a, b) => _cmp(a, b) <= 0,
  gt: (a, b) => _cmp(a, b) > 0,
  ge: (a, b) => _cmp(a, b) >= 0,
};

/** Internal: repeat a sequence (array) n times. */
function _seqRepeat(arr, n) {
  const out = [];
  for (let i = 0; i < n; i++) for (const x of arr) out.push(x);
  return out;
}

/** Internal: Python ordering comparison for numbers/strings/sequences. */
function _cmp(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0;
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if (Array.isArray(a) && Array.isArray(b)) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const c = _cmp(a[i], b[i]);
      if (c !== 0) return c;
    }
    return a.length - b.length;
  }
  // fallback to JS relational
  return a < b ? -1 : a > b ? 1 : 0;
}

/* ------------------------------------------------------------------ *
 * KERNEL_SOURCE — the inlined PRELUDE fragment                        *
 * ------------------------------------------------------------------ */
//
// This string is evaluated INSIDE the PRELUDE IIFE where `G` (=== globalThis)
// is in scope. It must define every name in REQUIRED_RUNTIME_NAMES. Tier-0
// names (__slice/__index/__in/__repr/__matmul/__mkexc/__isexc/__lastexc) keep
// the monolith's byte-compatible behavior; the __ops table and the py-tier
// helpers (__pyeq/__pytruthy/__pyfloordiv/__pymod/__pyiter/__pynext) are
// emitted alongside for opt-in 'py' mode.
//
// Authored explicitly (not derived from .toString()) because it installs onto G
// and uses the shared `G` binding rather than module scope — keeping it a single
// readable source of truth for what ends up in the browser bundle.

export const KERNEL_SOURCE = `
/* ===== snakescript runtime kernel (inlined) ===== */
var G = (typeof globalThis !== 'undefined') ? globalThis : (typeof window !== 'undefined' ? window : this);

/* ---- exception hierarchy ---- */
var __EXC_BASES = {
  Exception: ['Exception'],
  ValueError: ['ValueError','Exception'],
  KeyError: ['KeyError','LookupError','Exception'],
  IndexError: ['IndexError','LookupError','Exception'],
  TypeError: ['TypeError','Exception'],
  RuntimeError: ['RuntimeError','Exception'],
  NotImplementedError: ['NotImplementedError','RuntimeError','Exception'],
  AttributeError: ['AttributeError','Exception'],
  ZeroDivisionError: ['ZeroDivisionError','ArithmeticError','Exception'],
  StopIteration: ['StopIteration','Exception'],
  AssertionError: ['AssertionError','Exception']
};
var __EXC_NAMES = ${JSON.stringify(exceptionNames)};
function __defExc(name){
  function Ctor(){
    var args = Array.prototype.slice.call(arguments);
    var e = new Error(args.length ? String(args[0]) : name);
    e.name = name; e.__excName = name; e.__pytype = name;
    e.args = args; e.__bases = __EXC_BASES[name] || ['Exception'];
    return e;
  }
  Ctor.__excName = name; Ctor.__pytype = name;
  return Ctor;
}
for (var __i=0; __i<__EXC_NAMES.length; __i++){ G[__EXC_NAMES[__i]] = __defExc(__EXC_NAMES[__i]); }

G.__lastexc = null;
G.__mkexc = function(name){
  var Ctor = G[name] || G.Exception;
  var e = Ctor.apply(null, Array.prototype.slice.call(arguments,1));
  G.__lastexc = e;
  return e;
};
G.__isexc = function(e, ctor){
  if (!e) return false;
  var target = (typeof ctor === 'string') ? ctor : (ctor && ctor.__excName);
  if (!target) return false;
  if (e.__excName === target) return true;
  var bases = e.__bases || __EXC_BASES[e.__excName] || ['Exception'];
  return bases.indexOf(target) !== -1;
};

/* ---- repr ---- */
function __reprStr(s){
  var out = "'";
  for (var i=0;i<s.length;i++){
    var ch = s[i];
    if (ch==='\\\\') out+='\\\\\\\\';
    else if (ch==="'") out+="\\\\'";
    else if (ch==='\\n') out+='\\\\n';
    else if (ch==='\\t') out+='\\\\t';
    else if (ch==='\\r') out+='\\\\r';
    else out+=ch;
  }
  return out + "'";
}
G.__repr = function repr(v){
  if (v===null || v===undefined) return 'None';
  if (v===true) return 'True';
  if (v===false) return 'False';
  var t = typeof v;
  if (t==='number'){
    if (v!==v) return 'nan';
    if (v===Infinity) return 'inf';
    if (v===-Infinity) return '-inf';
    return String(v);
  }
  if (t==='string') return __reprStr(v);
  if (t==='function') return '<function ' + (v.name||'anonymous') + '>';
  if (Array.isArray(v)){
    if (v.__istuple){
      if (v.length===1) return '(' + G.__repr(v[0]) + ',)';
      return '(' + v.map(G.__repr).join(', ') + ')';
    }
    return '[' + v.map(G.__repr).join(', ') + ']';
  }
  if (typeof Set!=='undefined' && v instanceof Set){
    if (v.size===0) return 'set()';
    return '{' + Array.from(v).map(G.__repr).join(', ') + '}';
  }
  if (typeof Map!=='undefined' && v instanceof Map){
    var mp=[]; v.forEach(function(val,k){ mp.push(G.__repr(k)+': '+G.__repr(val)); });
    return '{' + mp.join(', ') + '}';
  }
  if (t==='object'){
    if (typeof v.__repr__==='function') return String(v.__repr__());
    if (typeof v.__str__==='function') return String(v.__str__());
    var parts=[]; var ks=Object.keys(v);
    for (var j=0;j<ks.length;j++) parts.push(__reprStr(ks[j])+': '+G.__repr(v[ks[j]]));
    return '{' + parts.join(', ') + '}';
  }
  return String(v);
};

/* ---- value-equality (py tier) ---- */
function __pyeq(a,b){
  if (a===b) return true;
  if (a===null||b===null) return a===b;
  if (a===undefined||b===undefined) return a===b;
  if (typeof a==='number'&&typeof b==='number') return a===b;
  if (a&&typeof a==='object'&&typeof a.__eq__==='function'){ var r=a.__eq__(b); if(r!==undefined&&r!==null&&r!=='NotImplemented') return !!r; }
  if (b&&typeof b==='object'&&typeof b.__eq__==='function'){ var r2=b.__eq__(a); if(r2!==undefined&&r2!==null&&r2!=='NotImplemented') return !!r2; }
  if (Array.isArray(a)&&Array.isArray(b)){
    if (a.length!==b.length) return false;
    for (var i=0;i<a.length;i++) if(!__pyeq(a[i],b[i])) return false;
    return true;
  }
  if (Array.isArray(a)||Array.isArray(b)) return false;
  if (typeof Set!=='undefined'&&a instanceof Set&&b instanceof Set){
    if (a.size!==b.size) return false;
    var ok=true; a.forEach(function(x){ if(!b.has(x)) ok=false; }); return ok;
  }
  if (typeof Set!=='undefined'&&(a instanceof Set||b instanceof Set)) return false;
  if (typeof Map!=='undefined'&&a instanceof Map&&b instanceof Map){
    if (a.size!==b.size) return false;
    var ok2=true; a.forEach(function(v,k){ if(!b.has(k)||!__pyeq(b.get(k),v)) ok2=false; }); return ok2;
  }
  if (typeof Map!=='undefined'&&(a instanceof Map||b instanceof Map)) return false;
  if (a&&b&&typeof a==='object'&&typeof b==='object'){
    var ka=Object.keys(a), kb=Object.keys(b);
    if (ka.length!==kb.length) return false;
    for (var j=0;j<ka.length;j++){ var k=ka[j]; if(!Object.prototype.hasOwnProperty.call(b,k)) return false; if(!__pyeq(a[k],b[k])) return false; }
    return true;
  }
  return false;
}
G.__pyeq = __pyeq;

/* ---- truthiness (py tier) ---- */
G.__pytruthy = function(v){
  if (v===null||v===undefined||v===false) return false;
  if (v===true) return true;
  if (typeof v==='number') return v!==0 && v===v;
  if (typeof v==='string') return v.length!==0;
  if (Array.isArray(v)) return v.length!==0;
  if (typeof Set!=='undefined'&&(v instanceof Set||v instanceof Map)) return v.size!==0;
  if (typeof v==='object'){
    if (typeof v.__bool__==='function') return !!v.__bool__();
    if (typeof v.__len__==='function') return v.__len__()!==0;
    return Object.keys(v).length!==0;
  }
  return !!v;
};

/* ---- slicing / indexing ---- */
function __clampIdx(i,n,min,max){ var x=i|0; if(x<0) x+=n; if(x<min)x=min; if(x>max)x=max; return x; }
G.__slice = function(seq,start,stop,step){
  var isStr = (typeof seq==='string');
  var n = seq.length;
  var st = (step===undefined||step===null)?1:(step|0);
  if (st===0) throw G.__mkexc('ValueError','slice step cannot be zero');
  var lo, hi;
  if (st>0){
    lo = (start===undefined||start===null)?0:__clampIdx(start,n,0,n);
    hi = (stop===undefined||stop===null)?n:__clampIdx(stop,n,0,n);
  } else {
    lo = (start===undefined||start===null)?(n-1):__clampIdx(start,n,-1,n-1);
    hi = (stop===undefined||stop===null)?(-1):__clampIdx(stop,n,-1,n-1);
  }
  var out=[];
  if (st>0){ for (var i=lo;i<hi;i+=st) out.push(seq[i]); }
  else { for (var k=lo;k>hi;k+=st) out.push(seq[k]); }
  return isStr ? out.join('') : out;
};
G.__index = function(seq,i){
  var idx=i|0; var n=seq.length;
  if (idx<0) idx+=n;
  if (idx<0||idx>=n) throw G.__mkexc('IndexError',(typeof seq==='string'?'string':'list')+' index out of range');
  return seq[idx];
};

/* ---- membership ---- */
G.__in = function(needle,hay){
  if (typeof hay==='string') return hay.indexOf(needle)!==-1;
  if (Array.isArray(hay)){ for (var i=0;i<hay.length;i++) if(__pyeq(hay[i],needle)) return true; return false; }
  if (typeof Set!=='undefined'&&(hay instanceof Set||hay instanceof Map)) return hay.has(needle);
  if (hay&&typeof hay==='object') return Object.prototype.hasOwnProperty.call(hay,needle);
  throw G.__mkexc('TypeError','argument is not iterable');
};

/* ---- matmul (js-tier: throws; py-tier dot/matmul under __ops.matmul) ---- */
G.__matmul = function(a,b){ throw G.__mkexc('TypeError','unsupported operand type(s) for @'); };

/* ---- arithmetic (py sign semantics) ---- */
function __pyfloordiv(a,b){ if(b===0) throw G.__mkexc('ZeroDivisionError','integer division or modulo by zero'); return Math.floor(a/b); }
function __pymod(a,b){ if(b===0) throw G.__mkexc('ZeroDivisionError','integer division or modulo by zero'); return ((a%b)+b)%b; }
G.__pyfloordiv = __pyfloordiv;
G.__pymod = __pymod;

/* ---- iter protocol (py tier) ---- */
G.__pyiter = function(v){
  if (v===null||v===undefined) throw G.__mkexc('TypeError','argument is not iterable');
  if (typeof v.next==='function' && typeof v[Symbol.iterator]!=='function') return v;
  if (typeof v.__iter__==='function') return G.__pyiter(v.__iter__());
  if (typeof v.__next__==='function') return { next: function(){ return v.__next__(); } };
  if (typeof v[Symbol.iterator]==='function') return v[Symbol.iterator]();
  if (v&&typeof v==='object') return Object.keys(v)[Symbol.iterator]();
  throw G.__mkexc('TypeError','object is not iterable');
};
G.__pynext = function(it){ return it.next(); };

/* ---- comparison + matmul helpers for __ops ---- */
function __pycmp(a,b){
  if (typeof a==='number'&&typeof b==='number') return a<b?-1:(a>b?1:0);
  if (typeof a==='string'&&typeof b==='string') return a<b?-1:(a>b?1:0);
  if (Array.isArray(a)&&Array.isArray(b)){
    var n=Math.min(a.length,b.length);
    for (var i=0;i<n;i++){ var c=__pycmp(a[i],b[i]); if(c!==0) return c; }
    return a.length-b.length;
  }
  return a<b?-1:(a>b?1:0);
}
function __seqRepeat(arr,n){ var out=[]; for(var i=0;i<n;i++){ for(var j=0;j<arr.length;j++) out.push(arr[j]); } return out; }
function __pymatmul(a,b){
  if (!Array.isArray(a)||!Array.isArray(b)) throw G.__mkexc('TypeError','unsupported operand type(s) for @');
  var a2d=Array.isArray(a[0]), b2d=Array.isArray(b[0]);
  if (!a2d&&!b2d){ var s=0; for(var i=0;i<a.length;i++) s+=a[i]*b[i]; return s; }
  var A=a2d?a:[a]; var B=b2d?b:b.map(function(x){return [x];});
  var rows=A.length, inner=B.length, cols=B[0].length, out=[];
  for (var r=0;r<rows;r++){ var row=[]; for(var cc=0;cc<cols;cc++){ var sum=0; for(var k=0;k<inner;k++) sum+=A[r][k]*B[k][cc]; row.push(sum); } out.push(row); }
  return a2d?out:out[0];
}

/* ---- ops dispatch table (py tier) ---- */
G.__ops = {
  eq: function(a,b){ return __pyeq(a,b); },
  ne: function(a,b){ return !__pyeq(a,b); },
  add: function(a,b){ if(Array.isArray(a)&&Array.isArray(b)) return a.concat(b); return a+b; },
  sub: function(a,b){ return a-b; },
  mul: function(a,b){
    if (Array.isArray(a)&&typeof b==='number') return __seqRepeat(a,b);
    if (typeof a==='number'&&Array.isArray(b)) return __seqRepeat(b,a);
    if (typeof a==='string'&&typeof b==='number') return b>0?a.repeat(b):'';
    if (typeof a==='number'&&typeof b==='string') return a>0?b.repeat(a):'';
    return a*b;
  },
  div: function(a,b){ if(b===0) throw G.__mkexc('ZeroDivisionError','division by zero'); return a/b; },
  floordiv: __pyfloordiv,
  mod: __pymod,
  pow: function(a,b){ return Math.pow(a,b); },
  matmul: __pymatmul,
  getitem: function(seq,i){
    if (i&&typeof i==='object'&&i.__isslice) return G.__slice(seq,i.start,i.stop,i.step);
    if (Array.isArray(seq)||typeof seq==='string') return G.__index(seq,i);
    if (typeof Map!=='undefined'&&seq instanceof Map){ if(!seq.has(i)) throw G.__mkexc('KeyError',G.__repr(i)); return seq.get(i); }
    if (seq&&typeof seq==='object'){ if(!Object.prototype.hasOwnProperty.call(seq,i)) throw G.__mkexc('KeyError',G.__repr(i)); return seq[i]; }
    throw G.__mkexc('TypeError','object is not subscriptable');
  },
  setitem: function(seq,i,val){
    if (Array.isArray(seq)){ var idx=i|0; if(idx<0) idx+=seq.length; seq[idx]=val; return val; }
    if (typeof Map!=='undefined'&&seq instanceof Map){ seq.set(i,val); return val; }
    if (seq&&typeof seq==='object'){ seq[i]=val; return val; }
    throw G.__mkexc('TypeError','object does not support item assignment');
  },
  in_: function(needle,hay){ return G.__in(needle,hay); },
  lt: function(a,b){ return __pycmp(a,b)<0; },
  le: function(a,b){ return __pycmp(a,b)<=0; },
  gt: function(a,b){ return __pycmp(a,b)>0; },
  ge: function(a,b){ return __pycmp(a,b)>=0; }
};
/* ===== end runtime kernel ===== */
`;

/* ------------------------------------------------------------------ *
 * Self-check: KERNEL_SOURCE must define every required runtime name.  *
 * ------------------------------------------------------------------ */

/**
 * Returns the list of REQUIRED_RUNTIME_NAMES that do NOT appear (as an
 * assignment `G.<name> =` or, for exception ctors, via the __EXC_NAMES loop) in
 * KERNEL_SOURCE. Used by the bundler/tests to fail fast if a name drifts.
 * 'Set' is satisfied by the host environment, not by the kernel.
 */
export function missingRuntimeNames() {
  const missing = [];
  for (const name of REQUIRED_RUNTIME_NAMES) {
    if (name === 'Set') continue; // host-provided
    if (name === RT.import_) continue; // __import is defined by the bridge, not the kernel
    if (name === RT.ssInstalled) continue; // install guard, set by install.mjs
    // exception ctors are installed via the __EXC_NAMES loop
    if (exceptionNames.indexOf(name) !== -1) continue;
    const assigned = KERNEL_SOURCE.indexOf('G.' + name + ' =') !== -1
      || KERNEL_SOURCE.indexOf('G.' + name + '=') !== -1;
    if (!assigned) missing.push(name);
  }
  return missing;
}

/* ------------------------------------------------------------------ *
 * Default export: the live kernel object (for in-process consumers).  *
 * builtins.mjs / stdlib shims import these live fns so there is        *
 * exactly one eq/repr/iter/truthy/slice implementation.               *
 * ------------------------------------------------------------------ */

const kernel = {
  truthy,
  eq,
  repr,
  iter,
  next,
  pySlice,
  pyIndex,
  in_,
  pyFloordiv,
  pyMod,
  pyPow,
  matmul,
  mkexc,
  isexc,
  lastexc,
  ops,
  exceptionNames,
  KERNEL_SOURCE,
  missingRuntimeNames,
};

export default kernel;
