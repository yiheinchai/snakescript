/**
 * [M-stdlib] typing shim
 *
 * A no-op namespace: List/Dict/Optional/Any/etc. resolve to identity-ish
 * helpers so that type annotations and subscripting (List[int]) are harmless
 * at runtime. Nothing here affects emitted output — these are erased semantics.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

// Names that should be importable via `from typing import ...`.
const TYPING_NAMES = [
  'List', 'Dict', 'Tuple', 'Set', 'FrozenSet', 'Optional', 'Union',
  'Any', 'Callable', 'Iterable', 'Iterator', 'Mapping', 'Sequence',
  'Type', 'TypeVar', 'Generic', 'NamedTuple', 'TypedDict', 'Protocol',
  'Final', 'ClassVar', 'Annotated', 'Literal', 'NoReturn', 'cast',
  'overload', 'TYPE_CHECKING', 'get_type_hints', 'NewType',
];

/**
 * Build the live (Node-testable) typing namespace.
 * Every generic is subscriptable (List[int]) and callable (cast(t, x) -> x).
 * @param {object} _kernel runtime kernel (unused; typing has no semantics)
 * @returns {object} the typing namespace
 */
function factory(_kernel) {
  // A generic alias is an object you can subscript with [] (we model subscript
  // in 'js' mode as plain member/Subscript access returning identity) and call.
  const generic = (name) => {
    const g = function () { return undefined; };
    g.__name__ = name;
    // Allow Generic[T] style access to anything -> returns the alias itself.
    return new Proxy(g, {
      get(target, prop) {
        if (prop in target) return target[prop];
        return g; // List[int] -> alias-ish, harmless
      },
      apply() { return undefined; },
    });
  };

  const ns = {};
  for (const n of TYPING_NAMES) ns[n] = generic(n);

  // A handful need concrete identity behavior.
  ns.Any = generic('Any');
  ns.TYPE_CHECKING = false;
  ns.cast = (_t, x) => x;                 // cast(T, x) -> x
  ns.TypeVar = (name) => name;            // TypeVar('T') -> 'T'
  ns.NewType = (name, _t) => ((x) => x);  // NewType('X', int) -> identity ctor
  ns.get_type_hints = () => ({});
  ns.overload = (fn) => fn;
  return ns;
}

// PRELUDE fragment: define __ss_typing on G with the same no-op semantics.
const SOURCE = `
(function(){
  var generic = function(name){
    var g = function(){ return undefined; };
    g.__name__ = name;
    return new Proxy(g, {
      get: function(t, p){ if (p in t) return t[p]; return g; },
      apply: function(){ return undefined; }
    });
  };
  var ns = {};
  var names = ${JSON.stringify(TYPING_NAMES)};
  for (var i=0;i<names.length;i++){ ns[names[i]] = generic(names[i]); }
  ns.TYPE_CHECKING = false;
  ns.cast = function(_t, x){ return x; };
  ns.TypeVar = function(name){ return name; };
  ns.NewType = function(name, _t){ return function(x){ return x; }; };
  ns.get_type_hints = function(){ return {}; };
  ns.overload = function(fn){ return fn; };
  G.__ss_typing = ns;
})();
`;

export default {
  name: 'typing',
  all: TYPING_NAMES,
  factory,
  SOURCE,
};
