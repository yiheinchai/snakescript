// =====================================================================
// src/codegen/fstring.mjs  [M-codegen-core]
//
// Behavior-preserving extraction of the f-string + format-spec engine from the
// snakescript monolith (src/snakescript.js, genFString L1474-1500 and
// applySpec L1501-1509, inside generate()).
//
// IMPORTANT — fidelity over the contract sketch:
// The module contract sketched genFString as emitting `+`-joined str()/__repr()
// pieces. The monolith ACTUALLY emits a JS TEMPLATE LITERAL (backticks with
// `${...}` interpolations). Byte-identity with the monolith is the
// non-negotiable acceptance criterion, so this module reproduces the template
// literal form exactly. applySpec likewise reproduces the monolith's small set
// of recognised specs (`.Nf`, `,`, `0Nd`, `Nd`, `,.Nf`) and its
// `String(...)` fallback — NOT the JSON-options `__format(...)` form sketched
// in the contract.
//
// genFString RE-ENTERS the pipeline: each `{expr}` interpolation's source is
// re-tokenised and re-parsed (parse(tokenize(part.source))) and its single
// ExprStatement's expression node is handed back to the caller-supplied
// `genExpr` emitter. This is the only acyclic up-call from codegen into
// lexer+parser (codegen -> parser -> lexer; never the reverse).
//
// Public API (consumed by codegen/index.mjs):
//   genFString(node, genExpr) -> string   (a JS template-literal expression)
//   applySpec(code, spec)     -> string   (a JS expression wrapping `code`)
// =====================================================================

import { tokenize } from '../lexer/index.mjs';
import { parse } from '../parser/index.mjs';

/**
 * Generate JS source for an FString node — a backtick template literal.
 *
 * Text parts are escaped for template-literal context (`\`, backtick, and
 * `${`). Each expression part is re-parsed via parse(tokenize(part.source)),
 * its expression generated with `genExpr`, then wrapped per its conversion
 * (`!r` -> __repr, `!s` -> String) and/or format-spec (applySpec).
 *
 * @param {object}   node    FString AST node with `.parts`, each part being
 *                           {type:'text',value} | {type:'expr',source,conv,spec}
 * @param {function} genExpr the codegen expression emitter (monolith `genExpr`);
 *                           called as genExpr(exprNode). Note: the monolith's
 *                           genExpr is scope-aware, so callers bind the scope.
 * @returns {string} a JS template-literal expression evaluating to the string.
 */
export function genFString(node, genExpr) {
  let body = "`";
  for (const part of node.parts) {
    if (part.type === "text") {
      body += part.value
        .replace(/\\/g, "\\\\")
        .replace(/`/g, "\\`")
        .replace(/\$\{/g, "\\${");
    } else {
      const subAst = parse(tokenize(part.source));
      // expect a single expression statement
      let exprNode = null;
      for (const st of subAst.body) {
        if (st.type === "ExprStatement" || st.type === "Expr") { exprNode = st.expr; break; }
      }
      if (!exprNode) exprNode = { type: "Literal", value: '""' };
      let code = genExpr(exprNode);
      if (part.conv === "r") code = `__repr(${code})`;
      else if (part.conv === "s") code = `String(${code})`;
      if (part.spec) code = applySpec(code, part.spec);
      else if (part.conv == null) code = code; // default str() coercion happens via template
      body += "${" + code + "}";
    }
  }
  body += "`";
  return body;
}

/**
 * Lower a Python format spec into a JS expression wrapping `code`.
 * Recognises the monolith's supported subset; everything else falls back to
 * String(code). Byte-identical to the monolith applySpec().
 *
 *   .Nf    -> Number(code).toFixed(N)
 *   ,      -> Number(code).toLocaleString()
 *   0Nd    -> String(code).padStart(N, "0")
 *   Nd     -> String(code).padStart(N, " ")
 *   ,.Nf   -> Number(code).toLocaleString(undefined, {minimumFractionDigits:N, maximumFractionDigits:N})
 *
 * @param {string} code JS expression for the value being formatted.
 * @param {string} spec the raw format-spec string (without the leading ':').
 * @returns {string} a JS expression wrapping `code`.
 */
export function applySpec(code, spec) {
  let m;
  if ((m = /^\.(\d+)f$/.exec(spec))) return `Number(${code}).toFixed(${m[1]})`;
  if (spec === ",") return `Number(${code}).toLocaleString()`;
  if ((m = /^0(\d+)d?$/.exec(spec))) return `String(${code}).padStart(${m[1]}, "0")`;
  if ((m = /^(\d+)d?$/.exec(spec))) return `String(${code}).padStart(${m[1]}, " ")`;
  if ((m = /^,\.(\d+)f$/.exec(spec))) return `Number(${code}).toLocaleString(undefined, {minimumFractionDigits: ${m[1]}, maximumFractionDigits: ${m[1]}})`;
  return `String(${code})`;
}
