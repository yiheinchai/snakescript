/*
 * snakescript lexer — tokenizer (behavior-preserving port).
 *
 * Ported verbatim from src/snakescript.js (monolith) lines 45-226 (function tokenize).
 * Emits INDENT / DEDENT / NEWLINE / STRING / FSTRING{parts} / NUMBER / NAME / KEYWORD /
 * OP / EOF tokens byte-identically to the monolith, including:
 *   - OPS3 / OPS2 / OPS1 maximal-munch operator scanning,
 *   - the indentation stack (tabs expand to the next multiple of 8),
 *   - bracket-depth tracking that suppresses NEWLINE/INDENT inside (), [], {},
 *   - NEWLINE collapsing, line continuations, and final dedent/EOF emission,
 *   - string prefix detection (r/f/b/u, up to 3, triple or single quotes),
 *   - number scanning (hex/bin/oct, underscores, float, exponent, imaginary suffix).
 *
 * The inner nested helpers (err/push/adv/handleLineStart/tryReadStringPrefix/
 * readString/readNumber) remain locals of tokenize so closure state (i, line, col,
 * bracketDepth, indentStack) is shared exactly as in the original.
 *
 * Dependencies (per M-contract): SnakeSyntaxError and KEYWORDS from src/errors.mjs.
 * String/f-string scanning is delegated to ./strings.mjs (decodeStr, scanFStringParts).
 */

import { SnakeSyntaxError, KEYWORDS } from "../errors.mjs";
import { decodeStr, scanFStringParts } from "./strings.mjs";

/**
 * Tokenize snakescript/Python source into a flat token array.
 *
 * @param {string} src source text
 * @returns {Array<{type:string, value:*, line:number, col:number, parts?:Array}>}
 *   token.type is one of:
 *   'INDENT' | 'DEDENT' | 'NEWLINE' | 'STRING' | 'FSTRING' | 'NUMBER' |
 *   'NAME' | 'KEYWORD' | 'OP' | 'EOF'. FSTRING tokens carry a `.parts` array
 *   produced by scanFStringParts. STRING token values are already escape-decoded.
 */
export function tokenize(src) {
  const tokens = [];
  const indentStack = [0];
  let i = 0, line = 1, col = 1;
  let bracketDepth = 0;
  let atLineStart = true;
  const n = src.length;

  function err(msg) { throw new SnakeSyntaxError(msg, line, col); }
  function push(type, value, extra) {
    tokens.push(Object.assign({ type, value, line, col }, extra || {}));
  }
  function adv(k = 1) {
    while (k-- > 0) {
      if (src[i] === "\n") { line++; col = 1; } else { col++; }
      i++;
    }
  }

  function handleLineStart() {
    // Measure indentation of a code line (not blank / not comment-only).
    let j = i, width = 0;
    while (j < n) {
      const c = src[j];
      if (c === " ") { width++; j++; }
      else if (c === "\t") { width += 8 - (width % 8); j++; }
      else break;
    }
    // Blank line or comment-only line -> ignore for indentation.
    if (j >= n || src[j] === "\n" || src[j] === "#" || src[j] === "\r") {
      return; // do not change indentation; tokens loop will consume.
    }
    const top = indentStack[indentStack.length - 1];
    if (width > top) {
      indentStack.push(width);
      push("INDENT", width);
    } else if (width < top) {
      while (indentStack.length && indentStack[indentStack.length - 1] > width) {
        indentStack.pop();
        push("DEDENT", null);
      }
      if (indentStack[indentStack.length - 1] !== width) err("inconsistent dedent");
    }
    atLineStart = false;
  }

  const OPS3 = ["**=", "//=", ">>=", "<<=", "..."];
  const OPS2 = ["**", "//", "<<", ">>", "<=", ">=", "==", "!=", "->", ":=",
    "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="];
  const OPS1 = "+-*/%@&|^~<>=()[]{},:.;";

  while (i < n) {
    if (atLineStart && bracketDepth === 0) {
      handleLineStart();
      if (i >= n) break;
    }
    const c = src[i];

    if (c === "\r") { adv(); continue; }
    if (c === "\n") {
      if (bracketDepth > 0) { adv(); continue; }
      // collapse: only emit NEWLINE if last real token isn't already NEWLINE/INDENT
      const last = tokens[tokens.length - 1];
      if (last && last.type !== "NEWLINE" && last.type !== "INDENT" && last.type !== "DEDENT") {
        push("NEWLINE", "\n");
      }
      adv();
      atLineStart = true;
      continue;
    }
    if (c === " " || c === "\t") { adv(); continue; }
    if (c === "#") { while (i < n && src[i] !== "\n") adv(); continue; }
    if (c === "\\" && src[i + 1] === "\n") { adv(2); continue; } // line continuation

    // strings (with optional prefix)
    const strInfo = tryReadStringPrefix();
    if (strInfo) { readString(strInfo); continue; }

    // number
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) {
      readNumber();
      continue;
    }

    // identifier / keyword
    if (/[A-Za-z_$]/.test(c)) {
      let s = i;
      while (i < n && /[A-Za-z0-9_$]/.test(src[i])) adv();
      const word = src.slice(s, i);
      // string prefix already handled above; treat as name/keyword
      if (KEYWORDS.has(word)) push("KEYWORD", word);
      else push("NAME", word);
      continue;
    }

    // operators
    const three = src.substr(i, 3);
    if (OPS3.includes(three)) { push("OP", three); adv(3); continue; }
    const two = src.substr(i, 2);
    if (OPS2.includes(two)) { push("OP", two); adv(2); continue; }
    if (OPS1.includes(c)) {
      if (c === "(" || c === "[" || c === "{") bracketDepth++;
      if (c === ")" || c === "]" || c === "}") bracketDepth = Math.max(0, bracketDepth - 1);
      push("OP", c); adv(); continue;
    }
    if (c === "!") { // standalone '!' shouldn't appear in python; tolerate
      push("OP", "!"); adv(); continue;
    }
    err(`unexpected character '${c}'`);
  }

  // final newline + dedents
  const last = tokens[tokens.length - 1];
  if (last && last.type !== "NEWLINE" && last.type !== "INDENT" && last.type !== "DEDENT")
    push("NEWLINE", "\n");
  while (indentStack.length > 1) { indentStack.pop(); push("DEDENT", null); }
  push("EOF", null);
  return tokens;

  // ---- string helpers ----
  function tryReadStringPrefix() {
    // returns {raw, fstr} if a string starts here (possibly with prefix), else null
    const m = /^([rRbBfFuU]{0,3})('''|"""|'|")/.exec(src.slice(i, i + 6));
    if (!m) return null;
    const prefix = m[1].toLowerCase();
    // a bare word like `format` would match /^()'/? no, needs a quote right after prefix.
    const isString = /['"]/.test(m[2][0]);
    if (!isString) return null;
    return {
      prefix,
      raw: prefix.includes("r"),
      fstr: prefix.includes("f"),
      prefixLen: m[1].length,
    };
  }

  function readString(info) {
    adv(info.prefixLen);
    let quote;
    if (src.substr(i, 3) === '"""' || src.substr(i, 3) === "'''") {
      quote = src.substr(i, 3); adv(3);
    } else { quote = src[i]; adv(1); }
    const isTriple = quote.length === 3;
    let body = "";
    while (i < n) {
      if (src.substr(i, quote.length) === quote) { adv(quote.length); break; }
      if (src[i] === "\\" && !info.raw) {
        body += src[i] + (src[i + 1] || "");
        adv(2);
        continue;
      }
      if (src[i] === "\\" && info.raw) { body += "\\\\"; adv(); continue; }
      if (src[i] === "\n" && !isTriple) err("EOL while scanning string literal");
      body += src[i];
      adv();
    }
    if (info.fstr) {
      push("FSTRING", body, { parts: scanFStringParts(body, info.raw) });
    } else {
      push("STRING", decodeStr(body, info.raw));
    }
  }

  function readNumber() {
    let s = i;
    if (src[i] === "0" && /[xXbBoO]/.test(src[i + 1] || "")) {
      adv(2);
      while (i < n && /[0-9a-fA-F_]/.test(src[i])) adv();
    } else {
      while (i < n && /[0-9_]/.test(src[i])) adv();
      if (src[i] === ".") { adv(); while (i < n && /[0-9_]/.test(src[i])) adv(); }
      if (/[eE]/.test(src[i] || "")) {
        adv();
        if (/[+-]/.test(src[i] || "")) adv();
        while (i < n && /[0-9_]/.test(src[i])) adv();
      }
      if (/[jJ]/.test(src[i] || "")) adv(); // imaginary -> ignore suffix
    }
    let text = src.slice(s, i).replace(/_/g, "").replace(/[jJ]$/, "");
    push("NUMBER", text);
  }
}
