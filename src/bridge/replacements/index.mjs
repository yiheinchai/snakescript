// src/bridge/replacements/index.mjs
//
// [M-bridge-replacement] Aggregator for hand-written JS replacements of
// C-extension / numeric Python packages. Each replacement is a descriptor of
// the same shape as the stdlib shims ({name, aliases?, all, factory, SOURCE}),
// registered through the import-bridge registry via the `cextLoader` convention
// (case (3): C-binding packages map to a pure-JS replacement module).
//
// Adding a new replacement library is a data edit: write `src/bridge/
// replacements/<lib>.mjs` exporting the descriptor, then add it to REPLACEMENTS
// below. No parser/codegen change is ever required.

import numpy from './numpy.mjs';
import requests from './requests.mjs';

/**
 * Map of replacement-package name -> descriptor.
 * @type {Record<string, {name:string, aliases?:string[], all:string[], factory:Function, SOURCE:string}>}
 */
export const REPLACEMENTS = {
  numpy,
  requests,
};

/**
 * Register every replacement on the given live registry using the cextLoader
 * convention. Registers the canonical name and every alias (e.g. numpy + np).
 *
 * The registry is expected to expose `register(name, factory)` and
 * `registerAlias(pyName, target)` per the M-bridge contract. The factory passed
 * to the registry is the descriptor's `factory` bound through whatever kernel
 * the registry chooses to hand back; here we register a thunk that calls
 * `factory(registry.kernel)` lazily so namespaces are memoized by the registry.
 *
 * @param {{register:Function, registerAlias?:Function, kernel?:object}} registry
 */
export function registerReplacements(registry) {
  if (!registry || typeof registry.register !== 'function') {
    throw new TypeError('registerReplacements: registry with register() required');
  }
  for (const desc of Object.values(REPLACEMENTS)) {
    // cextLoader convention: register canonical name to a lazy namespace builder.
    registry.register(desc.name, () => desc.factory(registry.kernel));
    if (Array.isArray(desc.aliases) && typeof registry.registerAlias === 'function') {
      for (const alias of desc.aliases) registry.registerAlias(alias, desc.name);
    }
  }
  return registry;
}

/**
 * Concatenate the runtime SOURCE fragments for the requested replacement names
 * (and their aliases), for usage-driven PRELUDE assembly. Unknown names are
 * silently skipped. Each fragment is emitted at most once.
 *
 * @param {string[]} names - imported module names (e.g. ['numpy'] or ['np']).
 * @returns {string} concatenated JS source.
 */
export function sourceFor(names) {
  const wanted = Array.isArray(names) ? names : [names];
  // Build a name/alias -> descriptor lookup.
  const byName = new Map();
  for (const desc of Object.values(REPLACEMENTS)) {
    byName.set(desc.name, desc);
    for (const a of desc.aliases || []) byName.set(a, desc);
  }
  const seen = new Set();
  const out = [];
  for (const n of wanted) {
    const desc = byName.get(n);
    if (desc && !seen.has(desc.name)) {
      seen.add(desc.name);
      out.push(desc.SOURCE);
      // cext registration bridge. Two replacement styles coexist:
      //  - self-registering (numpy): SOURCE itself calls registerModule(...) /
      //    __ss_registry.register(...) to wire its name into the bridge table.
      //  - "global" style (requests): SOURCE only installs G.__cext_<name> and
      //    relies on the integrator to register it.
      // For a global-style replacement, `import <name>` resolves via cextLoader,
      // which looks up the reserved '__cext__:<name>' table key. We therefore
      // emit a guarded registerModule under that key. Skip any SOURCE that
      // already performs its own registration so self-registering replacements
      // (numpy) keep byte-identical fragments and are never double-registered.
      const selfRegisters = /register(Module)?\s*\(/.test(desc.SOURCE);
      if (!selfRegisters) {
        const g = `globalThis.__cext_${desc.name}`;
        out.push(
          `if (typeof registerModule === 'function' && typeof ${g} !== 'undefined') {` +
          ` registerModule(${JSON.stringify('__cext__:' + desc.name)}, function(){ return ${g}; }); }`
        );
      }
    }
  }
  return out.join('\n');
}

export default { REPLACEMENTS, registerReplacements, sourceFor };
