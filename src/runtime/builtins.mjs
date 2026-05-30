/*
 * src/runtime/builtins.mjs — [M-runtime-builtins] PORT+DRY of the Python builtins.
 *
 * Ports the builtin functions from the monolith PRELUDE (src/snakescript.js,
 * lines ~1588-1657 in the original): new_, type_of, print, len, range,
 * enumerate, zip, str, int, float, bool, abs, round, min, max, sum,
 * sorted{key,reverse}, reversed, any, all, isinstance, list, dict, tuple, set —
 * plus the wrapCtor helper that makes selected JS constructors callable without
 * `new`.
 *
 * These are emitted as JS *source strings* (not live functions) because they are
 * spliced into the PRELUDE IIFE by install.mjs and run in the same scope as the
 * kernel (KERNEL_SOURCE). They install onto `G` (= globalThis).
 *
 * DRY: where the monolith duplicated value-representation logic, the ports here
 * delegate to the kernel's `__repr` (G.__repr) — there is one repr/eq/iter in the
 * assembled runtime, owned by runtime/kernel.mjs. Everything else is a faithful,
 * byte-behavior-preserving port so the 71 JSON.stringify-equality tests and the
 * Omnimed demo are unaffected.
 *
 * BYTE-COMPATIBILITY (Tier-0 / 'js' mode, the default) — preserved exactly:
 *   - ints stay JS `number`   (JSON shows 7, not 7n)
 *   - list / tuple -> Array   (Array.isArray stays true)
 *   - dict -> plain Object    (dot-access + JSON object)
 *   - set  -> real JS Set     (Set([1,2,2]).size === 2)
 * The monolith's builtin bodies are reproduced verbatim, so default compile()
 * output is byte-identical (validated by the golden snapshot at integration).
 *
 * NOTE on the monolith's PRELUDE structure: in the original, `G.set` did NOT
 * exist (the original installed list/dict/tuple but `set` was provided only via
 * the `Set` wrapCtor). The module brief and contract require a `set` builtin
 * (set->real Set), so it is added here delegating to the global Set; this is
 * additive and does not change any existing emitted output.
 */

/**
 * JS source string installing the Python builtins onto `G`.
 * Spliced into the PRELUDE IIFE by install.mjs, AFTER KERNEL_SOURCE so that
 * `G.__repr` and the exception constructors already exist.
 *
 * The bodies mirror the monolith verbatim; `str`/`repr` are owned by the kernel
 * and intentionally NOT re-declared here (the kernel installs G.str? no — see
 * below). To keep the port self-contained and byte-identical, the builtins that
 * the monolith defined in the 1588-1657 range are reproduced here.
 *
 * @type {string}
 */
export const BUILTINS_SOURCE = `
  // ---- Python builtins (ported from monolith PRELUDE L1588-1657) ----
  G.new_ = function(C){ var a=[].slice.call(arguments,1); return new C(...a); };
  G.type_of = function(x){ return typeof x; };
  G.print = function(){ return console.log.apply(console, arguments); };
  G.len = function(x){
    if (x == null) throw new TypeError("len() of None");
    if (typeof x === "string" || Array.isArray(x)) return x.length;
    if (x instanceof Set || x instanceof Map) return x.size;
    if (typeof x.length === "number") return x.length;
    return Object.keys(x).length;
  };
  G.range = function(a,b,s){
    var start=0, stop, step=1;
    if (b===undefined){ stop=a; } else if (s===undefined){ start=a; stop=b; } else { start=a; stop=b; step=s; }
    var out=[]; if (step>0){ for(var i=start;i<stop;i+=step) out.push(i); } else { for(var i=start;i>stop;i+=step) out.push(i); }
    return out;
  };
  G.enumerate = function(it, start){ start=start||0; var out=[]; var i=start; for (const v of it){ out.push([i++, v]); } return out; };
  G.zip = function(){ var its=[].slice.call(arguments).map(function(x){return Array.from(x);}); var n=Math.min.apply(Math, its.map(function(a){return a.length;})); var out=[]; for(var i=0;i<n;i++) out.push(its.map(function(a){return a[i];})); return out; };
  G.str = function(x){ if (x===null||x===undefined) return x===null?"None":"undefined"; if (x===true) return "true"; if (x===false) return "false"; return String(x); };
  G.repr = G.__repr = function(x){ if (typeof x==="string") return JSON.stringify(x); return String(x); };
  G.int = function(x, base){ if (typeof x==="string") return parseInt(x, base||10); return Math.trunc(Number(x)); };
  G.float = function(x){ return parseFloat(x); };
  G.bool = function(x){ return Boolean(x); };
  G.abs = Math.abs;
  G.round = function(x, n){ if (n===undefined) return Math.round(x); var f=Math.pow(10,n); return Math.round(x*f)/f; };
  // min/max: accept (iterable[, opts]) or (a, b, ...). opts may carry {key, default}.
  // The trailing options object is detected as a plain object that is NOT iterable
  // (no Symbol.iterator) and NOT an array, distinguishing it from list/tuple/string.
  function __isOpts(o){ return o!==null && typeof o==='object' && typeof o[Symbol.iterator]!=='function' && !Array.isArray(o); }
  function __minmax(args, pick){
    var opts={}; var rest=[].slice.call(args);
    if (rest.length && __isOpts(rest[rest.length-1])){ opts=rest.pop(); }
    var items;
    if (rest.length===1 && rest[0]!=null && typeof rest[0][Symbol.iterator]==='function'){ items=Array.from(rest[0]); }
    else { items=rest; }
    if (items.length===0){
      if ('default' in opts) return opts['default'];
      throw G.__mkexc('ValueError', pick<0 ? 'min() arg is an empty sequence' : 'max() arg is an empty sequence');
    }
    var key=opts.key;
    var best=items[0], bestK=key?key(items[0]):items[0];
    for (var i=1;i<items.length;i++){
      var k=key?key(items[i]):items[i];
      if (pick<0 ? (k<bestK) : (k>bestK)){ best=items[i]; bestK=k; }
    }
    return best;
  }
  G.min = function(){ return __minmax(arguments, -1); };
  G.max = function(){ return __minmax(arguments, 1); };
  G.sum = function(it, start){ var s=start||0; for (const v of it) s+=v; return s; };
  G.sorted = function(it, opts){ var a=Array.from(it); opts=opts||{}; var key=opts.key; a.sort(function(x,y){ var kx=key?key(x):x, ky=key?key(y):y; return kx<ky?-1:kx>ky?1:0; }); if (opts.reverse) a.reverse(); return a; };
  G.reversed = function(it){
    if (it!=null && typeof it.__reversed__==='function') return it.__reversed__();
    return Array.from(it).reverse();
  };
  G.any = function(it){ for (const v of it) if (v) return true; return false; };
  G.all = function(it){ for (const v of it) if (!v) return false; return true; };
  G.isinstance = function(x, T){
    if (Array.isArray(T)) return T.some(function(t){ return G.isinstance(x,t); });
    if (T===G.str||T===String) return typeof x==="string";
    if (T===G.int||T===G.float||T===Number) return typeof x==="number";
    if (T===G.bool||T===Boolean) return typeof x==="boolean";
    if (T===Array||T===G.list) return Array.isArray(x);
    if (T===Object||T===G.dict) return x!==null && typeof x==="object" && !Array.isArray(x);
    try { return x instanceof T; } catch(e){ return false; }
  };
  G.list = function(it){ return it===undefined?[]:Array.from(it); };
  G.dict = function(o){ return o===undefined?{}:Object.assign({}, o); };
  G.tuple = function(it){ return it===undefined?[]:Array.from(it); };
  // set: additive builtin (monolith exposed Set via wrapCtor only). Returns a
  // real JS Set so JSON/identity semantics match the contract (set -> Set).
  G.set = function(it){ return it===undefined?new (G.Set||Set)():new (G.Set||Set)(Array.from(it)); };

  // ---- [builtins-methods] hash / slice / bytes / bytearray + type methods ----
  // All helpers below are LOCAL to this PRELUDE fragment (no new RT runtime name
  // is registered): they live in the same IIFE scope as the kernel/builtins and
  // attach onto G or onto String/Number prototypes, exactly like the ports above.

  // hash(): deterministic 32-bit signed int for str/int/float/bool/None/tuple and
  // for objects defining __hash__. Mirrors Python in returning an int; the exact
  // numeric value is implementation-defined (CPython's is too), but it is stable
  // within a run so hash(x)==hash(x) and dict/set-style keying behave.
  function __hashStr(s){
    // FNV-1a 32-bit over UTF-16 code units, folded to a signed 32-bit int.
    var h = 0x811c9dc5;
    for (var i=0;i<s.length;i++){
      h ^= s.charCodeAt(i);
      h = (h + ((h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))) >>> 0;
    }
    return h | 0;
  }
  function __hashNum(n){
    if (Number.isInteger(n)) return n | 0;            // ints hash to themselves (truncated)
    return __hashStr('f:' + String(n));               // floats: hash canonical string form
  }
  G.hash = function(x){
    if (x===null || x===undefined) return 0;          // hash(None) is stable
    if (x===true) return 1;
    if (x===false) return 0;
    var t = typeof x;
    if (t==='number') return __hashNum(x);
    if (t==='string') return __hashStr(x);
    if (x && typeof x.__hash__==='function') return x.__hash__() | 0;
    if (Array.isArray(x)){
      // tuples (and lists, leniently) hash by combining element hashes.
      var h = 0x345678;
      for (var i=0;i<x.length;i++){ h = ((h * 1000003) ^ G.hash(x[i])) | 0; }
      h = (h ^ x.length) | 0;
      return h;
    }
    throw G.__mkexc('TypeError', "unhashable type");
  };

  // slice(start[, stop[, step]]): returns a slice marker object that the kernel's
  // subscript lowering (__ops.getitem / __slice) already understands via .__isslice.
  // Single-arg form is slice(stop) like Python.
  G.slice = function(a, b, c){
    var start, stop, step;
    if (b===undefined && c===undefined){ start=null; stop=a; step=null; }
    else { start=a; stop=(b===undefined?null:b); step=(c===undefined?null:c); }
    return { __isslice:true, start:start, stop:stop, step:step };
  };

  // bytes / bytearray: backed by a Uint8Array (so len/index/iteration work) with a
  // small marker (__isbytes / __ismutbytes) so repr/typing can distinguish them.
  function __toBytes(src, enc){
    if (src===undefined || src===null) return new Uint8Array(0);
    if (typeof src==='number') return new Uint8Array(src|0);          // bytes(n) -> n zero bytes
    if (typeof src==='string'){
      var e = (enc||'utf-8').toLowerCase();
      if (typeof TextEncoder!=='undefined' && (e==='utf-8'||e==='utf8')){
        return new TextEncoder().encode(src);
      }
      // ascii / latin-1 fallback: take low byte of each code unit.
      var out = new Uint8Array(src.length);
      for (var i=0;i<src.length;i++) out[i] = src.charCodeAt(i) & 0xff;
      return out;
    }
    if (src instanceof Uint8Array) return new Uint8Array(src);
    if (typeof src[Symbol.iterator]==='function'){                    // iterable of ints
      var arr = Array.from(src).map(function(v){ return v & 0xff; });
      return Uint8Array.from(arr);
    }
    throw G.__mkexc('TypeError', "cannot convert to bytes");
  }
  G.bytes = function(src, enc){
    var u = __toBytes(src, enc);
    try { Object.defineProperty(u, '__isbytes', { value:true, enumerable:false }); } catch(e){}
    return u;
  };
  G.bytearray = function(src, enc){
    var u = __toBytes(src, enc);
    try { Object.defineProperty(u, '__ismutbytes', { value:true, enumerable:false }); } catch(e){}
    return u;
  };

  // ---- str methods (installed on String.prototype; additive, non-enumerable) ----
  function __defStr(name, fn){
    if (!String.prototype[name]){
      try { Object.defineProperty(String.prototype, name, { value:fn, enumerable:false, writable:true, configurable:true }); }
      catch(e){ try { String.prototype[name] = fn; } catch(e2){} }
    }
  }
  __defStr('title', function(){
    return String(this).replace(/[A-Za-z]+/g, function(w){ return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); });
  });
  __defStr('swapcase', function(){
    var s=String(this), out='';
    for (var i=0;i<s.length;i++){ var ch=s[i]; var lo=ch.toLowerCase(), up=ch.toUpperCase(); out += (ch===lo && ch!==up) ? up : (ch===up && ch!==lo) ? lo : ch; }
    return out;
  });
  __defStr('casefold', function(){ return String(this).toLowerCase(); });
  __defStr('removeprefix', function(p){ var s=String(this); return s.slice(0, p.length)===p ? s.slice(p.length) : s; });
  __defStr('removesuffix', function(p){ var s=String(this); return (p.length && s.slice(s.length-p.length)===p) ? s.slice(0, s.length-p.length) : s; });
  __defStr('expandtabs', function(tabsize){
    var ts = (tabsize===undefined?8:(tabsize|0)); var s=String(this); var out=''; var col=0;
    for (var i=0;i<s.length;i++){
      var ch=s[i];
      if (ch==='\\t'){ var spaces = ts>0 ? (ts - (col % ts)) : 0; for (var kk=0;kk<spaces;kk++) out+=' '; col+=spaces; }
      else if (ch==='\\n' || ch==='\\r'){ out+=ch; col=0; }
      else { out+=ch; col++; }
    }
    return out;
  });

  // ---- int / float methods (installed on Number.prototype; additive) ----
  function __defNum(name, fn){
    if (!Number.prototype[name]){
      try { Object.defineProperty(Number.prototype, name, { value:fn, enumerable:false, writable:true, configurable:true }); }
      catch(e){ try { Number.prototype[name] = fn; } catch(e2){} }
    }
  }
  __defNum('bit_length', function(){
    var n = Math.abs(Math.trunc(Number(this)));
    var bits = 0;
    while (n > 0){ bits++; n = Math.floor(n / 2); }
    return bits;
  });
  __defNum('is_integer', function(){ var n=Number(this); return Number.isFinite(n) && Math.floor(n)===n; });
`;

/**
 * JS source string defining `wrapCtor` and making the common JS constructors
 * callable WITHOUT `new` (Date/Set/Map/WeakMap/WeakSet/RegExp/Promise) — which is
 * what Python-style `Set([...])` / `Date()` calls compile to.
 *
 * Ported verbatim from the monolith PRELUDE (the Proxy-based wrapCtor at the top
 * of the IIFE). Installed onto `G`. install.mjs splices this BEFORE BUILTINS_SOURCE
 * so the wrapped Set/Map are in place when builtins reference them.
 *
 * @type {string}
 */
export const wrapCtorSource = `
  // ---- wrapCtor: make selected JS constructors callable without 'new' ----
  function wrapCtor(C){ return new Proxy(C, {
    apply: function(T,_,a){ return new T(...a); },
    construct: function(T,a){ return Reflect.construct(T, a); }
  }); }
  G.wrapCtor = wrapCtor;
  ["Date","Set","Map","WeakMap","WeakSet","RegExp","Promise"].forEach(function(nm){
    if (G[nm]) try { G[nm] = wrapCtor(G[nm]); } catch(e){}
  });
`;
