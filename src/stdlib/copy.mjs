/**
 * [M-stdlib] copy shim
 *
 * Maps Python's `copy` module: copy() shallow clone, deepcopy() recursive clone.
 * Primitives pass through; Date is cloned by value; arrays via slice/recursion;
 * plain objects via own-key copy/recursion.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const COPY_NAMES = ['copy', 'deepcopy'];

/**
 * Live copy namespace (Node-testable). Pure-JS; kernel unused.
 * @param {object} _kernel runtime kernel (unused)
 * @returns {object} copy namespace
 */
function factory(_kernel) {
  const shallow = (x) => {
    if (x === null || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.slice();
    if (x instanceof Date) return new Date(x.getTime());
    return Object.assign({}, x);
  };
  const deep = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Date) return new Date(v.getTime());
    if (Array.isArray(v)) return v.map(deep);
    const o = {};
    for (const k in v) { if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = deep(v[k]); }
    return o;
  };
  return { copy: shallow, deepcopy: deep };
}

const SOURCE = `
(function(){
  var shallow = function(x){
    if (x === null || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.slice();
    if (x instanceof Date) return new Date(x.getTime());
    return Object.assign({}, x);
  };
  var deep = function(v){
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Date) return new Date(v.getTime());
    if (Array.isArray(v)){ var a=[]; for(var i=0;i<v.length;i++) a.push(deep(v[i])); return a; }
    var o={}; for(var k in v){ if(Object.prototype.hasOwnProperty.call(v,k)) o[k]=deep(v[k]); } return o;
  };
  G.__ss_copy = { copy: shallow, deepcopy: deep };
})();
`;

export default {
  name: 'copy',
  all: COPY_NAMES,
  factory,
  SOURCE,
};
