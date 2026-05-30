// =====================================================================
// src/codegen/scope.mjs  [M-codegen-core]
//
// Behavior-preserving extraction of the scope / hoist machinery from the
// snakescript monolith (src/snakescript.js, the helper region inside
// generate(), lines 988-1081).
//
// IMPORTANT — fidelity over the contract sketch:
// The high-level module contract sketched a different scope record
// ({declared, params, nonlocals, ...}) and a different hoist() signature.
// The NON-NEGOTIABLE acceptance criterion for this module, however, is that
// 'js'-mode codegen is BYTE-IDENTICAL to the monolith on the existing corpus
// (the ~71 tests + the Omnimed demo, whose chunk11 nonlocal / chunk15 global
// behavior is load-bearing).  Byte-identity therefore wins: this module
// reproduces the monolith's ACTUAL scope shape and hoist algorithm exactly.
//
//   scope record  = { vars:Set, parent, kind, globals:Set }
//   hoist(stmts, scope, level, params, isModule, emit)
//     - collects assigned bare-names (no descent into nested fn/class/lambda/comp)
//     - records `global` names into scope.globals
//     - skips names that are function/class self-declarations, params, globals,
//       or already declared in an *outer* scope (JS-style closure rebinding)
//     - emits a single `var ...;` (module) or `let ...;` (function) line
//
// The monolith's hoist closed over `emit`; here `emit` is passed in as the
// final argument so index.mjs keeps ownership of the output sink (DRY: one
// emit, one out[] buffer).
//
// Public API (consumed by codegen/index.mjs):
//   makeScope(parent, kind)            -> scope record
//   declaredInChain(scope, name)       -> boolean
//   collectAssigned(stmts, acc, globals) -> void (mutates acc/globals)
//   collectStmt(s, acc, globals)       -> void
//   collectTarget(t, acc)              -> void
//   collectWalrus(node, acc)           -> void
//   hoist(stmts, scope, level, params, isModule, emit) -> void
// =====================================================================

/**
 * Create a fresh lexical scope record (monolith shape).
 * @param {object|null} parent enclosing scope (null at module top level)
 * @param {'module'|'function'|'lambda'|'comp'} kind
 * @returns {{vars:Set<string>, parent:object|null, kind:string, globals:Set<string>}}
 */
export function makeScope(parent, kind) {
  return { vars: new Set(), parent, kind, globals: new Set() };
}

/**
 * True if `name` is declared anywhere in the scope chain rooted at `scope`.
 * @param {object|null} scope
 * @param {string} name
 * @returns {boolean}
 */
export function declaredInChain(scope, name) {
  let s = scope;
  while (s) { if (s.vars.has(name)) return true; s = s.parent; }
  return false;
}

/**
 * Collect bare-name assignment targets in this scope. Does NOT descend into
 * nested function/class/lambda/comprehension bodies (those open new scopes).
 * `global` declarations are accumulated into `globals`.
 * @param {Array} stmts
 * @param {Set<string>} acc      assigned names accumulate here
 * @param {Set<string>} globals  `global`-declared names accumulate here
 */
export function collectAssigned(stmts, acc, globals) {
  for (const s of stmts || []) collectStmt(s, acc, globals);
}

/** Walk one statement, adding assigned/global names. (monolith verbatim) */
export function collectStmt(s, acc, globals) {
  if (!s) return;
  switch (s.type) {
    case "Assign":
      for (const t of s.targets) collectTarget(t, acc);
      collectWalrus(s.value, acc);
      break;
    case "AugAssign": collectTarget(s.target, acc); collectWalrus(s.value, acc); break;
    case "For":
      collectTarget(s.target, acc);
      collectWalrus(s.iter, acc);
      collectAssigned(s.body, acc, globals); collectAssigned(s.orelse, acc, globals);
      break;
    case "While": collectWalrus(s.test, acc); collectAssigned(s.body, acc, globals); break;
    case "If":
      collectWalrus(s.test, acc);
      collectAssigned(s.body, acc, globals); collectAssigned(s.orelse, acc, globals);
      break;
    case "Try":
      collectAssigned(s.body, acc, globals);
      for (const h of s.handlers) collectAssigned(h.body, acc, globals);
      collectAssigned(s.orelse, acc, globals); collectAssigned(s.finalbody, acc, globals);
      break;
    case "With":
      for (const it of s.items) if (it.asName) acc.add(it.asName);
      collectAssigned(s.body, acc, globals);
      break;
    case "FunctionDef": acc.add(s.name); break;
    case "ClassDef": acc.add(s.name); break;
    case "Global": for (const n of s.names) globals.add(n); break;
    case "Block": collectAssigned(s.body, acc, globals); break;
    case "ExprStatement": case "Expr": collectWalrus(s.expr, acc); break;
    default: break;
  }
}

/** Walk an assignment target (Name / Tuple / List / Starred). (monolith verbatim) */
export function collectTarget(t, acc) {
  if (!t) return;
  if (t.type === "Name") acc.add(t.id);
  else if (t.type === "Tuple" || t.type === "List") for (const e of t.elts) collectTarget(e, acc);
  else if (t.type === "Starred") collectTarget(t.value, acc);
  // Attribute/Subscript targets are not declarations
}

/** Shallow scan for walrus (:=) assignment expressions. (monolith verbatim) */
export function collectWalrus(node, acc) {
  // shallow scan for := assignment expressions (rare)
  if (!node || typeof node !== "object") return;
  if (node.type === "Lambda" || node.type === "Comprehension" || node.type === "FunctionDef") return;
  if (node.type === "Walrus") acc.add(node.target);
  for (const k in node) {
    const v = node[k];
    if (Array.isArray(v)) v.forEach((x) => collectWalrus(x, acc));
    else if (v && typeof v === "object") collectWalrus(v, acc);
  }
}

/**
 * Hoist declarations for `stmts` into `scope`, emitting at most one declaration
 * line via `emit(line, level)`.  `var` at module scope (so top-level names stay
 * eval-visible), `let` inside functions.  Byte-identical to the monolith hoist().
 *
 * @param {Array} stmts statement list to scan
 * @param {object} scope current scope record (mutated: vars/globals updated)
 * @param {number} level indentation level passed straight to emit
 * @param {Set<string>|null} params parameter names (declared, never re-`let`d)
 * @param {boolean} isModule true at module top level (=> `var`, else `let`)
 * @param {(line:string, level:number)=>void} emit output sink owned by caller
 */
export function hoist(stmts, scope, level, params, isModule, emit) {
  const acc = new Set();
  const globals = new Set();
  collectAssigned(stmts, acc, globals);
  for (const g of globals) scope.globals.add(g);
  // function/class declarations declare their own binding — don't also `let` them
  const defNames = new Set();
  for (const s of stmts || []) if (s && (s.type === "FunctionDef" || s.type === "ClassDef")) defNames.add(s.name);
  const toDeclare = [];
  for (const name of acc) {
    if (defNames.has(name)) { scope.vars.add(name); continue; }
    if (params && params.has(name)) { scope.vars.add(name); continue; }
    if (scope.globals.has(name)) continue;
    if (declaredInChain(scope.parent, name)) continue; // assign to outer (JS-style closure)
    scope.vars.add(name);
    toDeclare.push(name);
  }
  if (params) for (const pn of params) scope.vars.add(pn);
  if (toDeclare.length) {
    const kw = isModule ? "var" : "let";
    emit(`${kw} ${toDeclare.join(", ")};`, level);
  }
}
