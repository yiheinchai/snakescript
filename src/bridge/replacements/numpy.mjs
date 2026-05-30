// src/bridge/replacements/numpy.mjs
//
// [M-bridge-replacement] A concrete, hand-written JS replacement for the
// C-extension numeric package `numpy`. This proves that the import bridge can
// resolve case (3) -- C-binding packages -- to a pure-JS module registered via
// the `cextLoader` convention, with NO parser or codegen changes. Adding a
// library is a data/table edit.
//
// JSON-IDENTITY INVARIANT (load-bearing): every value that can reach default
// program output MUST JSON.stringify identically to a plain Array / Object /
// Number. NumPy's `ndarray` is therefore modelled as a *plain JS Array* that is
// merely tagged with a couple of non-enumerable properties (`shape`,
// `__ndarray__`). `JSON.stringify(np.array([1,2,3]))` === "[1,2,3]" -- the tag
// is invisible to serialization, iteration-by-index, and `.length`.
//
// Two parallel surfaces are provided and kept in lock-step:
//   1. `factory(kernel)` -> live namespace object, used by Node unit tests and
//      by the live registry.
//   2. `SOURCE` -> a self-contained JS fragment the bundler inlines into the
//      PRELUDE so the same namespace is available at runtime in the browser.
// Both build on the runtime kernel (`iter`/`eq`) for DRY iteration/equality.

/**
 * Build the numpy-lite namespace over the runtime kernel.
 *
 * @param {object} kernel - runtime kernel live fns. Uses kernel.iter (to walk
 *   any Python-iterable into a flat element list) when present; otherwise falls
 *   back to plain Array/iterable handling so the module is usable standalone.
 * @returns {object} the `np` namespace.
 */
export function factory(kernel) {
  const iter =
    (kernel && typeof kernel.iter === 'function')
      ? kernel.iter
      : function* (v) { yield* (v == null ? [] : v); };

  // --- internal helpers -----------------------------------------------------

  // Materialize an iterable into a plain Array (one level).
  function toArr(v) {
    if (Array.isArray(v)) return v.slice();
    const out = [];
    for (const x of iter(v)) out.push(x);
    return out;
  }

  // Compute the shape of a (possibly nested) array. Only inspects index 0 for
  // inner dimensions -- matches numpy's assumption of a regular array.
  function computeShape(a) {
    const shape = [];
    let cur = a;
    while (Array.isArray(cur)) {
      shape.push(cur.length);
      cur = cur.length ? cur[0] : undefined;
    }
    return shape;
  }

  // Tag a plain Array as an ndarray, attaching `.shape` and `.__ndarray__`
  // as NON-ENUMERABLE props so JSON.stringify / spread / for..of are unaffected.
  function tag(arr) {
    Object.defineProperty(arr, '__ndarray__', {
      value: true, enumerable: false, writable: false, configurable: true,
    });
    Object.defineProperty(arr, 'shape', {
      value: computeShape(arr), enumerable: false, writable: true, configurable: true,
    });
    return arr;
  }

  // Recursively convert nested lists/iterables into nested plain Arrays, then
  // tag the top level. Scalars pass through.
  function asNd(v) {
    if (Array.isArray(v) || (v != null && typeof v !== 'string' && typeof v[Symbol.iterator] === 'function')) {
      const arr = toArr(v).map((x) =>
        (Array.isArray(x) || (x != null && typeof x !== 'string' && typeof x[Symbol.iterator] === 'function'))
          ? asNd(x)
          : x,
      );
      return tag(arr);
    }
    return v;
  }

  function isNd(v) { return Array.isArray(v); }

  // Flatten a nested array to a 1-D list of scalars.
  function flat(a) {
    const out = [];
    (function rec(x) {
      if (Array.isArray(x)) { for (const e of x) rec(e); } else { out.push(x); }
    })(a);
    return out;
  }

  // Elementwise binary op with broadcasting of a scalar against an array, and
  // recursion over nested arrays. Returns a freshly-tagged ndarray.
  function elementwise(op) {
    return function (a, b) {
      const an = isNd(a) ? a : asNd(a);
      const bn = isNd(b) ? b : asNd(b);
      function rec(x, y) {
        const xa = Array.isArray(x), ya = Array.isArray(y);
        if (xa && ya) {
          const n = Math.max(x.length, y.length);
          const r = [];
          for (let i = 0; i < n; i++) r.push(rec(x[i], y[i]));
          return r;
        }
        if (xa) return x.map((xi) => rec(xi, y));
        if (ya) return y.map((yi) => rec(x, yi));
        return op(x, y);
      }
      const aArr = Array.isArray(an), bArr = Array.isArray(bn);
      if (!aArr && !bArr) return op(an, bn); // scalar op scalar
      return tag(rec(an, bn));
    };
  }

  // --- public namespace -----------------------------------------------------

  const np = {
    /** Create an ndarray (tagged plain Array) from a (possibly nested) list. */
    array(list) { return asNd(list); },

    /** numpy.arange([start,]stop[,step]) -> 1-D ndarray of evenly spaced ints. */
    arange(a, b, step) {
      let start = 0, stop, st = 1;
      if (b === undefined) { stop = a; } else { start = a; stop = b; if (step !== undefined) st = step; }
      const out = [];
      if (st > 0) { for (let i = start; i < stop; i += st) out.push(i); }
      else if (st < 0) { for (let i = start; i > stop; i += st) out.push(i); }
      return tag(out);
    },

    /** numpy.zeros(n) -> 1-D ndarray of n zeros. */
    zeros(n) { const out = new Array(n).fill(0); return tag(out); },

    /** numpy.ones(n) -> 1-D ndarray of n ones. */
    ones(n) { const out = new Array(n).fill(1); return tag(out); },

    /** Elementwise addition (arrays and/or scalars). */
    add: elementwise((x, y) => x + y),

    /** Elementwise multiplication (arrays and/or scalars). */
    multiply: elementwise((x, y) => x * y),

    /**
     * Dot product. For two 1-D arrays returns the scalar inner product.
     * Accepts plain lists or ndarrays.
     */
    dot(a, b) {
      const x = toArr(a), y = toArr(b);
      let acc = 0;
      const n = Math.min(x.length, y.length);
      for (let i = 0; i < n; i++) acc += x[i] * y[i];
      return acc;
    },

    /** Sum of all elements (flattened). */
    sum(a) { return flat(toArr(a)).reduce((s, x) => s + x, 0); },

    /** Arithmetic mean of all elements (flattened). */
    mean(a) {
      const f = flat(toArr(a));
      return f.length ? f.reduce((s, x) => s + x, 0) / f.length : 0;
    },

    /** numpy.shape(a) -> shape tuple as a plain Array. */
    shape(a) { return computeShape(toArr(a)); },

    /** Constructor alias used by `np.ndarray` attribute access in typical code. */
    ndarray: function ndarray(list) { return asNd(list); },

    /** Pi / e constants for the common `np.pi` surface. */
    pi: Math.PI,
    e: Math.E,
  };
  // alias matching numpy's `multiply` short name `mul` used by some code.
  np.mul = np.multiply;
  return np;
}

/**
 * Runtime SOURCE fragment. Inlined into the PRELUDE by the bundler when `numpy`
 * is imported. Registers the namespace builder on the global registry under the
 * cext loader so `__import('numpy')` / `__import('np')` resolve to it.
 *
 * It re-implements `factory` against the in-PRELUDE kernel globals so it has no
 * dependency on ESM imports at runtime. Kept behavior-identical to `factory`.
 */
export const SOURCE = `
(function(){
  var G = globalThis;
  if (G.__ss_numpy_installed) return;
  G.__ss_numpy_installed = true;
  function __np_iter(v){
    if (typeof G.__ss_iter === 'function') return G.__ss_iter(v);
    return v == null ? [] : v;
  }
  function toArr(v){
    if (Array.isArray(v)) return v.slice();
    var out=[]; var it=__np_iter(v); for (var i=0;i<(it&&it.length||0);i++) out.push(it[i]);
    if(!out.length){ for (var x of __np_iter(v)) out.push(x); }
    return out;
  }
  function computeShape(a){ var s=[]; var c=a; while(Array.isArray(c)){ s.push(c.length); c=c.length?c[0]:undefined; } return s; }
  function tag(arr){
    Object.defineProperty(arr,'__ndarray__',{value:true,enumerable:false,writable:false,configurable:true});
    Object.defineProperty(arr,'shape',{value:computeShape(arr),enumerable:false,writable:true,configurable:true});
    return arr;
  }
  function isIterable(x){ return x!=null && typeof x!=='string' && typeof x[Symbol.iterator]==='function'; }
  function asNd(v){
    if (Array.isArray(v) || isIterable(v)){
      var arr = toArr(v).map(function(x){ return (Array.isArray(x)||isIterable(x))?asNd(x):x; });
      return tag(arr);
    }
    return v;
  }
  function flat(a){ var out=[]; (function rec(x){ if(Array.isArray(x)){ for(var i=0;i<x.length;i++) rec(x[i]); } else out.push(x); })(a); return out; }
  function elementwise(op){
    return function(a,b){
      var an=Array.isArray(a)?a:asNd(a), bn=Array.isArray(b)?b:asNd(b);
      function rec(x,y){
        var xa=Array.isArray(x), ya=Array.isArray(y);
        if(xa&&ya){ var n=Math.max(x.length,y.length),r=[]; for(var i=0;i<n;i++) r.push(rec(x[i],y[i])); return r; }
        if(xa) return x.map(function(xi){return rec(xi,y);});
        if(ya) return y.map(function(yi){return rec(x,yi);});
        return op(x,y);
      }
      if(!Array.isArray(an)&&!Array.isArray(bn)) return op(an,bn);
      return tag(rec(an,bn));
    };
  }
  var np = {
    array: function(list){ return asNd(list); },
    arange: function(a,b,step){
      var start=0,stop,st=1;
      if(b===undefined){ stop=a; } else { start=a; stop=b; if(step!==undefined) st=step; }
      var out=[];
      if(st>0){ for(var i=start;i<stop;i+=st) out.push(i); }
      else if(st<0){ for(var j=start;j>stop;j+=st) out.push(j); }
      return tag(out);
    },
    zeros: function(n){ return tag(new Array(n).fill(0)); },
    ones: function(n){ return tag(new Array(n).fill(1)); },
    add: elementwise(function(x,y){return x+y;}),
    multiply: elementwise(function(x,y){return x*y;}),
    dot: function(a,b){ var x=toArr(a),y=toArr(b),acc=0,n=Math.min(x.length,y.length); for(var i=0;i<n;i++) acc+=x[i]*y[i]; return acc; },
    sum: function(a){ return flat(toArr(a)).reduce(function(s,x){return s+x;},0); },
    mean: function(a){ var f=flat(toArr(a)); return f.length? f.reduce(function(s,x){return s+x;},0)/f.length : 0; },
    shape: function(a){ return computeShape(toArr(a)); },
    ndarray: function(list){ return asNd(list); },
    pi: Math.PI, e: Math.E
  };
  np.mul = np.multiply;
  if (G.__ss_registry && typeof G.__ss_registry.register === 'function'){
    G.__ss_registry.register('numpy', function(){ return np; });
    G.__ss_registry.registerAlias && G.__ss_registry.registerAlias('np','numpy');
  } else if (typeof G.registerModule === 'function'){
    G.registerModule('numpy', function(){ return np; });
    G.registerAlias && G.registerAlias('np','numpy');
  }
  G.__ss_numpy = np;
})();
`;

/**
 * Default export: the replacement descriptor consumed by the bridge.
 *  - name/aliases drive registration (numpy + np).
 *  - all is the from-import-* surface.
 *  - factory(kernel) builds the live namespace.
 *  - SOURCE is the PRELUDE-inlined runtime fragment.
 */
export default {
  name: 'numpy',
  aliases: ['np'],
  all: ['array', 'arange', 'zeros', 'ones', 'dot', 'sum', 'mean'],
  factory,
  SOURCE,
};
