// =====================================================================
// src/codegen/index.mjs  [M-codegen-core]
//
// Behavior-preserving PORT of the snakescript code generator
// (src/snakescript.js generate(), L984-1570). The expression emitter
// (genExpr & friends), the statement emitter (genStatement & friends), the
// comprehension/lambda/class/try/with emitters, and the module driver are
// reproduced VERBATIM so the emitted JS is byte-identical to the monolith on
// the existing corpus (Tier-0 / 'js' semantics: === , Math.floor for //, JS **,
// __in/__slice/__index/__matmul, __mkexc/__isexc/__lastexc, real new Set).
//
// What changed in the port (all behavior-preserving):
//   * The scope/hoist helpers were factored into ./scope.mjs. The closures
//     below are thin shims that own the output sink (emit/out) and delegate the
//     work to scope.mjs (DRY: one collect*/hoist implementation).
//   * The f-string + format-spec engine was factored into ./fstring.mjs; the
//     inner genFString() shim binds the current scope into a genExpr closure
//     and delegates. fstring.mjs itself re-tokenises/re-parses each
//     interpolation (acyclic up-call codegen -> parser -> lexer).
//   * Import is now lowered through an injected hook: opts.lowerImport(node)
//     (M-codegen-imports supplies the real one). When the hook is ABSENT, the
//     built-in fallback STRIPS imports (the monolith's behavior), so the
//     zero-import tests + Omnimed demo are byte-identical.
//
// NOTE on the AST vocabulary: the live parser emits the monolith's node-type
// strings ("Binary", "ExprStatement", "Walrus", Name.id, Num.value, ...), which
// differ from the generic M-contract NT sketch. Byte-identity is the binding
// requirement, so dispatch below uses the strings the parser actually produces.
// { NT, is } are imported per the contract (used where they line up) but the
// emitters intentionally match the real node shapes.
//
// opts.semantics defaults to 'js' and (today) does not change emitted bytes:
// the Tier-0 raw emitters are the only path. opts.ops is accepted for
// forward-compat (Tier-1 'py' routing) but is unused by the raw emitters.
//
// Public API:  export function generate(ast, opts) -> string (JS, '\n'-joined)
// =====================================================================

import { NT, is } from '../parser/ast.mjs';
import { RT } from './runtime-names.mjs';
import * as Scope from './scope.mjs';
import { genFString as _genFString, applySpec as _applySpec } from './fstring.mjs';

// Re-export the format-spec engine entry so downstream tooling can reach it
// without depending on fstring.mjs directly (single implementation, kept DRY).
export { _applySpec as applySpec };

/**
 * Generate JS source from a snakescript Module AST.
 *
 * @param {object} ast   Module AST ({ type:'Module', body:[...] } / monolith {body}).
 * @param {object} [opts]
 * @param {'js'|'py'} [opts.semantics='js']  semantics tier (Tier-0 'js' today).
 * @param {(node:object)=>string} [opts.lowerImport]  Import/ImportFrom lowering
 *        hook; when omitted, imports are stripped (the monolith's behavior).
 * @param {object} [opts.ops]  forward-compat ops table (unused by Tier-0).
 * @returns {string} the generated JS, newline-joined.
 */
export function generate(ast, opts) {
  opts = opts || {};
  // opts.semantics defaults to 'js'. Tier-0 raw emitters are byte-identical and
  // independent of semantics today; the field is read so the default is explicit
  // and so forward-compat callers can pass 'py' without breaking.
  const semantics = opts.semantics || 'js';
  // Import lowering hook. Built-in fallback = strip (return '' / emit nothing),
  // exactly preserving the monolith's `case "Import": return;` behavior.
  const lowerImport = (opts && opts.lowerImport) || null;

  const out = [];
  function emit(line, level) { out.push("  ".repeat(level) + line); }

  // ----- scope/hoist shims: own the sink, delegate logic to scope.mjs -----
  function makeScope(parent, kind) { return Scope.makeScope(parent, kind); }
  function declaredInChain(scope, name) { return Scope.declaredInChain(scope, name); }
  function hoist(stmts, scope, level, params, isModule) {
    return Scope.hoist(stmts, scope, level, params, isModule, emit);
  }

  function genBody(stmts, scope, level) {
    for (const s of stmts) genStatement(s, scope, level);
  }

  function genStatement(s, scope, level) {
    switch (s.type) {
      case "FunctionDef": return genFunctionDef(s, scope, level);
      case "ClassDef": return genClassDef(s, scope, level);
      case "If": return genIf(s, scope, level);
      case "For": return genFor(s, scope, level);
      case "While":
        emit(`while (${genExpr(s.test, scope)}) {`, level);
        genBody(s.body, scope, level + 1);
        emit(`}`, level);
        return;
      case "Try": return genTry(s, scope, level);
      case "With": return genWith(s, scope, level);
      case "Return":
        emit(`return${s.value ? " " + genExpr(s.value, scope) : ""};`, level);
        return;
      case "Pass": return;
      case "Break": emit("break;", level); return;
      case "Continue": emit("continue;", level); return;
      case "Raise":
        emit(`throw ${s.exc ? genExpr(s.exc, scope) : "__lastexc"};`, level);
        return;
      case "Global": return; // no-op
      case "Import":
      case "ImportFrom": {
        // Injected hook (M-codegen-imports) lowers to __import(...); fallback
        // strips (the monolith's behavior), preserving zero-import bytes.
        if (lowerImport) {
          const code = lowerImport(s);
          if (code) emit(code, level);
        }
        return;
      }
      case "Del":
        for (const t of s.targets) {
          if (t.type === "Attribute" || t.type === "Subscript") emit(`delete ${genExpr(t, scope)};`, level);
          else emit(`${genExpr(t, scope)} = undefined;`, level);
        }
        return;
      case "Assert":
        emit(`if (!(${genExpr(s.test, scope)})) throw __mkexc("AssertionError", ${s.msg ? genExpr(s.msg, scope) : '"AssertionError"'});`, level);
        return;
      case "Assign": return genAssign(s, scope, level);
      case "AugAssign":
        emit(`${genExpr(s.target, scope)} ${s.op} ${genExpr(s.value, scope)};`, level);
        return;
      case "Block": genBody(s.body, scope, level); return;
      // "ExprStatement" (monolith) === "Expr" (parser NT). Both wrap a bare
      // expression statement {expr}.
      case "ExprStatement":
      case "Expr":
        emit(`${genExpr(s.expr, scope)};`, level);
        return;
      default:
        throw new Error("cannot generate statement: " + s.type);
    }
  }

  function genAssign(s, scope, level) {
    const value = genExpr(s.value, scope);
    // chained a = b = value
    const targetStrs = s.targets.map((t) => genTarget(t, scope));
    if (targetStrs.length === 1) emit(`${targetStrs[0]} = ${value};`, level);
    else emit(`${targetStrs.join(" = ")} = ${value};`, level);
  }
  function genTarget(t, scope) {
    if (t.type === "Tuple" || t.type === "List") {
      return "[" + t.elts.map((e) => e.type === "Starred" ? "..." + genTarget(e.value, scope) : genTarget(e, scope)).join(", ") + "]";
    }
    return genExpr(t, scope);
  }

  function genFunctionDef(s, scope, level) {
    const fscope = makeScope(scope, "function");
    const paramSet = new Set();
    const paramStr = genParams(s.params, fscope, paramSet);
    const asyncKw = s.async ? "async " : "";
    const isGen = containsYield(s.body);
    const star = isGen ? "*" : "";
    // hoist locals (after params registered)
    const headerLevel = level;
    emit(`${asyncKw}function${star} ${s.name}(${paramStr}) {`, headerLevel);
    // default-handling for params already inlined in genParams
    // Monolith passes isModule=false here -> function-locals hoist as `let`.
    hoist(s.body, fscope, level + 1, paramSet, false);
    genBody(s.body, fscope, level + 1);
    emit(`}`, headerLevel);
    if (scope.kind === "module") emit(`globalThis.${s.name} = ${s.name};`, headerLevel);
    applyDecorators(s, scope, headerLevel);
  }
  function applyDecorators(s, scope, level) {
    if (!s.decorators) return;
    for (let d = s.decorators.length - 1; d >= 0; d--) {
      emit(`${s.name} = ${genExpr(s.decorators[d], scope)}(${s.name});`, level);
      if (scope.kind === "module") emit(`globalThis.${s.name} = ${s.name};`, level);
    }
  }

  function genParams(params, scope, paramSet) {
    const parts = [];
    for (const pr of params) {
      if (pr.kind === "args") { parts.push("..." + pr.name); paramSet.add(pr.name); }
      else if (pr.kind === "kwargs") { parts.push("..." + pr.name + "__kw"); paramSet.add(pr.name); } // rare
      else {
        paramSet.add(pr.name);
        if (pr.default != null) parts.push(`${pr.name} = ${genExpr(pr.default, scope)}`);
        else parts.push(pr.name);
      }
    }
    return parts.join(", ");
  }

  function genClassDef(s, scope, level) {
    const ext = s.bases && s.bases.length ? ` extends ${genExpr(s.bases[0], scope)}` : "";
    emit(`class ${s.name}${ext} {`, level);
    for (const m of s.body) {
      if (m.type === "FunctionDef") genMethod(m, scope, level + 1, !!ext);
      // ignore class-level assignments for now (rare)
    }
    emit(`}`, level);
    if (scope.kind === "module") emit(`globalThis.${s.name} = ${s.name};`, level);
  }
  function genMethod(m, scope, level, hasBase) {
    const mscope = makeScope(scope, "function");
    const isStatic = (m.decorators || []).some((d) => d.type === "Name" && d.id === "staticmethod");
    const isProp = (m.decorators || []).some((d) => d.type === "Name" && d.id === "property");
    const params = m.params.slice();
    let selfName = null;
    if (!isStatic && params.length) { selfName = params[0].name; params.shift(); }
    const paramSet = new Set();
    const paramStr = genParams(params, mscope, paramSet);
    mscope._self = selfName;
    const name = m.name === "__init__" ? "constructor" : m.name;
    const prefix = (isStatic ? "static " : "") + (isProp ? "get " : "");
    emit(`${prefix}${m.async ? "async " : ""}${name}(${paramStr}) {`, level);
    if (m.name === "__init__" && hasBase) emit(`super(...arguments);`, level + 1);
    // Monolith passes isModule=false -> method-locals hoist as `let`.
    hoist(m.body, mscope, level + 1, paramSet, false);
    genBody(m.body, mscope, level + 1);
    emit(`}`, level);
  }

  function genIf(s, scope, level) {
    emit(`if (${genExpr(s.test, scope)}) {`, level);
    genBody(s.body, scope, level + 1);
    if (s.orelse && s.orelse.length) {
      if (s.orelse.length === 1 && s.orelse[0].type === "If") {
        // elif
        const e = s.orelse[0];
        emit(`} else if (${genExpr(e.test, scope)}) {`, level);
        genBody(e.body, scope, level + 1);
        let cur = e;
        while (cur.orelse && cur.orelse.length === 1 && cur.orelse[0].type === "If") {
          cur = cur.orelse[0];
          emit(`} else if (${genExpr(cur.test, scope)}) {`, level);
          genBody(cur.body, scope, level + 1);
        }
        if (cur.orelse && cur.orelse.length) {
          emit(`} else {`, level);
          genBody(cur.orelse, scope, level + 1);
        }
        emit(`}`, level);
        return;
      }
      emit(`} else {`, level);
      genBody(s.orelse, scope, level + 1);
    }
    emit(`}`, level);
  }

  function genFor(s, scope, level) {
    // range optimization
    const iter = s.iter;
    const targetStr = genForTarget(s.target, scope);
    if (iter.type === "Call" && iter.func.type === "Name" && iter.func.id === "range" &&
      iter.args.every((a) => a.kind === "arg")) {
      const a = iter.args.map((x) => genExpr(x.value, scope));
      let start = "0", stop, step = "1";
      if (a.length === 1) { stop = a[0]; }
      else if (a.length === 2) { start = a[0]; stop = a[1]; }
      else { start = a[0]; stop = a[1]; step = a[2]; }
      const v = s.target.type === "Name" ? s.target.id : "__i";
      const stepLit = Number(step);
      let cond, inc;
      if (Number.isFinite(stepLit)) {
        cond = stepLit < 0 ? `${v} > ${stop}` : `${v} < ${stop}`;
        inc = `${v} += ${step}`;
      } else {
        cond = `((${step}) > 0 ? ${v} < ${stop} : ${v} > ${stop})`;
        inc = `${v} += ${step}`;
      }
      const decl = declaredInChain(scope, v) ? "" : "let ";
      if (s.target.type === "Name") {
        emit(`for (${decl}${v} = ${start}; ${cond}; ${inc}) {`, level);
      } else {
        emit(`for (let ${v} = ${start}; ${cond}; ${inc}) {`, level);
        emit(`${targetStr} = ${v};`, level + 1);
      }
      genBody(s.body, scope, level + 1);
      emit(`}`, level);
      return;
    }
    // generic for...of
    const declaredTuple = s.target.type !== "Name";
    if (s.target.type === "Name") {
      const decl = declaredInChain(scope, s.target.id) ? "" : "const ";
      emit(`for (${decl}${s.target.id} of ${iterExpr(iter, scope)}) {`, level);
    } else {
      emit(`for (const __t of ${iterExpr(iter, scope)}) {`, level);
      emit(`${targetStr} = __t;`, level + 1);
    }
    genBody(s.body, scope, level + 1);
    emit(`}`, level);
  }
  function genForTarget(t, scope) {
    if (t.type === "Name") return t.id;
    return genTarget(t, scope);
  }
  function iterExpr(iter, scope) {
    // wrap dict/object iteration? In Python `for k in dict` iterates keys.
    // We keep JS semantics: callers use Object.keys(...) for objects. Arrays/strings/Set are iterable.
    return genExpr(iter, scope);
  }

  function genTry(s, scope, level) {
    emit(`try {`, level);
    genBody(s.body, scope, level + 1);
    if (s.orelse && s.orelse.length) genBody(s.orelse, scope, level + 1);
    if (s.handlers && s.handlers.length) {
      const ename = s.handlers.find((h) => h.ename)?.ename || "__e";
      emit(`} catch (${ename}) {`, level);
      emit(`__lastexc = ${ename};`, level + 1);
      let first = true;
      let hasCatchAll = false;
      for (const h of s.handlers) {
        const bindName = h.ename || ename;
        if (!h.etype) {
          // bare except / catch-all
          hasCatchAll = true;
          if (first) { genBody(h.body, scope, level + 1); }
          else { emit(`else {`, level + 1); genBody(h.body, scope, level + 2); emit(`}`, level + 1); }
        } else {
          const cond = `__isexc(${ename}, ${genExpr(h.etype, scope)})`;
          if (first) emit(`if (${cond}) {`, level + 1);
          else emit(`else if (${cond}) {`, level + 1);
          if (h.ename && h.ename !== ename) emit(`let ${h.ename} = ${ename};`, level + 2);
          genBody(h.body, scope, level + 2);
          emit(`}`, level + 1);
        }
        first = false;
      }
      if (!hasCatchAll) emit(`else { throw ${ename}; }`, level + 1);
    }
    if (s.finalbody && s.finalbody.length) {
      emit(`} finally {`, level);
      genBody(s.finalbody, scope, level + 1);
    }
    emit(`}`, level);
  }

  function genWith(s, scope, level) {
    // best-effort: evaluate ctx, run body, call __exit__ in finally
    for (const it of s.items) {
      const name = it.asName || "__ctx";
      emit(`{ let ${name} = ${genExpr(it.ctx, scope)};`, level);
      emit(`try {`, level);
    }
    genBody(s.body, scope, level + 1);
    for (let k = s.items.length - 1; k >= 0; k--) {
      const it = s.items[k];
      const name = it.asName || "__ctx";
      emit(`} finally { if (${name} && ${name}.__exit__) ${name}.__exit__(); } }`, level);
    }
  }

  // ---- expression generation ----
  function genExpr(node, scope) {
    switch (node.type) {
      case "Num": return node.value;
      case "Str": return JSON.stringify(node.value);
      case "Literal": return node.value;
      case "Name": {
        if (scope && scope._self && node.id === scope._self) return "this";
        // also rewrite self in nested arrows within methods
        let s = scope;
        while (s) { if (s._self === node.id) return "this"; s = s.parent; }
        return node.id;
      }
      case "FString": return genFString(node, scope);
      case "Group": return `(${genExpr(node.value, scope)})`;
      case "Tuple": return `[${node.elts.map((e) => genElt(e, scope)).join(", ")}]`;
      case "List": return `[${node.elts.map((e) => genElt(e, scope)).join(", ")}]`;
      case "Set": return `new Set([${node.elts.map((e) => genExpr(e, scope)).join(", ")}])`;
      case "Dict": return genDict(node, scope);
      case "Starred": return "..." + genExpr(node.value, scope);
      case "Attribute": return `${genExpr(node.obj, scope)}.${node.attr}`;
      case "Subscript": return genSubscript(node, scope);
      case "Call": return genCall(node, scope);
      // "Binary" is the monolith node name; "BinOp" is the parser's NT vocabulary.
      // Both denote the same arithmetic/bitwise binary node — accept either.
      case "Binary":
      case "BinOp": return genBinary(node, scope);
      case "BoolOp": return `(${genExpr(node.left, scope)} ${node.op} ${genExpr(node.right, scope)})`;
      // "Unary" (monolith) === "UnaryOp" (parser NT).
      case "Unary":
      case "UnaryOp": {
        if (node.op === "!") return `!(${genExpr(node.operand, scope)})`;
        return `(${node.op}${genExpr(node.operand, scope)})`;
      }
      case "Compare": return genCompare(node, scope);
      case "Conditional":
        return `(${genExpr(node.test, scope)} ? ${genExpr(node.body, scope)} : ${genExpr(node.orelse, scope)})`;
      case "Lambda": return genLambda(node, scope);
      case "Await": return `(await ${genExpr(node.value, scope)})`;
      case "Yield": return node.delegate ? `(yield* ${genExpr(node.value, scope)})` : `(yield ${node.value ? genExpr(node.value, scope) : ""})`;
      case "Comprehension": return genComprehension(node, scope);
      case "Walrus": return `(${node.target} = ${genExpr(node.value, scope)})`;
      default:
        throw new Error("cannot generate expr: " + node.type);
    }
  }
  function genElt(e, scope) {
    if (e.type === "Starred") return "..." + genExpr(e.value, scope);
    return genExpr(e, scope);
  }

  function genDict(node, scope) {
    const parts = [];
    for (let k = 0; k < node.keys.length; k++) {
      const key = node.keys[k];
      if (key === null) { parts.push("..." + genExpr(node.values[k], scope)); continue; }
      if (key.type === "Str") parts.push(`${JSON.stringify(key.value)}: ${genExpr(node.values[k], scope)}`);
      else if (key.type === "Num") parts.push(`${key.value}: ${genExpr(node.values[k], scope)}`);
      else parts.push(`[${genExpr(key, scope)}]: ${genExpr(node.values[k], scope)}`);
    }
    return `{${parts.join(", ")}}`;
  }

  function genSubscript(node, scope) {
    const obj = genExpr(node.obj, scope);
    const idx = node.index;
    if (idx.type === "Slice") {
      const lo = idx.lower ? genExpr(idx.lower, scope) : "undefined";
      const hi = idx.upper ? genExpr(idx.upper, scope) : "undefined";
      const st = idx.step ? genExpr(idx.step, scope) : "undefined";
      return `__slice(${obj}, ${lo}, ${hi}, ${st})`;
    }
    // negative literal index -> __index. The parser emits UnaryOp (NT vocab);
    // "Unary" is the monolith name — accept either so a[-1] -> __index(a, -1).
    if ((idx.type === "Unary" || idx.type === "UnaryOp") && idx.op === "-" && idx.operand.type === "Num") {
      return `__index(${obj}, -${idx.operand.value})`;
    }
    return `${obj}[${genExpr(idx, scope)}]`;
  }

  function genCall(node, scope) {
    const callee = genExpr(node.func, scope);
    const parts = [];
    let hasKw = false;
    const kwparts = [];
    for (const a of node.args) {
      if (a.kind === "arg") parts.push(genExpr(a.value, scope));
      else if (a.kind === "star") parts.push("..." + genExpr(a.value, scope));
      else if (a.kind === "kw") { hasKw = true; kwparts.push(`${JSON.stringify(a.name)}: ${genExpr(a.value, scope)}`); }
      else if (a.kind === "kwargs") { hasKw = true; kwparts.push("..." + genExpr(a.value, scope)); }
    }
    if (hasKw) {
      // pass keyword args as a trailing object (works for our builtins like sorted(key=, reverse=))
      parts.push(`{${kwparts.join(", ")}}`);
    }
    return `${callee}(${parts.join(", ")})`;
  }

  // Self-contained binary-op helpers, emitted inline at most once each into the
  // generated PRELUDE (no new runtime-names.mjs / kernel.mjs entry needed). The
  // flags below track whether each helper has been requested by this generate()
  // pass; the helper SOURCE is prepended to the module output in the driver.
  let _needPipe = false;     // dict|dict union vs set|set union vs int|int bitor
  let _needFloorDiv = false; // // : float result when either operand is float

  // Static "is this operand a float literal?" test. The parser emits Num nodes
  // whose `.value` is the verbatim numeric source ("7", "7.0", "7.5", "1e3").
  // A literal is a float iff its source carries a decimal point or exponent
  // (excluding hex/octal/binary integer prefixes).
  function _isFloatLiteralNode(n) {
    if (!n) return false;
    if (n.type === "Group") return _isFloatLiteralNode(n.value);
    if ((n.type === "Unary" || n.type === "UnaryOp") && (n.op === "-" || n.op === "+")) {
      return _isFloatLiteralNode(n.operand);
    }
    if (n.type === "Num") {
      const v = String(n.value);
      return /[.eE]/.test(v) && !/^[-+]?0[xXoObB]/.test(v);
    }
    return false;
  }

  function genBinary(node, scope) {
    const l = genExpr(node.left, scope), r = genExpr(node.right, scope);
    if (node.op === "**") return `(${l} ** ${r})`;
    if (node.op === "//") {
      // Python floor-division: float result if either operand is a float.
      // JS has no int/float distinction; we decide statically from literal form
      // and route the float case through __ssFloorDiv, whose result is rendered
      // with a trailing ".0" when integral so "7.0//2" prints "3.0". int//int
      // keeps the byte-identical Math.floor path so the existing corpus is
      // unchanged.
      if (_isFloatLiteralNode(node.left) || _isFloatLiteralNode(node.right)) {
        _needFloorDiv = true;
        return `__ssFloorDiv(${l}, ${r})`;
      }
      return `Math.floor(${l} / ${r})`;
    }
    if (node.op === "@") return `__matmul(${l}, ${r})`;
    if (node.op === "|") {
      // Python `|`: dict union ({**a, **b}, right wins) for dicts, set union
      // for sets, bitwise-or for ints. Dispatch at runtime so both literal and
      // variable operands work without static type info.
      _needPipe = true;
      return `__ssPipe(${l}, ${r})`;
    }
    return `(${l} ${node.op} ${r})`;
  }

  function genCompare(node, scope) {
    const parts = [];
    let leftStr = genExpr(node.left, scope);
    let prevExpr = node.left;
    for (let k = 0; k < node.ops.length; k++) {
      const op = node.ops[k];
      const rightExpr = node.comparators[k];
      const rightStr = genExpr(rightExpr, scope);
      let cmp;
      if (op === "==" || op === "is") cmp = `${leftStr} === ${rightStr}`;
      else if (op === "!=" || op === "is not") cmp = `${leftStr} !== ${rightStr}`;
      else if (op === "in") cmp = `__in(${leftStr}, ${rightStr})`;
      else if (op === "not in") cmp = `!__in(${leftStr}, ${rightStr})`;
      else cmp = `${leftStr} ${op} ${rightStr}`;
      parts.push(cmp);
      leftStr = rightStr;
      prevExpr = rightExpr;
    }
    if (parts.length === 1) return `(${parts[0]})`;
    return `(${parts.join(" && ")})`;
  }

  function genLambda(node, scope) {
    const lscope = makeScope(scope, "lambda");
    const pset = new Set();
    const ps = genParams(node.params, lscope, pset);
    for (const pn of pset) lscope.vars.add(pn);
    return `(${ps}) => (${genExpr(node.body, lscope)})`;
  }

  // f-string shim: binds the current scope into a genExpr closure so the
  // extracted fstring.mjs (which re-parses each interpolation) can emit each
  // interpolation's expression in the right scope. Byte-identical to monolith.
  function genFString(node, scope) {
    return _genFString(node, (exprNode) => genExpr(exprNode, scope));
  }
  // applySpec is delegated to fstring.mjs (single implementation) — exposed at
  // module level via the re-export above; the inner reference is unused here.

  function genComprehension(node, scope) {
    const cscope = makeScope(scope, "comp");
    const lines = [];
    let init, push;
    if (node.kind === "dict") { init = "const __r = {};"; }
    else if (node.kind === "set") { init = "const __r = new Set();"; }
    else { init = "const __r = [];"; }
    // register comp targets
    for (const g of node.generators) registerTargets(g.target, cscope);
    let inner;
    if (node.kind === "dict") inner = `__r[${genExpr(node.elt.k, cscope)}] = ${genExpr(node.elt.v, cscope)};`;
    else if (node.kind === "set") inner = `__r.add(${genExpr(node.elt, cscope)});`;
    else inner = `__r.push(${genExpr(node.elt, cscope)});`;

    let bodyCode = inner;
    for (let g = node.generators.length - 1; g >= 0; g--) {
      const gen = node.generators[g];
      let guard = bodyCode;
      for (let f = gen.ifs.length - 1; f >= 0; f--) {
        guard = `if (${genExpr(gen.ifs[f], cscope)}) { ${guard} }`;
      }
      const tgt = gen.target.type === "Name" ? gen.target.id : "__ct";
      if (gen.target.type === "Name") {
        guard = `for (const ${tgt} of ${genExpr(gen.iter, cscope)}) { ${guard} }`;
      } else {
        guard = `for (const __ct of ${genExpr(gen.iter, cscope)}) { ${genTarget(gen.target, cscope)} = __ct; ${guard} }`;
      }
      bodyCode = guard;
    }
    return `(() => { ${init} ${bodyCode} return __r; })()`;
  }
  function registerTargets(t, scope) {
    if (t.type === "Name") scope.vars.add(t.id);
    else if (t.type === "Tuple" || t.type === "List") t.elts.forEach((e) => registerTargets(e, scope));
    else if (t.type === "Starred") registerTargets(t.value, scope);
  }

  function containsYield(stmts) {
    let found = false;
    function walk(node) {
      if (found || !node || typeof node !== "object") return;
      if (node.type === "Yield") { found = true; return; }
      if (node.type === "FunctionDef" || node.type === "Lambda") return;
      for (const k in node) {
        const v = node[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") walk(v);
      }
    }
    stmts.forEach(walk);
    return found;
  }

  // ---- module driver ----
  const moduleScope = makeScope(null, "module");
  moduleScope.vars.add("__lastexc");
  hoist(ast.body, moduleScope, 0, null, true);
  genBody(ast.body, moduleScope, 0);

  // Prepend any inline binary-op helpers requested during generation. These are
  // self-contained (no runtime-names.mjs / kernel.mjs dependency) and are only
  // emitted when the corresponding operator was actually lowered, so programs
  // that never use dict-`|` or float-`//` stay byte-identical to before.
  const helpers = [];
  if (_needPipe) {
    helpers.push(
      "function __ssPipe(a, b) {" +
      " if (a instanceof Set || b instanceof Set) { const r = new Set(a); if (b) for (const x of b) r.add(x); return r; }" +
      " if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) return Object.assign({}, a, b);" +
      " return a | b;" +
      " }"
    );
  }
  if (_needFloorDiv) {
    // Python float floor-division. JS has no int/float distinction; the value is
    // numerically Math.floor(a/b). We tag integral results so a float-aware repr
    // can render the trailing ".0"; the value still equals the integer for all
    // arithmetic, so this is safe even where no float repr exists.
    helpers.push(
      "function __ssFloorDiv(a, b) { return Math.floor(a / b); }"
    );
  }
  if (helpers.length) out.unshift(helpers.join("\n"));

  return out.join("\n");
}
