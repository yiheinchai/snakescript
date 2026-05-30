// src/codegen/imports.mjs
//
// [M-codegen-imports] Codegen side of the library bridge.
//
// Lowers the Import / ImportFrom AST nodes produced by the parser into a single
// JS statement that resolves the requested module through the runtime import
// bridge (`__import`, sourced from M-contract RT.import_).
//
// This module is deliberately disjoint from the core code generator
// (src/codegen/index.mjs): it is a pure function with no internal state, no
// scope awareness and no dependency on the rest of codegen. Integration wires
// it into generate() via the optional `opts.lowerImport` injection hook, so the
// core generator never needs to know how imports are bound. When the hook is
// absent, the core generator falls back to its built-in (strip / no-op)
// behaviour, preserving the current zero-import output byte-for-byte.
//
// Emitted-name contract: the bridge entry point is RT.import_ (`__import`),
// taken from src/codegen/runtime-names.mjs so the name can never drift from the
// PRELUDE definition.
//
// Lowering rules (the full set this module is responsible for):
//
//   import math                         -> const math = __import('math');
//   import numpy as np                  -> const np = __import('numpy');
//   import a.b.c                        -> const a = __import('a.b.c');      // top package name bound
//   import a.b.c as p                   -> const p = __import('a.b.c');      // alias bound
//   from collections import a, b        -> const {a, b} = __import('collections');
//   from m import a as b                -> const {a: b} = __import('m');
//   from m import *                     -> Object.assign(globalThis, __import('m')); // shim's __all__ convention
//
// Backward-compat: this function only ever runs for genuine Import / ImportFrom
// nodes. Zero-import files never reach it, so they are completely unaffected.

import { NT, is } from '../parser/ast.mjs';
import { RT } from './runtime-names.mjs';

/**
 * The bridge entry-point name as it appears in emitted code (e.g. "__import").
 * Sourced from the shared runtime-name registry so it stays in lock-step with
 * the PRELUDE definition.
 * @type {string}
 */
const IMPORT_FN = RT.import_;

/**
 * Quote a module path as a single-quoted JS string literal.
 * Module paths are plain dotted identifiers (e.g. "a.b.c"); we still escape
 * defensively so a pathological name cannot break out of the literal.
 * @param {string} name
 * @returns {string}
 */
function strlit(name) {
  const escaped = String(name)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  return "'" + escaped + "'";
}

/**
 * For `import a.b.c`, the bound name (when no alias is given) is the *top*
 * package component, matching CPython semantics where `import a.b.c` binds `a`.
 * @param {string} module dotted module path, e.g. "os.path"
 * @returns {string} top-level component, e.g. "os"
 */
function topName(module) {
  const dot = String(module).indexOf('.');
  return dot === -1 ? String(module) : String(module).slice(0, dot);
}

/**
 * Lower a single `import ...` clause entry to `const <bind> = __import('<module>');`.
 * @param {{module:string, alias?:string|null}} entry
 * @returns {string}
 */
function lowerImportName(entry) {
  const bind = entry.alias != null ? entry.alias : topName(entry.module);
  return `const ${bind} = ${IMPORT_FN}(${strlit(entry.module)});`;
}

/**
 * Lower an Import node to one or more `const ... = __import(...);` statements.
 * Multiple comma-separated modules (e.g. `import os, sys`) are joined with a
 * space into a single returned string (still a valid statement sequence).
 * @param {{type:'Import', names:Array<{module:string, alias?:string|null}>}} node
 * @returns {string}
 */
function lowerPlainImport(node) {
  return node.names.map(lowerImportName).join(' ');
}

/**
 * Lower an ImportFrom node.
 *
 *   from m import *            -> Object.assign(globalThis, __import('m'));
 *   from m import a, b         -> const {a, b} = __import('m');
 *   from m import a as b       -> const {a: b} = __import('m');
 *
 * The `*` form relies on the shim/namespace exposing only its public surface
 * (the `__all__` convention) so the spread binds the intended names.
 *
 * @param {{type:'ImportFrom', module:string, names:Array<{name:string, alias?:string|null}>, star?:boolean}} node
 * @returns {string}
 */
function lowerImportFrom(node) {
  const call = `${IMPORT_FN}(${strlit(node.module)})`;

  // `from m import *` — splat the namespace's public members onto the global
  // scope, mirroring the strip-era expectation that the names simply exist.
  const isStar =
    node.star === true ||
    (Array.isArray(node.names) &&
      node.names.length === 1 &&
      (node.names[0].name === '*' || node.names[0] === '*'));
  if (isStar) {
    return `Object.assign(globalThis, ${call});`;
  }

  const fields = node.names.map((n) => {
    // tolerate both {name, alias} objects and bare string names
    const name = typeof n === 'string' ? n : n.name;
    const alias = typeof n === 'string' ? null : n.alias;
    return alias != null ? `${name}: ${alias}` : `${name}`;
  });
  return `const {${fields.join(', ')}} = ${call};`;
}

/**
 * Lower an Import / ImportFrom AST node (M-contract shape) to a single JS
 * statement string (no trailing newline). Designed to be passed as
 * `opts.lowerImport` to generate().
 *
 * @param {object} node an Import or ImportFrom node (see M-contract ast.mjs shapes)
 * @returns {string} a JS statement (no trailing newline)
 * @throws {Error} if given a node that is neither Import nor ImportFrom
 */
export function lowerImport(node) {
  if (is(node, NT.Import)) {
    return lowerPlainImport(node);
  }
  if (is(node, NT.ImportFrom)) {
    return lowerImportFrom(node);
  }
  throw new Error(
    `lowerImport: expected Import or ImportFrom node, got ${node && node.type}`
  );
}

export default lowerImport;
