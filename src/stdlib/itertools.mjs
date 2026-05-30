/**
 * [M-stdlib] itertools shim
 *
 * Lazy generator implementations of Python's `itertools` module, built as a
 * JS-SOURCE fragment that binds `globalThis.__ss_itertools` (same convention as
 * heapq.mjs / math.mjs). All functions return native JS iterators/generators so
 * the runtime's `list()`, `iter()`, `next()`, `for`-loops and unpacking consume
 * them directly. Tuple results are emitted as plain arrays, matching how the
 * runtime materializes tuple literals (e.g. heapq returns plain arrays too).
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const ITERTOOLS_NAMES = [
  'count', 'cycle', 'repeat', 'chain', 'islice', 'product',
  'permutations', 'combinations', 'combinations_with_replacement',
  'groupby', 'accumulate', 'takewhile', 'dropwhile', 'zip_longest',
  'starmap', 'compress', 'filterfalse', 'tee',
];

// PRELUDE fragment: pure-JS lazy generators bound onto globalThis.__ss_itertools.
const SOURCE = `
(function(){
  if (typeof globalThis === 'undefined') return;
  var G = globalThis;
  // Resolve an iterator from any Python/JS iterable using the kernel iter when
  // available, else fall back to JS Symbol.iterator / array-likes / strings.
  function _iter(x){
    if (typeof G.__iter === 'function') {
      var it = G.__iter(x);
      if (it && typeof it.next === 'function') return it;
      if (it && typeof it[Symbol.iterator] === 'function') return it[Symbol.iterator]();
      return it;
    }
    if (x == null) return [][Symbol.iterator]();
    if (typeof x === 'string') return x[Symbol.iterator]();
    if (typeof x[Symbol.iterator] === 'function') return x[Symbol.iterator]();
    if (typeof x.next === 'function') return x;
    if (typeof x === 'object') return Object.keys(x)[Symbol.iterator]();
    return [x][Symbol.iterator]();
  }
  function _toArray(x){
    var out = [];
    var it = _iter(x);
    while (true) { var r = it.next(); if (r.done) break; out.push(r.value); }
    return out;
  }

  function count(start, step){
    if (start === undefined) start = 0;
    if (step === undefined) step = 1;
    return (function*(){ var n = start; while (true) { yield n; n = n + step; } })();
  }
  function cycle(iterable){
    return (function*(){
      var saved = [];
      var it = _iter(iterable);
      while (true) { var r = it.next(); if (r.done) break; yield r.value; saved.push(r.value); }
      if (saved.length === 0) return;
      while (true) { for (var i=0;i<saved.length;i++) yield saved[i]; }
    })();
  }
  function repeat(obj, times){
    return (function*(){
      if (times === undefined || times === null) { while (true) yield obj; }
      else { for (var i=0;i<times;i++) yield obj; }
    })();
  }
  function chain(){
    var iterables = Array.prototype.slice.call(arguments);
    return (function*(){
      for (var i=0;i<iterables.length;i++){
        var it = _iter(iterables[i]);
        while (true) { var r = it.next(); if (r.done) break; yield r.value; }
      }
    })();
  }
  chain.from_iterable = function(iterables){
    return (function*(){
      var outer = _iter(iterables);
      while (true) {
        var ro = outer.next(); if (ro.done) break;
        var it = _iter(ro.value);
        while (true) { var r = it.next(); if (r.done) break; yield r.value; }
      }
    })();
  };
  function islice(iterable){
    var args = Array.prototype.slice.call(arguments, 1);
    var start = 0, stop = null, step = 1;
    if (args.length === 1) { stop = args[0]; }
    else if (args.length === 2) { start = args[0]; stop = args[1]; }
    else if (args.length >= 3) { start = args[0]; stop = args[1]; step = (args[2] == null ? 1 : args[2]); }
    if (start == null) start = 0;
    if (step == null) step = 1;
    if (step < 1) throw new Error('Step for islice() must be a positive integer or None.');
    return (function*(){
      var it = _iter(iterable);
      var i = 0, nexti = start;
      while (true) {
        if (stop !== null && i >= stop) return;
        var r = it.next(); if (r.done) return;
        if (i === nexti) { yield r.value; nexti = nexti + step; }
        i = i + 1;
      }
    })();
  }
  function product(){
    var args = Array.prototype.slice.call(arguments);
    var repeatN = 1;
    // Mirror Python's product(*iters, repeat=N): the runtime passes kwargs as a
    // trailing plain object {repeat: N} when present.
    if (args.length && args[args.length-1] && typeof args[args.length-1] === 'object'
        && !Array.isArray(args[args.length-1])
        && typeof args[args.length-1][Symbol.iterator] !== 'function'
        && typeof args[args.length-1].next !== 'function'
        && Object.prototype.hasOwnProperty.call(args[args.length-1], 'repeat')) {
      repeatN = args.pop().repeat;
    }
    var pools = [];
    for (var i=0;i<args.length;i++) pools.push(_toArray(args[i]));
    var allpools = [];
    for (var r=0;r<repeatN;r++) for (var j=0;j<pools.length;j++) allpools.push(pools[j].slice());
    var result = [[]];
    for (var p=0;p<allpools.length;p++){
      var pool = allpools[p];
      var nr = [];
      for (var a=0;a<result.length;a++) for (var b=0;b<pool.length;b++) nr.push(result[a].concat([pool[b]]));
      result = nr;
    }
    return (function*(){ for (var k=0;k<result.length;k++) yield result[k]; })();
  }
  function permutations(iterable, r){
    var pool = _toArray(iterable);
    var n = pool.length;
    if (r === undefined || r === null) r = n;
    return (function*(){
      if (r > n) return;
      var indices = []; for (var i=0;i<n;i++) indices.push(i);
      var cycles = []; for (var x=n;x>n-r;x--) cycles.push(x);
      function emit(){ var res=[]; for (var j=0;j<r;j++) res.push(pool[indices[j]]); return res; }
      yield emit();
      while (n > 0) {
        var broke = false;
        for (var i2=r-1;i2>=0;i2--){
          cycles[i2] = cycles[i2] - 1;
          if (cycles[i2] === 0){
            var first = indices[i2];
            for (var k=i2;k<n-1;k++) indices[k] = indices[k+1];
            indices[n-1] = first;
            cycles[i2] = n - i2;
          } else {
            var jj = cycles[i2];
            var tmp = indices[i2]; indices[i2] = indices[n-jj]; indices[n-jj] = tmp;
            yield emit();
            broke = true;
            break;
          }
        }
        if (!broke) return;
      }
    })();
  }
  function combinations(iterable, r){
    var pool = _toArray(iterable);
    var n = pool.length;
    return (function*(){
      if (r > n) return;
      var indices = []; for (var i=0;i<r;i++) indices.push(i);
      function emit(){ var res=[]; for (var j=0;j<r;j++) res.push(pool[indices[j]]); return res; }
      yield emit();
      while (true) {
        var found = -1;
        for (var i2=r-1;i2>=0;i2--){ if (indices[i2] !== i2 + n - r){ found = i2; break; } }
        if (found < 0) return;
        indices[found] = indices[found] + 1;
        for (var k=found+1;k<r;k++) indices[k] = indices[k-1] + 1;
        yield emit();
      }
    })();
  }
  function combinations_with_replacement(iterable, r){
    var pool = _toArray(iterable);
    var n = pool.length;
    return (function*(){
      if (n === 0 && r > 0) return;
      var indices = []; for (var i=0;i<r;i++) indices.push(0);
      function emit(){ var res=[]; for (var j=0;j<r;j++) res.push(pool[indices[j]]); return res; }
      yield emit();
      while (true) {
        var found = -1;
        for (var i2=r-1;i2>=0;i2--){ if (indices[i2] !== n-1){ found = i2; break; } }
        if (found < 0) return;
        var nv = indices[found] + 1;
        for (var k=found;k<r;k++) indices[k] = nv;
        yield emit();
      }
    })();
  }
  function groupby(iterable, key){
    var keyfunc = (key == null) ? function(v){ return v; } : key;
    var eq = (typeof G.__eq === 'function') ? G.__eq : function(a,b){ return a === b; };
    // Each group is materialized into a plain ARRAY so consumers can use both
    // iteration (for x in g) AND len(g)/g.length — matching how this codebase
    // materializes tuple/list results elsewhere. (CPython yields a lazy grouper,
    // but the runtime/tests here treat groups as concrete sequences.)
    return (function*(){
      var it = _iter(iterable);
      var r = it.next();
      if (r.done) return;
      var curkey = keyfunc(r.value);
      var group = [r.value];
      while (true) {
        r = it.next();
        if (r.done) { yield [curkey, group]; return; }
        var k = keyfunc(r.value);
        if (eq(k, curkey)) { group.push(r.value); }
        else { yield [curkey, group]; curkey = k; group = [r.value]; }
      }
    })();
  }
  function accumulate(iterable, func, initial){
    return (function*(){
      var it = _iter(iterable);
      var total;
      if (initial !== undefined && initial !== null) { total = initial; }
      else { var r0 = it.next(); if (r0.done) return; total = r0.value; }
      yield total;
      while (true) {
        var r = it.next(); if (r.done) return;
        total = (func == null) ? (total + r.value) : func(total, r.value);
        yield total;
      }
    })();
  }
  function takewhile(predicate, iterable){
    return (function*(){
      var it = _iter(iterable);
      while (true) { var r = it.next(); if (r.done) return; if (predicate(r.value)) yield r.value; else return; }
    })();
  }
  function dropwhile(predicate, iterable){
    return (function*(){
      var it = _iter(iterable);
      var dropping = true;
      while (true) {
        var r = it.next(); if (r.done) return;
        if (dropping && predicate(r.value)) continue;
        dropping = false; yield r.value;
      }
    })();
  }
  function zip_longest(){
    var args = Array.prototype.slice.call(arguments);
    var fill = null;
    if (args.length && args[args.length-1] && typeof args[args.length-1] === 'object'
        && !Array.isArray(args[args.length-1])
        && typeof args[args.length-1][Symbol.iterator] !== 'function'
        && typeof args[args.length-1].next !== 'function'
        && Object.prototype.hasOwnProperty.call(args[args.length-1], 'fillvalue')) {
      fill = args.pop().fillvalue;
    }
    var iters = []; for (var i=0;i<args.length;i++) iters.push(_iter(args[i]));
    return (function*(){
      var n = iters.length; if (n === 0) return;
      while (true) {
        var row = []; var active = 0;
        for (var j=0;j<n;j++){ var r = iters[j].next(); if (r.done) row.push(fill); else { active++; row.push(r.value); } }
        if (active === 0) return;
        yield row;
      }
    })();
  }
  function starmap(func, iterable){
    return (function*(){
      var it = _iter(iterable);
      while (true) { var r = it.next(); if (r.done) return; yield func.apply(null, _toArray(r.value)); }
    })();
  }
  function compress(data, selectors){
    return (function*(){
      var di = _iter(data), si = _iter(selectors);
      while (true) {
        var d = di.next(); if (d.done) return;
        var s = si.next(); if (s.done) return;
        if (s.value) yield d.value;
      }
    })();
  }
  function filterfalse(predicate, iterable){
    return (function*(){
      var it = _iter(iterable);
      while (true) {
        var r = it.next(); if (r.done) return;
        var keep = (predicate == null) ? !r.value : !predicate(r.value);
        if (keep) yield r.value;
      }
    })();
  }
  function tee(iterable, n){
    if (n === undefined || n === null) n = 2;
    var it = _iter(iterable);
    var deques = []; for (var i=0;i<n;i++) deques.push([]);
    function gen(mydeque){
      return (function*(){
        while (true) {
          if (mydeque.length === 0) {
            var r = it.next(); if (r.done) return;
            for (var d=0;d<deques.length;d++) deques[d].push(r.value);
          }
          yield mydeque.shift();
        }
      })();
    }
    var result = []; for (var k=0;k<deques.length;k++) result.push(gen(deques[k]));
    return result;
  }

  G.__ss_itertools = {
    count: count, cycle: cycle, repeat: repeat, chain: chain, islice: islice,
    product: product, permutations: permutations, combinations: combinations,
    combinations_with_replacement: combinations_with_replacement,
    groupby: groupby, accumulate: accumulate, takewhile: takewhile,
    dropwhile: dropwhile, zip_longest: zip_longest, starmap: starmap,
    compress: compress, filterfalse: filterfalse, tee: tee,
  };
})();
`;

/**
 * Live itertools namespace (Node-testable). Reads from globalThis if the SOURCE
 * fragment has already run; otherwise evaluates SOURCE once to bind it.
 * @param {object} _kernel runtime kernel (unused directly; SOURCE reads globals)
 * @returns {object} itertools namespace
 */
function factory(_kernel) {
  const G = typeof globalThis !== 'undefined' ? globalThis : {};
  if (!G.__ss_itertools) {
    // eslint-disable-next-line no-new-func
    (new Function('G', SOURCE.replace('var G = globalThis;', 'G = G || globalThis;')))(G);
  }
  return G.__ss_itertools;
}

export { ITERTOOLS_NAMES as all, factory, SOURCE };

export default {
  name: 'itertools',
  all: ITERTOOLS_NAMES,
  factory,
  SOURCE,
};
