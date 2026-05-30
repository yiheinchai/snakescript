// src/bridge/registry.mjs
// [M-bridge] Import / library-bridge registry.
//
// This is the single mechanism behind the emitted `__import(name)` call. It
// replaces the monolith's unconditional "strip import to no-op" with a
// table-driven resolver whose DEFAULT FALLBACK for an unregistered module is a
// tolerant no-op namespace Proxy. That fallback EXACTLY reproduces today's
// strip-to-no-op semantics: an unused `import x` is harmless, and
// `from m import a, b` binds names `a`/`b` to no-op callables that may never be
// called. Any module that *is* registered now actually resolves.
//
// Two faces of every behavior in this file:
//   - live ESM exports (makeRegistry, makeNoopNamespace) for Node unit tests;
//   - REGISTRY_SOURCE, a JS source fragment the bundler inlines into the
//     PRELUDE so `__import` / registerModule / registerAlias exist at runtime
//     in the browser / indirect-eval scope.
//
// Imports M-contract runtime-names only (for the emitted `__import` name). The
// kernel attribute-accesses every namespace uniformly, so there is no kernel
// dependency here.

import { RT } from '../codegen/runtime-names.mjs';

/**
 * Build a no-op namespace Proxy that mimics the old strip-to-no-op behavior.
 *
 * Every property read returns another no-op namespace (so `pkg.a.b.c` is safe),
 * which is itself callable and returns `undefined` (so `pkg.foo()` is harmless).
 * Destructured names (`from m import a, b`) therefore bind to callable no-ops.
 *
 * @returns {any} a Proxy that is callable, deeply chainable, and JSON-quiet.
 */
export function makeNoopNamespace() {
  const noop = function () { return undefined; };
  const handler = {
    get(_t, prop) {
      // Keep a few well-known interrogations honest so the object behaves like
      // an empty-ish module rather than throwing in surprising places.
      if (prop === Symbol.toPrimitive) return () => undefined;
      if (prop === Symbol.iterator) return undefined; // not iterable
      if (prop === 'then') return undefined;          // not a thenable
      if (prop === '__all__') return [];              // from m import * -> nothing
      if (prop === 'toJSON') return () => undefined;  // JSON-quiet like strip
      // Any other attribute is itself a no-op namespace (chainable + callable).
      return makeNoopNamespace();
    },
    apply() { return undefined; },         // calling the namespace is a no-op
    construct() { return makeNoopNamespace(); }, // new pkg() is harmless too
    has() { return true; },                // `'x' in pkg` -> truthy/tolerant
  };
  return new Proxy(noop, handler);
}

/**
 * Create a live registry instance for Node tests / programmatic use.
 *
 * Resolution is lazy and memoized: a registered factory is invoked at most once
 * (the first resolve), and the resulting namespace object is cached. Aliases map
 * a Python import name to an existing JS global name (e.g. numpy -> globalThis.np).
 *
 * @returns {{register:Function, registerAlias:Function, resolve:Function, __import:Function, _table:Map, _aliases:Map, _cache:Map}}
 */
export function makeRegistry() {
  const table = new Map();    // name -> factory()  => namespace
  const aliases = new Map();  // pyName -> jsGlobalName
  const cache = new Map();    // name -> resolved namespace (memoized)

  /**
   * Register a module factory. `factory()` is called lazily on first resolve
   * and must return the namespace object.
   * @param {string} name Python module name (e.g. 'math', 'foo').
   * @param {() => any} factory zero-arg factory returning the namespace.
   */
  function register(name, factory) {
    table.set(name, factory);
    cache.delete(name); // re-registration invalidates any memoized value
    return register;    // chainable
  }

  /**
   * Map a Python import name to an existing JS global / UMD library name.
   * On resolve, `globalThis[jsGlobalName]` is returned if present.
   * @param {string} pyName e.g. 'numpy'
   * @param {string} jsGlobalName e.g. 'np'
   */
  function registerAlias(pyName, jsGlobalName) {
    aliases.set(pyName, jsGlobalName);
    cache.delete(pyName);
    return registerAlias;
  }

  /**
   * Resolve a module name to its namespace, memoized.
   * Precedence: explicit registered factory -> alias to JS global ->
   * tolerant no-op Proxy fallback (== today's strip).
   * @param {string} name
   * @returns {any} the resolved namespace (never throws for unknown names).
   */
  function resolve(name) {
    if (cache.has(name)) return cache.get(name);

    let ns;
    if (table.has(name)) {
      ns = table.get(name)();
    } else if (aliases.has(name)) {
      const g = (typeof globalThis !== 'undefined') ? globalThis : {};
      ns = g[aliases.get(name)];
      if (ns == null) ns = makeNoopNamespace(); // alias target absent -> tolerant
    } else {
      ns = makeNoopNamespace(); // unknown module -> strip-equivalent no-op
    }

    cache.set(name, ns);
    return ns;
  }

  // The emitted-name entry point: `__import(name)` === resolve(name).
  const __import = (name) => resolve(name);

  return { register, registerAlias, resolve, __import, _table: table, _aliases: aliases, _cache: cache };
}

/**
 * REGISTRY_SOURCE — runtime JS fragment inlined into the PRELUDE.
 *
 * Defines, on `G` (the install closure's `globalThis` alias):
 *   - an internal registry (table + aliases + memo cache);
 *   - `G[RT.import_]` (i.e. `__import(name)`), the emitted entry point;
 *   - `G.registerModule(name, factory)` and `G.registerAlias(py, js)`, the
 *     public extension surface (also re-exported onto the snakescript object by
 *     integration).
 *
 * The no-op Proxy fallback here is byte-for-byte the same behavior as the live
 * `makeNoopNamespace` above, so Node tests and the browser agree.
 *
 * The install.mjs assembler is expected to splice this BEFORE the closing IIFE,
 * after the kernel/builtins, and loaders.mjs (LOADERS_SOURCE) wires its
 * precedence chain into the same `__ssLoaders` array that `__import` consults.
 */
export const REGISTRY_SOURCE = `
// ---- import / library bridge registry -------------------------------------
(function(){
  if (G.${RT.import_}) return; // idempotent within the guarded installer

  var __ssTable   = (G.__ssTable   = G.__ssTable   || {}); // name -> factory
  var __ssAliases = (G.__ssAliases = G.__ssAliases || {}); // pyName -> jsGlobalName
  var __ssCache   = (G.__ssCache   = G.__ssCache   || {}); // name -> namespace (memoized)
  // Loader precedence chain; loaders.mjs (LOADERS_SOURCE) populates this. Each
  // loader is (name, ctx) -> namespace|undefined. If empty, __import falls back
  // to the registered table/alias and finally the no-op Proxy below.
  var __ssLoaders = (G.__ssLoaders = G.__ssLoaders || []);

  function __ssNoopNamespace(){
    var noop = function(){ return undefined; };
    return new Proxy(noop, {
      get: function(_t, prop){
        if (prop === Symbol.toPrimitive) return function(){ return undefined; };
        if (prop === Symbol.iterator) return undefined;
        if (prop === 'then') return undefined;
        if (prop === '__all__') return [];
        if (prop === 'toJSON') return function(){ return undefined; };
        return __ssNoopNamespace();
      },
      apply: function(){ return undefined; },
      construct: function(){ return __ssNoopNamespace(); },
      has: function(){ return true; }
    });
  }
  G.__ssNoopNamespace = __ssNoopNamespace;

  // Public extension surface ------------------------------------------------
  G.registerModule = function(name, factory){
    __ssTable[name] = factory;
    delete __ssCache[name];
    return G.registerModule;
  };
  G.registerAlias = function(pyName, jsGlobalName){
    __ssAliases[pyName] = jsGlobalName;
    delete __ssCache[pyName];
    return G.registerAlias;
  };

  // The emitted entry point: const math = __import('math');
  G.${RT.import_} = function(name){
    if (Object.prototype.hasOwnProperty.call(__ssCache, name)) return __ssCache[name];

    var ns;
    // 1) loader precedence chain (shim -> global -> cext -> url), lazy.
    var ctx = { table: __ssTable, aliases: __ssAliases, noop: __ssNoopNamespace, G: G };
    for (var i = 0; i < __ssLoaders.length; i++) {
      try {
        var got = __ssLoaders[i](name, ctx);
        if (got !== undefined) { ns = got; break; }
      } catch (e) { /* a loader failure must never break resolution */ }
    }
    // 2) explicit registered factory.
    if (ns === undefined && Object.prototype.hasOwnProperty.call(__ssTable, name)) {
      ns = __ssTable[name]();
    }
    // 3) alias to an existing JS global / UMD lib.
    if (ns === undefined && Object.prototype.hasOwnProperty.call(__ssAliases, name)) {
      ns = G[__ssAliases[name]];
      if (ns == null) ns = __ssNoopNamespace();
    }
    // 4) DEFAULT FALLBACK == today's strip: tolerant no-op Proxy.
    if (ns === undefined) ns = __ssNoopNamespace();

    __ssCache[name] = ns;
    return ns;
  };
})();
`;
