/**
 * [M-stdlib] json shim
 *
 * dumps/loads delegating to native JSON. Uses kernel.repr only as a fallback
 * for values JSON can't represent (e.g. Set, which Python json can't either,
 * but we degrade gracefully by converting Set -> Array first).
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const JSON_NAMES = ['dumps', 'loads'];

/**
 * Live json namespace (Node-testable).
 * @param {object} kernel runtime kernel (for repr fallback)
 * @returns {object} json namespace
 */
function factory(kernel) {
  // Convert Python-ish values into something JSON.stringify handles like Python.
  const normalize = (v) => {
    if (v === undefined) return null;             // Python has no undefined; treat as null
    if (v instanceof Set) return Array.from(v);   // sets -> arrays (best effort)
    if (v instanceof Map) { const o = {}; for (const [k, val] of v) o[k] = val; return o; }
    return v;
  };
  const dumps = (obj, opts) => {
    const indent = opts && (opts.indent !== undefined) ? opts.indent : undefined;
    const replacer = (_k, val) => normalize(val);
    try {
      return JSON.stringify(normalize(obj), replacer, indent);
    } catch (e) {
      // Last-ditch: use kernel.repr if available (keeps shim DRY over kernel).
      if (kernel && kernel.repr) return kernel.repr(obj);
      throw e;
    }
  };
  const loads = (s) => JSON.parse(s);
  return { dumps, loads };
}

const SOURCE = `
(function(){
  var normalize = function(v){
    if(v===undefined) return null;
    if(v instanceof Set) return Array.from(v);
    if(v instanceof Map){ var o={}; v.forEach(function(val,k){ o[k]=val; }); return o; }
    return v;
  };
  G.__ss_json = {
    dumps: function(obj, opts){
      var indent = (opts && opts.indent!==undefined) ? opts.indent : undefined;
      var replacer = function(_k, val){ return normalize(val); };
      try { return JSON.stringify(normalize(obj), replacer, indent); }
      catch(e){ if(G.__repr) return G.__repr(obj); throw e; }
    },
    loads: function(s){ return JSON.parse(s); }
  };
})();
`;

export default {
  name: 'json',
  all: JSON_NAMES,
  factory,
  SOURCE,
};
