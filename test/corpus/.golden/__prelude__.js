
(function(){
  if (globalThis.__ssInstalled) return;
  globalThis.__ssInstalled = true;
  var G = globalThis;
  G.__lastexc = undefined;
  function wrapCtor(C){ return new Proxy(C, {
    apply: function(T,_,a){ return new T(...a); },
    construct: function(T,a){ return Reflect.construct(T, a); }
  }); }
  ["Date","Set","Map","WeakMap","WeakSet","RegExp","Promise"].forEach(function(nm){
    if (G[nm]) try { G[nm] = wrapCtor(G[nm]); } catch(e){}
  });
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
  G.__in = function(x, c){
    if (c==null) return false;
    if (typeof c==="string") return c.indexOf(x) !== -1;
    if (Array.isArray(c)) return c.indexOf(x) !== -1;
    if (c instanceof Set || c instanceof Map) return c.has(x);
    return Object.prototype.hasOwnProperty.call(c, x);
  };
  G.__index = function(o, i){ if (typeof o==="string"||Array.isArray(o)) return o.at(i); return o[i]; };
  G.__slice = function(o, lo, hi, st){
    var isStr = typeof o === "string";
    var arr = isStr ? o : o;
    if (st===undefined || st===null || st===1){ var r=o.slice(lo===undefined?0:lo, hi===undefined?undefined:hi); return r; }
    var n=o.length; st=st||1;
    var result=[];
    var start, stop;
    if (st>0){ start=lo===undefined?0:(lo<0?Math.max(n+lo,0):lo); stop=hi===undefined?n:(hi<0?n+hi:Math.min(hi,n)); for(var i=start;i<stop;i+=st) result.push(o[i]); }
    else { start=lo===undefined?n-1:(lo<0?n+lo:Math.min(lo,n-1)); stop=hi===undefined?-1:(hi<0?n+hi:hi); for(var i=start;i>stop;i+=st) result.push(o[i]); }
    return isStr?result.join(""):result;
  };
  G.__matmul = function(a,b){ throw new Error("@ operator not supported"); };
  function mkexc(name, msg){ var e=new Error(msg); e.name=name; e.__pytype=name; return e; }
  G.__mkexc = mkexc;
  ["Exception","ValueError","KeyError","TypeError","RuntimeError","IndexError",
   "AttributeError","ZeroDivisionError","StopIteration","NotImplementedError","AssertionError"]
   .forEach(function(nm){ G[nm] = function(m){ return mkexc(nm, m); }; G[nm].__excName = nm; });
  G.__isexc = function(e, T){
    if (T===G.Exception || T===Error) return true;
    if (T && T.__excName) return e && (e.name===T.__excName || e.__pytype===T.__excName);
    try { return e instanceof T; } catch(_){ return false; }
  };
})();

