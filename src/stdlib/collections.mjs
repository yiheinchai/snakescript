/**
 * [M-stdlib] collections shim
 *
 * defaultdict / Counter / OrderedDict / namedtuple / deque.
 * Counter and defaultdict reuse kernel.eq for key identity where needed, but
 * default to plain-object string keys (matching the monolith's dict-as-Object
 * model) so output JSON-serializes identically.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const COLLECTIONS_NAMES = ['defaultdict', 'Counter', 'OrderedDict', 'namedtuple', 'deque'];

/**
 * Live collections namespace (Node-testable).
 * @param {object} kernel runtime kernel (for iter)
 * @returns {object} collections namespace
 */
function factory(kernel) {
  const iter = (x) => (kernel && kernel.iter ? kernel.iter(x) : x);

  // defaultdict(default_factory) -> plain object with auto-vivified keys via Proxy.
  function defaultdict(factoryFn) {
    const store = {};
    return new Proxy(store, {
      get(target, prop) {
        if (prop in target) return target[prop];
        if (typeof prop === 'symbol') return target[prop];
        // dict methods passthrough
        if (prop === 'get' || prop === 'keys' || prop === 'values' || prop === 'items') return undefined;
        if (factoryFn === undefined || factoryFn === null) return undefined;
        const v = factoryFn();
        target[prop] = v;
        return v;
      },
    });
  }

  // Counter(iterable|obj) -> plain object of {element: count}, plus helpers.
  function Counter(arg) {
    const counts = {};
    if (arg) {
      if (Array.isArray(arg) || typeof arg === 'string' || (arg && typeof arg[Symbol.iterator] === 'function')) {
        for (const x of iter(arg)) { const k = String(x); counts[k] = (counts[k] || 0) + 1; }
      } else if (typeof arg === 'object') {
        for (const k of Object.keys(arg)) counts[k] = arg[k];
      }
    }
    // most_common as a non-enumerable method so JSON output is just the counts.
    Object.defineProperty(counts, 'most_common', {
      enumerable: false,
      value(n) {
        const pairs = Object.keys(counts).map((k) => [isNaN(Number(k)) ? k : Number(k), counts[k]]);
        pairs.sort((a, b) => b[1] - a[1]);
        return n === undefined ? pairs : pairs.slice(0, n);
      },
    });
    return counts;
  }

  // OrderedDict -> plain object (JS preserves insertion order already).
  function OrderedDict(entries) {
    const o = {};
    if (entries) for (const [k, v] of iter(entries)) o[k] = v;
    return o;
  }

  // namedtuple(name, fields) -> constructor producing a tagged plain Array with named accessors.
  function namedtuple(typename, fieldNames) {
    const fields = Array.isArray(fieldNames) ? fieldNames : String(fieldNames).split(/[ ,]+/).filter(Boolean);
    function Ctor(...args) {
      const arr = args.slice();
      fields.forEach((f, i) => { Object.defineProperty(arr, f, { enumerable: false, value: arr[i] }); });
      Object.defineProperty(arr, '_fields', { enumerable: false, value: fields });
      Object.defineProperty(arr, '_asdict', { enumerable: false, value() { const o = {}; fields.forEach((f, i) => { o[f] = arr[i]; }); return o; } });
      return arr;
    }
    Object.defineProperty(Ctor, 'name', { value: typename });
    return Ctor;
  }

  // deque -> plain Array with append/appendleft/pop/popleft (JSON-identical to list).
  function deque(iterable) {
    const arr = iterable ? Array.from(iter(iterable)) : [];
    Object.defineProperty(arr, 'append', { enumerable: false, value(x) { arr.push(x); } });
    Object.defineProperty(arr, 'appendleft', { enumerable: false, value(x) { arr.unshift(x); } });
    Object.defineProperty(arr, 'pop', { enumerable: false, value() { return arr.length ? Array.prototype.pop.call(arr) : undefined; } });
    Object.defineProperty(arr, 'popleft', { enumerable: false, value() { return arr.shift(); } });
    Object.defineProperty(arr, 'extend', { enumerable: false, value(it) { for (const x of iter(it)) arr.push(x); } });
    Object.defineProperty(arr, 'extendleft', { enumerable: false, value(it) { for (const x of iter(it)) arr.unshift(x); } });
    return arr;
  }

  return { defaultdict, Counter, OrderedDict, namedtuple, deque };
}

const SOURCE = `
(function(){
  var iter = function(x){ return G.__iter?G.__iter(x):x; };
  function defaultdict(factoryFn){
    var store = {};
    return new Proxy(store, {
      get: function(target, prop){
        if(prop in target) return target[prop];
        if(typeof prop==='symbol') return target[prop];
        if(prop==='get'||prop==='keys'||prop==='values'||prop==='items') return undefined;
        if(factoryFn===undefined||factoryFn===null) return undefined;
        var v = factoryFn(); target[prop]=v; return v;
      }
    });
  }
  function Counter(arg){
    var counts = {};
    if(arg){
      if(Array.isArray(arg)||typeof arg==='string'||(arg&&typeof arg[Symbol.iterator]==='function')){
        var it = iter(arg); for(var x of it){ var k=String(x); counts[k]=(counts[k]||0)+1; }
      } else if(typeof arg==='object'){ var ks=Object.keys(arg); for(var i=0;i<ks.length;i++) counts[ks[i]]=arg[ks[i]]; }
    }
    Object.defineProperty(counts,'most_common',{ enumerable:false, value:function(n){
      var pairs = Object.keys(counts).map(function(k){ return [isNaN(Number(k))?k:Number(k), counts[k]]; });
      pairs.sort(function(a,b){ return b[1]-a[1]; });
      return n===undefined?pairs:pairs.slice(0,n);
    }});
    return counts;
  }
  function OrderedDict(entries){ var o={}; if(entries){ for(var kv of iter(entries)){ o[kv[0]]=kv[1]; } } return o; }
  function namedtuple(typename, fieldNames){
    var fields = Array.isArray(fieldNames)?fieldNames:String(fieldNames).split(/[ ,]+/).filter(Boolean);
    function Ctor(){
      var arr = Array.prototype.slice.call(arguments);
      fields.forEach(function(f,i){ Object.defineProperty(arr,f,{enumerable:false,value:arr[i]}); });
      Object.defineProperty(arr,'_fields',{enumerable:false,value:fields});
      Object.defineProperty(arr,'_asdict',{enumerable:false,value:function(){ var o={}; fields.forEach(function(f,i){ o[f]=arr[i]; }); return o; }});
      return arr;
    }
    Object.defineProperty(Ctor,'name',{value:typename});
    return Ctor;
  }
  function deque(iterable){
    var arr = iterable?Array.from(iter(iterable)):[];
    Object.defineProperty(arr,'append',{enumerable:false,value:function(x){ arr.push(x); }});
    Object.defineProperty(arr,'appendleft',{enumerable:false,value:function(x){ arr.unshift(x); }});
    Object.defineProperty(arr,'pop',{enumerable:false,value:function(){ return arr.length?Array.prototype.pop.call(arr):undefined; }});
    Object.defineProperty(arr,'popleft',{enumerable:false,value:function(){ return arr.shift(); }});
    Object.defineProperty(arr,'extend',{enumerable:false,value:function(it){ for(var x of iter(it)) arr.push(x); }});
    Object.defineProperty(arr,'extendleft',{enumerable:false,value:function(it){ for(var x of iter(it)) arr.unshift(x); }});
    return arr;
  }
  G.__ss_collections = { defaultdict: defaultdict, Counter: Counter, OrderedDict: OrderedDict, namedtuple: namedtuple, deque: deque };
})();
`;

export default {
  name: 'collections',
  all: COLLECTIONS_NAMES,
  factory,
  SOURCE,
};
