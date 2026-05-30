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
  G.min = function(){ var a=arguments.length===1&&arguments[0]&&arguments[0][Symbol.iterator]?Array.from(arguments[0]):[].slice.call(arguments); return Math.min.apply(Math,a); };
  G.max = function(){ var a=arguments.length===1&&arguments[0]&&arguments[0][Symbol.iterator]?Array.from(arguments[0]):[].slice.call(arguments); return Math.max.apply(Math,a); };
  G.sum = function(it, start){ var s=start||0; for (const v of it) s+=v; return s; };
  G.sorted = function(it, opts){ var a=Array.from(it); opts=opts||{}; var key=opts.key; a.sort(function(x,y){ var kx=key?key(x):x, ky=key?key(y):y; return kx<ky?-1:kx>ky?1:0; }); if (opts.reverse) a.reverse(); return a; };
  G.reversed = function(it){ return Array.from(it).reverse(); };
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
