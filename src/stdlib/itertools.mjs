/**
 * [M-stdlib] itertools shim
 *
 * chain/count/cycle/islice/product/combinations/permutations/groupby.
 * All iteration goes through kernel.iter so a single iter protocol is shared.
 * Generators yield lazily; `list(...)` (a builtin) materializes to plain Arrays.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const ITERTOOLS_NAMES = ['chain', 'count', 'cycle', 'islice', 'product', 'combinations', 'permutations', 'groupby', 'repeat', 'accumulate', 'takewhile', 'dropwhile', 'starmap', 'compress', 'zip_longest'];

/**
 * Live itertools namespace (Node-testable).
 * @param {object} kernel runtime kernel (for iter, eq)
 * @returns {object} itertools namespace
 */
function factory(kernel) {
  const iter = (x) => (kernel && kernel.iter ? kernel.iter(x) : x);
  const eq = (a, b) => (kernel && kernel.eq ? kernel.eq(a, b) : a === b);

  function* chain(...iterables) { for (const it of iterables) for (const x of iter(it)) yield x; }
  chain.from_iterable = function* (iterables) { for (const it of iter(iterables)) for (const x of iter(it)) yield x; };
  function* count(start = 0, step = 1) { let n = start; while (true) { yield n; n += step; } }
  function* cycle(iterable) { const saved = []; for (const x of iter(iterable)) { yield x; saved.push(x); } if (!saved.length) return; while (true) for (const x of saved) yield x; }
  function* repeat(obj, times) { if (times === undefined) { while (true) yield obj; } else { for (let i = 0; i < times; i++) yield obj; } }
  function* islice(iterable, a, b, c) {
    let start = 0, stop = a, step = 1;
    if (b !== undefined) { start = a || 0; stop = b; if (c !== undefined) step = c; }
    let i = 0; let nextIdx = start;
    for (const x of iter(iterable)) {
      if (stop !== undefined && stop !== null && i >= stop) break;
      if (i === nextIdx) { yield x; nextIdx += step; }
      i++;
    }
  }
  function* product(...args) {
    let pools = args.map((a) => Array.from(iter(a)));
    let repeatN = 1;
    // support product(a, repeat=n) via trailing {repeat}
    const last = args[args.length - 1];
    if (last && typeof last === 'object' && 'repeat' in last && !Array.isArray(last)) { pools = args.slice(0, -1).map((a) => Array.from(iter(a))); repeatN = last.repeat; }
    let acc = [[]];
    const allPools = []; for (let r = 0; r < repeatN; r++) for (const p of pools) allPools.push(p);
    for (const pool of allPools) { const next = []; for (const a of acc) for (const x of pool) next.push(a.concat([x])); acc = next; }
    for (const a of acc) yield a;
  }
  function* combinations(iterable, r) {
    const pool = Array.from(iter(iterable)); const n = pool.length;
    if (r > n) return;
    const idx = Array.from({ length: r }, (_, i) => i);
    yield idx.map((i) => pool[i]);
    while (true) {
      let i = r - 1;
      while (i >= 0 && idx[i] === i + n - r) i--;
      if (i < 0) return;
      idx[i]++;
      for (let j = i + 1; j < r; j++) idx[j] = idx[j - 1] + 1;
      yield idx.map((k) => pool[k]);
    }
  }
  function* permutations(iterable, r) {
    const pool = Array.from(iter(iterable)); const n = pool.length;
    r = r === undefined ? n : r;
    if (r > n) return;
    const used = new Array(n).fill(false); const cur = [];
    function* rec() {
      if (cur.length === r) { yield cur.slice(); return; }
      for (let i = 0; i < n; i++) { if (used[i]) continue; used[i] = true; cur.push(pool[i]); yield* rec(); cur.pop(); used[i] = false; }
    }
    yield* rec();
  }
  function* groupby(iterable, keyFn) {
    keyFn = keyFn || ((x) => x);
    let first = true; let curKey; let group = [];
    for (const x of iter(iterable)) {
      const k = keyFn(x);
      if (first) { curKey = k; group = [x]; first = false; }
      else if (eq(k, curKey)) { group.push(x); }
      else { yield [curKey, group]; curKey = k; group = [x]; }
    }
    if (!first) yield [curKey, group];
  }
  function* accumulate(iterable, func) {
    func = func || ((a, b) => a + b); let acc; let first = true;
    for (const x of iter(iterable)) { if (first) { acc = x; first = false; } else { acc = func(acc, x); } yield acc; }
  }
  function* takewhile(pred, iterable) { for (const x of iter(iterable)) { if (!pred(x)) break; yield x; } }
  function* dropwhile(pred, iterable) { let dropping = true; for (const x of iter(iterable)) { if (dropping && pred(x)) continue; dropping = false; yield x; } }
  function* starmap(func, iterable) { for (const args of iter(iterable)) yield func(...args); }
  function* compress(data, selectors) { const s = Array.from(iter(selectors)); let i = 0; for (const x of iter(data)) { if (s[i++]) yield x; } }
  function* zip_longest(...args) {
    let fill; const last = args[args.length - 1];
    let iters = args;
    if (last && typeof last === 'object' && 'fillvalue' in last && !Array.isArray(last)) { fill = last.fillvalue; iters = args.slice(0, -1); }
    const pools = iters.map((a) => Array.from(iter(a)));
    const maxLen = Math.max(0, ...pools.map((p) => p.length));
    for (let i = 0; i < maxLen; i++) yield pools.map((p) => (i < p.length ? p[i] : fill));
  }

  return { chain, count, cycle, islice, product, combinations, permutations, groupby, repeat, accumulate, takewhile, dropwhile, starmap, compress, zip_longest };
}

const SOURCE = `
(function(){
  var iter = function(x){ return G.__iter?G.__iter(x):x; };
  var eq = function(a,b){ return G.__eq?G.__eq(a,b):a===b; };
  function* chain(){ var its=Array.prototype.slice.call(arguments); for(var i=0;i<its.length;i++) for(var x of iter(its[i])) yield x; }
  chain.from_iterable = function*(iterables){ for(var it of iter(iterables)) for(var x of iter(it)) yield x; };
  function* count(start,step){ if(start===undefined)start=0; if(step===undefined)step=1; var n=start; while(true){ yield n; n+=step; } }
  function* cycle(iterable){ var saved=[]; for(var x of iter(iterable)){ yield x; saved.push(x); } if(!saved.length) return; while(true) for(var y of saved) yield y; }
  function* repeat(obj,times){ if(times===undefined){ while(true) yield obj; } else { for(var i=0;i<times;i++) yield obj; } }
  function* islice(iterable,a,b,c){ var start=0,stop=a,step=1; if(b!==undefined){ start=a||0; stop=b; if(c!==undefined) step=c; } var i=0; var nextIdx=start; for(var x of iter(iterable)){ if(stop!==undefined&&stop!==null&&i>=stop) break; if(i===nextIdx){ yield x; nextIdx+=step; } i++; } }
  function* product(){
    var args=Array.prototype.slice.call(arguments);
    var pools=args.map(function(a){return Array.from(iter(a));}); var repeatN=1;
    var last=args[args.length-1];
    if(last&&typeof last==='object'&&'repeat' in last&&!Array.isArray(last)){ pools=args.slice(0,-1).map(function(a){return Array.from(iter(a));}); repeatN=last.repeat; }
    var acc=[[]]; var allPools=[]; for(var r=0;r<repeatN;r++) for(var p=0;p<pools.length;p++) allPools.push(pools[p]);
    for(var pi=0;pi<allPools.length;pi++){ var pool=allPools[pi]; var next=[]; for(var ai=0;ai<acc.length;ai++) for(var xi=0;xi<pool.length;xi++) next.push(acc[ai].concat([pool[xi]])); acc=next; }
    for(var k=0;k<acc.length;k++) yield acc[k];
  }
  function* combinations(iterable,r){
    var pool=Array.from(iter(iterable)); var n=pool.length; if(r>n) return;
    var idx=[]; for(var i=0;i<r;i++) idx.push(i);
    yield idx.map(function(i){return pool[i];});
    while(true){ var ii=r-1; while(ii>=0&&idx[ii]===ii+n-r) ii--; if(ii<0) return; idx[ii]++; for(var j=ii+1;j<r;j++) idx[j]=idx[j-1]+1; yield idx.map(function(k){return pool[k];}); }
  }
  function* permutations(iterable,r){
    var pool=Array.from(iter(iterable)); var n=pool.length; r=(r===undefined)?n:r; if(r>n) return;
    var used=new Array(n).fill(false); var cur=[];
    function* rec(){ if(cur.length===r){ yield cur.slice(); return; } for(var i=0;i<n;i++){ if(used[i]) continue; used[i]=true; cur.push(pool[i]); yield* rec(); cur.pop(); used[i]=false; } }
    yield* rec();
  }
  function* groupby(iterable,keyFn){
    keyFn=keyFn||function(x){return x;}; var first=true; var curKey; var group=[];
    for(var x of iter(iterable)){ var k=keyFn(x); if(first){ curKey=k; group=[x]; first=false; } else if(eq(k,curKey)){ group.push(x); } else { yield [curKey,group]; curKey=k; group=[x]; } }
    if(!first) yield [curKey,group];
  }
  function* accumulate(iterable,func){ func=func||function(a,b){return a+b;}; var acc; var first=true; for(var x of iter(iterable)){ if(first){ acc=x; first=false; } else { acc=func(acc,x); } yield acc; } }
  function* takewhile(pred,iterable){ for(var x of iter(iterable)){ if(!pred(x)) break; yield x; } }
  function* dropwhile(pred,iterable){ var dropping=true; for(var x of iter(iterable)){ if(dropping&&pred(x)) continue; dropping=false; yield x; } }
  function* starmap(func,iterable){ for(var args of iter(iterable)) yield func.apply(null,args); }
  function* compress(data,selectors){ var s=Array.from(iter(selectors)); var i=0; for(var x of iter(data)){ if(s[i++]) yield x; } }
  function* zip_longest(){
    var args=Array.prototype.slice.call(arguments); var fill; var its=args; var last=args[args.length-1];
    if(last&&typeof last==='object'&&'fillvalue' in last&&!Array.isArray(last)){ fill=last.fillvalue; its=args.slice(0,-1); }
    var pools=its.map(function(a){return Array.from(iter(a));}); var maxLen=Math.max.apply(Math,[0].concat(pools.map(function(p){return p.length;})));
    for(var i=0;i<maxLen;i++) yield pools.map(function(p){ return i<p.length?p[i]:fill; });
  }
  G.__ss_itertools = { chain:chain, count:count, cycle:cycle, islice:islice, product:product, combinations:combinations, permutations:permutations, groupby:groupby, repeat:repeat, accumulate:accumulate, takewhile:takewhile, dropwhile:dropwhile, starmap:starmap, compress:compress, zip_longest:zip_longest };
})();
`;

export default {
  name: 'itertools',
  all: ITERTOOLS_NAMES,
  factory,
  SOURCE,
};
