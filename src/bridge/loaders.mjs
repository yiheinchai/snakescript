// src/bridge/loaders.mjs
// [M-bridge] Provider adapters for the import registry.
//
// The registry's `__import(name)` consults a FIXED, lazy, memoized precedence
// chain of loaders before falling back to the no-op Proxy. This file defines
// that chain and its individual providers:
//
//   1. shimLoader   — in-bundle stdlib (math/random/json/re/datetime/...).
//                     Fed by M-stdlib's registrations into ctx.table; this
//                     loader simply surfaces an already-registered shim factory.
//   2. globalLoader — map a Python name to an existing JS global / UMD lib via
//                     an alias (e.g. numpy -> globalThis.np).
//   3. cextLoader   — C-binding packages (lxml, pydantic-core, numpy-lite) that
//                     resolve to a hand-written JS replacement registered under
//                     a reserved key; consumed by M-bridge-replacement.
//   4. urlLoader    — OPT-IN lazy CDN import(); restricted to PRE-WARMED /
//                     registered cases so we never inject async into the sync
//                     pipeline. By default it resolves nothing.
//   5. noopFallback — tolerant no-op namespace Proxy (== today's strip).
//
// As with registry.mjs, every behavior has a live ESM export (for Node tests)
// and a LOADERS_SOURCE string fragment that the bundler inlines so the same
// chain exists at runtime. Imports M-contract runtime-names only.

import { RT } from '../codegen/runtime-names.mjs';

// Reserved prefix under which cext (C-binding) replacements register themselves
// in the table, so cextLoader can distinguish them from ordinary shims.
const CEXT_PREFIX = '__cext__:';

/**
 * shimLoader — surface an in-bundle stdlib shim that M-stdlib registered into
 * the registry table. We do not BUILD shims here; we only resolve a factory the
 * stdlib registrations already placed in `ctx.table`.
 * @param {string} name module name
 * @param {{table:Object}} ctx resolution context
 * @returns {any|undefined} the shim namespace, or undefined to defer.
 */
export function shimLoader(name, ctx) {
  const table = ctx && ctx.table;
  if (table && Object.prototype.hasOwnProperty.call(table, name)) {
    return table[name]();
  }
  return undefined;
}

/**
 * globalLoader — map a Python import name to an existing JS global / UMD library
 * via a registered alias. Returns `globalThis[jsGlobalName]` if present.
 * @param {string} name module name
 * @param {{aliases:Object, G:Object}} ctx resolution context
 * @returns {any|undefined} the global library, or undefined to defer.
 */
export function globalLoader(name, ctx) {
  const aliases = ctx && ctx.aliases;
  if (aliases && Object.prototype.hasOwnProperty.call(aliases, name)) {
    const g = (ctx && ctx.G) || (typeof globalThis !== 'undefined' ? globalThis : {});
    const lib = g[aliases[name]];
    if (lib != null) return lib;
  }
  return undefined;
}

/**
 * cextLoader — resolve a C-binding package to its hand-written JS replacement.
 * Replacements register under the reserved `__cext__:<name>` key (see
 * M-bridge-replacement). This keeps them lazy and distinct from ordinary shims.
 * @param {string} name module name
 * @param {{table:Object}} ctx resolution context
 * @returns {any|undefined} the replacement namespace, or undefined to defer.
 */
export function cextLoader(name, ctx) {
  const table = ctx && ctx.table;
  const key = CEXT_PREFIX + name;
  if (table && Object.prototype.hasOwnProperty.call(table, key)) {
    return table[key]();
  }
  return undefined;
}

/**
 * urlLoader — OPT-IN lazy CDN provider. To keep the import pipeline fully
 * synchronous, this only returns a value for PRE-WARMED cases: a namespace that
 * was registered under the reserved `__url__:<name>` key (i.e. already fetched
 * and cached). Cold dynamic `import()` is intentionally NOT performed here. By
 * default it defers (returns undefined), preserving strip semantics.
 * @param {string} name module name
 * @param {{table:Object}} ctx resolution context
 * @returns {any|undefined}
 */
export function urlLoader(name, ctx) {
  const table = ctx && ctx.table;
  const key = '__url__:' + name;
  if (table && Object.prototype.hasOwnProperty.call(table, key)) {
    return table[key]();
  }
  return undefined;
}

/**
 * noopFallback — the tolerant no-op namespace, == today's strip-to-no-op.
 * Uses the context-provided factory when available so live tests and runtime
 * share one implementation.
 * @param {string} _name
 * @param {{noop?:Function}} ctx
 * @returns {any} a no-op namespace (never undefined; this terminates the chain).
 */
export function noopFallback(_name, ctx) {
  if (ctx && typeof ctx.noop === 'function') return ctx.noop();
  // Standalone fallback if no factory was provided (Node tests in isolation).
  const noop = function () { return undefined; };
  const handler = {
    get(_t, prop) {
      if (prop === '__all__') return [];
      if (prop === 'toJSON') return () => undefined;
      if (prop === Symbol.iterator || prop === 'then') return undefined;
      return noopFallback(_name, ctx);
    },
    apply() { return undefined; },
    construct() { return noopFallback(_name, ctx); },
    has() { return true; },
  };
  return new Proxy(noop, handler);
}

/**
 * The fixed precedence order. The registry walks these in sequence; the first
 * loader returning a non-undefined value wins. `noopFallback` is last and
 * always terminates the chain.
 */
export const LOADER_PRECEDENCE = [shimLoader, globalLoader, cextLoader, urlLoader, noopFallback];

/**
 * LOADERS_SOURCE — runtime JS fragment inlined into the PRELUDE.
 *
 * Populates `G.__ssLoaders` (the array `REGISTRY_SOURCE`'s `__import` walks)
 * with the precedence chain. Mirrors the live functions above. Note that the
 * runtime `__import` already appends its own no-op fallback as a final step, so
 * here we register only the four providers; we also push a noopFallback for
 * parity with the live LOADER_PRECEDENCE so behavior is identical either way.
 *
 * Expected to be spliced AFTER REGISTRY_SOURCE in the assembled PRELUDE.
 */
export const LOADERS_SOURCE = `
// ---- import bridge loaders (fixed precedence) -----------------------------
(function(){
  var loaders = (G.__ssLoaders = G.__ssLoaders || []);
  if (loaders.__ssInstalled) return;

  var CEXT_PREFIX = ${JSON.stringify(CEXT_PREFIX)};

  function shimLoader(name, ctx){
    var t = ctx && ctx.table;
    if (t && Object.prototype.hasOwnProperty.call(t, name)) return t[name]();
    return undefined;
  }
  function globalLoader(name, ctx){
    var a = ctx && ctx.aliases;
    if (a && Object.prototype.hasOwnProperty.call(a, name)) {
      var g = (ctx && ctx.G) || G;
      var lib = g[a[name]];
      if (lib != null) return lib;
    }
    return undefined;
  }
  function cextLoader(name, ctx){
    var t = ctx && ctx.table;
    var k = CEXT_PREFIX + name;
    if (t && Object.prototype.hasOwnProperty.call(t, k)) return t[k]();
    return undefined;
  }
  function urlLoader(name, ctx){
    var t = ctx && ctx.table;
    var k = '__url__:' + name;
    if (t && Object.prototype.hasOwnProperty.call(t, k)) return t[k]();
    return undefined;
  }
  function noopFallback(name, ctx){
    return (ctx && typeof ctx.noop === 'function') ? ctx.noop() : undefined;
  }

  loaders.push(shimLoader, globalLoader, cextLoader, urlLoader, noopFallback);
  loaders.__ssInstalled = true;

  // Expose for introspection / parity with live exports.
  G.__ssLoaderFns = { shimLoader: shimLoader, globalLoader: globalLoader,
                      cextLoader: cextLoader, urlLoader: urlLoader, noopFallback: noopFallback };
})();
`;

// Re-export the reserved cext prefix so M-bridge-replacement registers under
// the convention this loader recognizes.
export const CEXT_REGISTER_PREFIX = CEXT_PREFIX;

// Touch RT so the contract import is load-bearing (the emitted __import name is
// the one this chain ultimately backs).
void RT;
