// =====================================================================
// src/index.mjs — public entry / composition root for snakescript.
//
// Wires the independently-built pipeline modules into the public API the
// browser bundle and Node consumers use: transpile / compile / run /
// _autoboot + version + SnakeSyntaxError, plus the bridge extension surface
// registerModule / registerAlias.
//
// This module is ESM and is the bundler's entry point: build/bundle.mjs walks
// its static import graph, strips import/export, and concatenates everything
// into the single browser-loadable src/snakescript.js.
//
// Pipeline (per-program):
//   transpile(src, opts) = generate(parse(tokenize(src)),
//                                   { ...opts, lowerImport })
//   compile(src, opts)   = assemblePrelude(shimSourcesFor(importPrePass(ast)))
//                          + "\n" + transpile(src, opts)
//   run / _autoboot      = ported verbatim from the monolith.
//
// Default semantics is 'js' (Tier-0), so existing tests + the Omnimed demo
// transpile byte-identically; imports in a zero-import program never reach the
// lowering hook, so BASE_PRELUDE (=== monolith PRELUDE) is used unchanged.
// =====================================================================

import { SnakeSyntaxError } from './errors.mjs';
import { NT, is } from './parser/ast.mjs';
import { tokenize } from './lexer/index.mjs';
import { parse } from './parser/index.mjs';
import { generate } from './codegen/index.mjs';
import { lowerImport } from './codegen/imports.mjs';
import { assemblePrelude, BASE_PRELUDE } from './runtime/install.mjs';
import { makeRegistry, REGISTRY_SOURCE } from './bridge/registry.mjs';
import { LOADERS_SOURCE } from './bridge/loaders.mjs';
import * as Stdlib from './stdlib/index.mjs';
import * as Replacements from './bridge/replacements/index.mjs';

const VERSION = '0.1.0';

// ---- bridge registry (Node-side live registry; PRELUDE side is REGISTRY_SOURCE) ----
const registry = makeRegistry();
Stdlib.registerAll(registry);
Replacements.registerReplacements(registry);

/**
 * Public extension surface: register a Python module name -> JS factory, or a
 * Python name -> JS-global alias. Mirrors the PRELUDE registerModule/registerAlias.
 */
function registerModule(name, factory) { registry.register(name, factory); }
function registerAlias(pyName, jsGlobalName) { registry.registerAlias(pyName, jsGlobalName); }

/**
 * Walk an AST's top-level Import / ImportFrom nodes, returning the set of
 * module names that were imported (top package component for dotted imports).
 * Used to drive usage-driven PRELUDE assembly so only imported shims are inlined.
 */
function importPrePass(ast) {
  const names = [];
  for (const s of (ast && ast.body) || []) {
    if (is(s, NT.Import)) {
      for (const n of s.names) {
        const mod = String(n.module || '');
        names.push(mod);
        const dot = mod.indexOf('.');
        if (dot !== -1) names.push(mod.slice(0, dot));
        if (n.alias) names.push(n.alias);
      }
    } else if (is(s, NT.ImportFrom)) {
      if (s.module) names.push(s.module);
    }
  }
  return names;
}

/**
 * The runtime source fragments needed for a given set of imported module names.
 *
 * For any program that imports at least one module, the emitted code calls the
 * runtime bridge entry point (`__import`). That entry point — plus the loader
 * precedence chain and the `registerModule`/`registerAlias` surface that the
 * stdlib/replacement SOURCE fragments call into — lives in REGISTRY_SOURCE and
 * LOADERS_SOURCE. These MUST be spliced into the prelude (in this order: registry
 * defines `__import`/`registerModule`, loaders populate `__ssLoaders`, then the
 * per-module shim fragments register themselves) before any shim SOURCE runs,
 * otherwise the emitted `__import(...)` throws `__import is not defined`.
 *
 * Tree-shaking is preserved: only the SOURCE of modules actually imported is
 * appended after the (small, fixed) registry + loaders fragments.
 */
function shimSourcesFor(importedNames) {
  const frags = [REGISTRY_SOURCE, LOADERS_SOURCE];
  const std = Stdlib.sourceFor(importedNames);
  if (std) frags.push(std);
  const rep = Replacements.sourceFor(importedNames);
  if (rep) frags.push(rep);
  return frags;
}

/**
 * Transpile snakescript source to JS (no PRELUDE). Byte-identical to the
 * monolith in default 'js' mode; imports are lowered through lowerImport.
 *
 * @param {string} src
 * @param {object} [opts]
 * @returns {string}
 */
function transpile(src, opts) {
  const tokens = tokenize(src);
  const ast = parse(tokens);
  const o = Object.assign({}, opts, { lowerImport });
  return generate(ast, o);
}

/**
 * Compile = assembled PRELUDE + "\n" + transpiled JS. For a zero-import program
 * assemblePrelude([]) === BASE_PRELUDE (byte-identical to the monolith PRELUDE).
 *
 * @param {string} src
 * @param {object} [opts]
 * @returns {string}
 */
function compile(src, opts) {
  const tokens = tokenize(src);
  const ast = parse(tokens);
  const o = Object.assign({}, opts, { lowerImport });
  const js = generate(ast, o);
  const imported = importPrePass(ast);
  const prelude = imported.length ? assemblePrelude(shimSourcesFor(imported)) : BASE_PRELUDE;
  return prelude + '\n' + js;
}

/**
 * Compile and indirect-eval at global scope (ported from the monolith).
 */
function run(src, opts) {
  const js = compile(src, opts);
  const geval = eval; // indirect eval -> global scope
  try {
    geval(js);
  } catch (e) {
    console.error('snakescript run error:', e);
    throw e;
  }
}

/**
 * Auto-boot: find and run <script type="text/python"> (and aliases).
 *
 * Deferred to DOMContentLoaded when the document is still parsing, so the
 * Python <script> blocks that follow the loader tag are present in the DOM
 * before we query for them. (Running synchronously at parse time would find
 * zero blocks and silently no-op — the cause of the modular-refactor browser
 * regression.) Supports inline blocks and external `src=` blocks (fetched),
 * executed in document order.
 */
function _autoboot() {
  if (typeof document === 'undefined') return;
  const exec = async () => {
    const nodes = document.querySelectorAll(
      'script[type="text/python"], script[type="text/snakescript"], script[type="application/python"]'
    );
    for (const node of nodes) {
      try {
        let code;
        if (node.src) {
          const res = await fetch(node.src);
          code = await res.text();
        } else {
          code = node.textContent;
        }
        run(code, { filename: node.src || 'inline' });
      } catch (e) {
        console.error('snakescript autoboot error:', e);
      }
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', exec);
  } else {
    exec();
  }
}

// PRELUDE exposed on the API is the zero-shim base (matches the monolith's
// fixed PRELUDE field; compile() assembles per-program as needed).
const PRELUDE = BASE_PRELUDE;

const api = {
  transpile,
  compile,
  run,
  PRELUDE,
  SnakeSyntaxError,
  version: VERSION,
  _autoboot,
  registerModule,
  registerAlias,
};

// Browser bootstrap (side effect on import). Native ESM loads this module via
// <script type="module">, which is deferred — so the DOM, including the
// <script type="text/python"> blocks, is fully parsed before this runs. We
// expose the API globally and auto-run those blocks, matching what the old
// bundler's UMD wrapper used to do. No-op under Node.
if (typeof window !== 'undefined') {
  window.snakescript = api;
  if (typeof document !== 'undefined') _autoboot();
}

export {
  transpile,
  compile,
  run,
  PRELUDE,
  SnakeSyntaxError,
  VERSION,
  _autoboot,
  registerModule,
  registerAlias,
};
export default api;
