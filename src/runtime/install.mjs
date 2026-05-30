/*
 * src/runtime/install.mjs — [M-runtime-builtins] PORT of the install IIFE + guard.
 *
 * Assembles the runtime PRELUDE that the bundler inlines into src/snakescript.js
 * and that compile()/run() prepend to transpiled output. The PRELUDE is a single
 * self-guarding IIFE that installs the Python runtime onto globalThis exactly
 * once (`__ssInstalled` guard), reproducing the monolith's PRELUDE.
 *
 * Monolith PRELUDE shape (src/snakescript.js, the `const PRELUDE = ...` block):
 *   (function(){
 *     if (globalThis.__ssInstalled) return;
 *     globalThis.__ssInstalled = true;
 *     var G = globalThis;
 *     G.__lastexc = undefined;
 *     <wrapCtor + wrapped Date/Set/Map/...>     // from builtins.wrapCtorSource
 *     <print/len/range/.../list/dict/tuple/set> // from builtins.BUILTINS_SOURCE
 *     <__in/__index/__slice/__matmul/mkexc/...> // from kernel.KERNEL_SOURCE
 *   })();
 *
 * The kernel (runtime/kernel.mjs) owns the low-level helpers + exception ctors
 * (KERNEL_SOURCE); builtins.mjs owns the user-facing builtins + wrapCtor. This
 * module owns ONLY the IIFE shell, the `__ssInstalled` guard, and the `var G` /
 * `G.__lastexc` preamble — i.e. the parts that are not anyone else's domain — and
 * the order in which the fragments are spliced.
 *
 * BASE_PRELUDE is the zero-shim installer; it must be byte-equivalent to the
 * monolith PRELUDE for the default compile() path (validated by the golden
 * snapshot test at integration). assemblePrelude() reuses the exact same base and
 * only APPENDS extra source fragments before the IIFE closes — so
 * assemblePrelude([]) === BASE_PRELUDE by construction.
 *
 * This module does NOT import stdlib or the bridge; it only splices opaque source
 * strings it is handed (the import pre-pass / integration layer decides which
 * registry + stdlib shim fragments to pass).
 */

import { RT } from "../codegen/runtime-names.mjs";
import { KERNEL_SOURCE, exceptionNames } from "./kernel.mjs";
import { BUILTINS_SOURCE, wrapCtorSource } from "./builtins.mjs";

// Closing of the guarded IIFE. Kept as a private constant so BASE_PRELUDE and
// assemblePrelude() share one body and splice point.
const __CLOSE = "})();\n";

/*
 * The guarded installer body — everything from the IIFE open up to (but not
 * including) __CLOSE, with no extra shim fragments.
 *
 * Preamble (`var G` / `G.__lastexc`) and fragment ORDER reproduce the monolith:
 * wrapCtor first (so wrapped Set/Map exist), then the user builtins, then the
 * kernel helpers + exceptions. The leading newline matches the monolith template
 * literal which began with a newline after the backtick.
 */
const __PRELUDE_BODY = `
(function(){
  if (globalThis.${RT.ssInstalled}) return;
  globalThis.${RT.ssInstalled} = true;
  var G = globalThis;
  G.${RT.lastexc} = undefined;
${wrapCtorSource}
${BUILTINS_SOURCE}
${KERNEL_SOURCE}
`;

/**
 * BASE_PRELUDE — kernel + wrapCtor + builtins, guarded by __ssInstalled.
 * The zero-shim (default) installer; targeted to be byte-equivalent to the
 * monolith PRELUDE so the golden snapshot passes for compile('').
 * @type {string}
 */
export const BASE_PRELUDE = __PRELUDE_BODY + __CLOSE;

/**
 * Build a PRELUDE that additionally installs the given runtime fragments — e.g.
 * the bridge REGISTRY_SOURCE followed by the SOURCE fragments of only the stdlib
 * shims that were actually imported. Fragments are spliced in order INSIDE the
 * same guarded IIFE, just before it closes, so they execute with the same `G`
 * binding and after the kernel/builtins are installed.
 *
 * Passing an empty array reproduces BASE_PRELUDE exactly.
 *
 * @param {string[]} [requiredShimSources=[]] JS source-string fragments to append.
 * @returns {string} the assembled, self-guarding PRELUDE.
 */
export function assemblePrelude(requiredShimSources = []) {
  if (!Array.isArray(requiredShimSources) || requiredShimSources.length === 0) {
    return BASE_PRELUDE;
  }
  const extra = requiredShimSources
    .filter((s) => typeof s === "string" && s.length > 0)
    .join("\n");
  if (extra.length === 0) return BASE_PRELUDE;
  return __PRELUDE_BODY + extra + "\n" + __CLOSE;
}

// Re-export the emitted exception names so integration/tests can assert the
// kernel installed all of them (one-stop runtime introspection).
export { exceptionNames };
