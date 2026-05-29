/*
 * snakescript — a purely *syntactic* Python -> JavaScript transpiler.
 *
 * Write Python syntax inside <script type="text/python"> and it runs in the browser
 * by being transpiled to JS. Every identifier / member access / browser API token
 * passes through untouched, so the DX is "JavaScript with Python syntax".
 *
 * See SPEC.md for the full contract. No dependencies. Works in browser and Node.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") {
    window.snakescript = api;
    if (typeof document !== "undefined") api._autoboot();
  }
})(this, function () {
  "use strict";

  const VERSION = "0.1.0";

  // ----------------------------------------------------------------------------
  // Errors
  // ----------------------------------------------------------------------------
  class SnakeSyntaxError extends Error {
    constructor(msg, line, col) {
      super(`${msg} (line ${line}, col ${col})`);
      this.name = "SnakeSyntaxError";
      this.line = line;
      this.col = col;
    }
  }

  const KEYWORDS = new Set([
    "and", "or", "not", "in", "is", "if", "elif", "else", "for", "while",
    "def", "return", "pass", "break", "continue", "None", "True", "False",
    "lambda", "class", "try", "except", "finally", "raise", "import", "from",
    "as", "global", "nonlocal", "del", "yield", "async", "await", "with",
    "assert",
  ]);

  // ----------------------------------------------------------------------------
  // Tokenizer
  // ----------------------------------------------------------------------------
  function tokenize(src) {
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

  // decode python escapes into a real JS string value (then codegen JSON.stringify's it)
  function decodeStr(body, raw) {
    if (raw) return body.replace(/\\\\/g, "\\");
    let out = "";
    for (let k = 0; k < body.length; k++) {
      if (body[k] === "\\") {
        const nx = body[k + 1];
        switch (nx) {
          case "n": out += "\n"; k++; break;
          case "t": out += "\t"; k++; break;
          case "r": out += "\r"; k++; break;
          case "b": out += "\b"; k++; break;
          case "f": out += "\f"; k++; break;
          case "v": out += "\v"; k++; break;
          case "0": out += "\0"; k++; break;
          case "\\": out += "\\"; k++; break;
          case "'": out += "'"; k++; break;
          case '"': out += '"'; k++; break;
          case "\n": k++; break; // line continuation in string
          case "x": {
            const hex = body.substr(k + 2, 2); out += String.fromCharCode(parseInt(hex, 16));
            k += 3; break;
          }
          case "u": {
            if (body[k + 2] === "{") {
              const end = body.indexOf("}", k + 2);
              out += String.fromCodePoint(parseInt(body.slice(k + 3, end), 16));
              k = end;
            } else {
              const hex = body.substr(k + 2, 4); out += String.fromCharCode(parseInt(hex, 16));
              k += 5;
            }
            break;
          }
          default: out += "\\" + (nx || ""); k++; break;
        }
      } else out += body[k];
    }
    return out;
  }

  // split f-string body into ordered parts
  function scanFStringParts(body, raw) {
    const parts = [];
    let text = "";
    let k = 0;
    const flush = () => { if (text) { parts.push({ type: "text", value: decodeStr(text, raw) }); text = ""; } };
    while (k < body.length) {
      const c = body[k];
      if (c === "{" && body[k + 1] === "{") { text += "{"; k += 2; continue; }
      if (c === "}" && body[k + 1] === "}") { text += "}"; k += 2; continue; }
      if (c === "{") {
        flush();
        // scan expression until matching } at depth 0
        let depth = 0, expr = "", conv = null, spec = null;
        let inSpec = false, strq = null;
        k++;
        while (k < body.length) {
          const ch = body[k];
          if (strq) {
            expr += ch;
            if (ch === "\\") { expr += body[k + 1] || ""; k += 2; continue; }
            if (ch === strq) strq = null;
            k++; continue;
          }
          if (ch === "'" || ch === '"') { strq = ch; (inSpec ? (spec += ch) : (expr += ch)); k++; continue; }
          // open brackets (track nesting so dict/call/subscript braces don't end the field)
          if (!inSpec && (ch === "(" || ch === "[" || ch === "{")) { depth++; expr += ch; k++; continue; }
          // the interpolation's own closing brace, at the top level
          if (depth === 0 && ch === "}") { k++; break; }
          // conversion (!r/!s/!a) and format-spec start, at the top level
          if (depth === 0 && !inSpec && ch === "!" && /[rsa]/.test(body[k + 1] || "") &&
            (body[k + 2] === "}" || body[k + 2] === ":")) {
            conv = body[k + 1]; k += 2; continue;
          }
          if (depth === 0 && !inSpec && ch === ":") { inSpec = true; spec = ""; k++; continue; }
          // close brackets while nested (depth > 0)
          if (!inSpec && (ch === ")" || ch === "]" || ch === "}")) { depth--; expr += ch; k++; continue; }
          if (inSpec) { spec += ch; k++; continue; }
          expr += ch; k++;
        }
        parts.push({ type: "expr", source: expr.trim(), conv, spec });
        continue;
      }
      text += c; k++;
    }
    flush();
    return parts;
  }

  // ----------------------------------------------------------------------------
  // Parser
  // ----------------------------------------------------------------------------
  function parse(tokens) {
    let p = 0;
    function peek(o = 0) { return tokens[p + o]; }
    function at(type, value) {
      const t = tokens[p];
      return t.type === type && (value === undefined || t.value === value);
    }
    function atKw(v) { return at("KEYWORD", v); }
    function atOp(v) { return at("OP", v); }
    function next() { return tokens[p++]; }
    function eat(type, value) {
      const t = tokens[p];
      if (t.type !== type || (value !== undefined && t.value !== value))
        throw new SnakeSyntaxError(`expected ${value || type} but got '${t.value}'`, t.line, t.col);
      return tokens[p++];
    }
    function eatOp(v) { return eat("OP", v); }
    function skipNewlines() { while (at("NEWLINE")) next(); }

    function parseProgram() {
      const body = [];
      skipNewlines();
      while (!at("EOF")) {
        body.push(parseStatement());
        skipNewlines();
      }
      return { type: "Module", body };
    }

    // ---- block / suite ----
    function parseBlock() {
      // after ':' — either inline simple statements or NEWLINE INDENT ... DEDENT
      if (at("NEWLINE")) {
        next();
        eat("INDENT");
        const body = [];
        skipNewlines();
        while (!at("DEDENT") && !at("EOF")) {
          body.push(parseStatement());
          skipNewlines();
        }
        if (at("DEDENT")) next();
        return body;
      } else {
        // simple statements on the same line, possibly ';' separated
        const body = [parseSimpleStatement()];
        while (atOp(";")) { next(); if (at("NEWLINE") || at("EOF")) break; body.push(parseSimpleStatement()); }
        if (at("NEWLINE")) next();
        return body;
      }
    }

    function parseStatement() {
      // decorators
      if (atOp("@")) {
        const decorators = [];
        while (atOp("@")) {
          next();
          decorators.push(parseExpression());
          if (at("NEWLINE")) next();
        }
        const def = parseStatement();
        def.decorators = decorators;
        return def;
      }
      if (atKw("async")) {
        next();
        const stmt = parseStatement();
        stmt.async = true;
        return stmt;
      }
      if (atKw("def")) return parseFuncDef();
      if (atKw("class")) return parseClassDef();
      if (atKw("if")) return parseIf();
      if (atKw("for")) return parseFor();
      if (atKw("while")) return parseWhile();
      if (atKw("try")) return parseTry();
      if (atKw("with")) return parseWith();
      // simple statements
      const stmt = parseSimpleStatement();
      // consume newline / semicolons
      if (atOp(";")) {
        const body = [stmt];
        while (atOp(";")) { next(); if (at("NEWLINE") || at("EOF")) break; body.push(parseSimpleStatement()); }
        if (at("NEWLINE")) next();
        return { type: "Block", body };
      }
      if (at("NEWLINE")) next();
      return stmt;
    }

    function parseSimpleStatement() {
      if (atKw("return")) {
        next();
        let value = null;
        if (!at("NEWLINE") && !atOp(";") && !at("EOF") && !at("DEDENT")) value = parseExprList();
        return { type: "Return", value };
      }
      if (atKw("pass")) { next(); return { type: "Pass" }; }
      if (atKw("break")) { next(); return { type: "Break" }; }
      if (atKw("continue")) { next(); return { type: "Continue" }; }
      if (atKw("raise")) {
        next();
        let exc = null, cause = null;
        if (!at("NEWLINE") && !atOp(";") && !at("EOF") && !at("DEDENT")) {
          exc = parseExpression();
          if (atKw("from")) { next(); cause = parseExpression(); }
        }
        return { type: "Raise", exc, cause };
      }
      if (atKw("global") || atKw("nonlocal")) {
        const kind = next().value;
        const names = [eat("NAME").value];
        while (atOp(",")) { next(); names.push(eat("NAME").value); }
        return { type: "Global", kind, names };
      }
      if (atKw("del")) {
        next();
        const targets = [parseExpression()];
        while (atOp(",")) { next(); targets.push(parseExpression()); }
        return { type: "Del", targets };
      }
      if (atKw("import")) {
        next();
        // swallow rest of logical line
        while (!at("NEWLINE") && !at("EOF") && !atOp(";")) next();
        return { type: "Import" };
      }
      if (atKw("from")) {
        next();
        while (!at("NEWLINE") && !at("EOF") && !atOp(";")) next();
        return { type: "Import" };
      }
      if (atKw("assert")) {
        next();
        const test = parseExpression();
        let msg = null;
        if (atOp(",")) { next(); msg = parseExpression(); }
        return { type: "Assert", test, msg };
      }
      // expression / assignment
      return parseExprStatement();
    }

    function parseExprList() {
      // possibly a tuple (without parens) used as a value
      const first = parseExpression();
      if (atOp(",")) {
        const elts = [first];
        while (atOp(",")) {
          next();
          if (at("NEWLINE") || at("EOF") || atOp(";") || atOp("=")) break;
          elts.push(parseExpression());
        }
        return { type: "Tuple", elts };
      }
      return first;
    }

    function parseExprStatement() {
      const first = parseTargetOrExpr();
      // augmented assignment
      if (at("OP") && /^(\+=|-=|\*=|\/=|\/\/=|%=|\*\*=|&=|\|=|\^=|<<=|>>=)$/.test(peek().value)) {
        const op = next().value;
        const value = parseExprList();
        return { type: "AugAssign", target: first, op, value };
      }
      if (atOp("=")) {
        const targets = [first];
        let value;
        while (atOp("=")) {
          next();
          value = parseExprList();
          // allow chained a = b = c
          if (atOp("=")) targets.push(value);
        }
        return { type: "Assign", targets, value };
      }
      return { type: "ExprStatement", expr: first };
    }

    function parseTargetOrExpr() {
      // a target may be a tuple without parens: a, b = ...
      const first = parseExpression();
      if (atOp(",")) {
        const elts = [first];
        while (atOp(",")) {
          next();
          if (atOp("=") || at("NEWLINE") || at("EOF") || atOp(";")) break;
          elts.push(parseStarTargetOrExpr());
        }
        return { type: "Tuple", elts };
      }
      return first;
    }
    function parseStarTargetOrExpr() {
      if (atOp("*")) { next(); return { type: "Starred", value: parseExpression() }; }
      return parseExpression();
    }

    // ---- compound statements ----
    function parseFuncDef() {
      eat("KEYWORD", "def");
      const name = eat("NAME").value;
      const params = parseParams();
      // optional return annotation
      if (atOp("->")) { next(); parseExpression(); }
      eatOp(":");
      const body = parseBlock();
      return { type: "FunctionDef", name, params, body };
    }

    function parseParams() {
      eatOp("(");
      const params = [];
      while (!atOp(")")) {
        if (atOp("*") && peek(1) && atOp2(1, ")")) { next(); /* bare * sep */ }
        else if (atOp("**")) { next(); params.push({ kind: "kwargs", name: eat("NAME").value }); }
        else if (atOp("*")) { next(); params.push({ kind: "args", name: eat("NAME").value }); }
        else {
          const pname = eat("NAME").value;
          // annotation
          if (atOp(":")) { next(); parseExpression(); }
          let def = null;
          if (atOp("=")) { next(); def = parseExpression(); }
          params.push({ kind: "param", name: pname, default: def });
        }
        if (atOp(",")) next(); else break;
      }
      eatOp(")");
      return params;
    }
    function atOp2(o, v) { const t = peek(o); return t && t.type === "OP" && t.value === v; }

    function parseClassDef() {
      eat("KEYWORD", "class");
      const name = eat("NAME").value;
      let bases = [];
      if (atOp("(")) {
        next();
        while (!atOp(")")) {
          // ignore keyword args (metaclass=)
          if (at("NAME") && atOp2(1, "=")) { next(); next(); parseExpression(); }
          else bases.push(parseExpression());
          if (atOp(",")) next(); else break;
        }
        eatOp(")");
      }
      eatOp(":");
      const body = parseBlock();
      return { type: "ClassDef", name, bases, body };
    }

    function parseIf() {
      eat("KEYWORD", "if");
      const test = parseExpression();
      eatOp(":");
      const body = parseBlock();
      let orelse = [];
      if (atKw("elif")) {
        orelse = [parseElif()];
      } else if (atKw("else")) {
        next(); eatOp(":"); orelse = parseBlock();
      }
      return { type: "If", test, body, orelse };
    }
    function parseElif() {
      eat("KEYWORD", "elif");
      const test = parseExpression();
      eatOp(":");
      const body = parseBlock();
      let orelse = [];
      if (atKw("elif")) orelse = [parseElif()];
      else if (atKw("else")) { next(); eatOp(":"); orelse = parseBlock(); }
      return { type: "If", test, body, orelse };
    }

    function parseFor() {
      eat("KEYWORD", "for");
      const target = parseTargetList();
      eat("KEYWORD", "in");
      const iter = parseExprList();
      eatOp(":");
      const body = parseBlock();
      let orelse = [];
      if (atKw("else")) { next(); eatOp(":"); orelse = parseBlock(); }
      return { type: "For", target, iter, body, orelse };
    }
    // for/comprehension targets: parse postfix expressions only, so the `in`
    // keyword that follows is NOT swallowed as a comparison operator.
    function parseTargetAtom() {
      if (atOp("*")) { next(); return { type: "Starred", value: parseTargetAtom() }; }
      return parsePostfix();
    }
    function parseTargetList() {
      const first = parseTargetAtom();
      if (atOp(",")) {
        const elts = [first];
        while (atOp(",")) {
          next();
          if (atKw("in") || atOp(":")) break;
          elts.push(parseTargetAtom());
        }
        return { type: "Tuple", elts };
      }
      return first;
    }

    function parseWhile() {
      eat("KEYWORD", "while");
      const test = parseExpression();
      eatOp(":");
      const body = parseBlock();
      return { type: "While", test, body };
    }

    function parseTry() {
      eat("KEYWORD", "try");
      eatOp(":");
      const body = parseBlock();
      const handlers = [];
      let orelse = [], finalbody = [];
      while (atKw("except")) {
        next();
        let etype = null, ename = null;
        if (!atOp(":")) {
          etype = parseExpression();
          if (atKw("as")) { next(); ename = eat("NAME").value; }
        }
        eatOp(":");
        handlers.push({ etype, ename, body: parseBlock() });
      }
      if (atKw("else")) { next(); eatOp(":"); orelse = parseBlock(); }
      if (atKw("finally")) { next(); eatOp(":"); finalbody = parseBlock(); }
      return { type: "Try", body, handlers, orelse, finalbody };
    }

    function parseWith() {
      eat("KEYWORD", "with");
      const items = [];
      do {
        const ctx = parseExpression();
        let asName = null;
        if (atKw("as")) { next(); asName = eat("NAME").value; }
        items.push({ ctx, asName });
      } while (atOp(",") && next());
      eatOp(":");
      const body = parseBlock();
      return { type: "With", items, body };
    }

    // ---- expressions (layered precedence) ----
    function parseExpression() { return parseTest(); }

    function parseTest() {
      if (atKw("lambda")) return parseLambda();
      const expr = parseOrTest();
      if (atKw("if")) {
        next();
        const cond = parseOrTest();
        eat("KEYWORD", "else");
        const orelse = parseTest();
        return { type: "Conditional", body: expr, test: cond, orelse };
      }
      return expr;
    }

    function parseLambda() {
      eat("KEYWORD", "lambda");
      const params = [];
      while (!atOp(":")) {
        if (atOp("**")) { next(); params.push({ kind: "kwargs", name: eat("NAME").value }); }
        else if (atOp("*")) { next(); params.push({ kind: "args", name: eat("NAME").value }); }
        else {
          const pname = eat("NAME").value;
          let def = null;
          if (atOp("=")) { next(); def = parseExpression(); }
          params.push({ kind: "param", name: pname, default: def });
        }
        if (atOp(",")) next(); else break;
      }
      eatOp(":");
      const body = parseTest();
      return { type: "Lambda", params, body };
    }

    function parseOrTest() {
      let left = parseAndTest();
      while (atKw("or")) { next(); left = { type: "BoolOp", op: "||", left, right: parseAndTest() }; }
      return left;
    }
    function parseAndTest() {
      let left = parseNotTest();
      while (atKw("and")) { next(); left = { type: "BoolOp", op: "&&", left, right: parseNotTest() }; }
      return left;
    }
    function parseNotTest() {
      if (atKw("not")) { next(); return { type: "Unary", op: "!", operand: parseNotTest() }; }
      return parseComparison();
    }
    function parseComparison() {
      let left = parseBitOr();
      const ops = [], comps = [];
      while (true) {
        let op = null;
        if (atOp("<") || atOp(">") || atOp("<=") || atOp(">=") || atOp("==") || atOp("!=")) {
          op = next().value;
        } else if (atKw("in")) { next(); op = "in"; }
        else if (atKw("not") && peek(1) && peek(1).type === "KEYWORD" && peek(1).value === "in") { next(); next(); op = "not in"; }
        else if (atKw("is") && peek(1) && peek(1).type === "KEYWORD" && peek(1).value === "not") { next(); next(); op = "is not"; }
        else if (atKw("is")) { next(); op = "is"; }
        else break;
        ops.push(op); comps.push(parseBitOr());
      }
      if (ops.length === 0) return left;
      return { type: "Compare", left, ops, comparators: comps };
    }
    function parseBitOr() {
      let left = parseBitXor();
      while (atOp("|")) { next(); left = { type: "Binary", op: "|", left, right: parseBitXor() }; }
      return left;
    }
    function parseBitXor() {
      let left = parseBitAnd();
      while (atOp("^")) { next(); left = { type: "Binary", op: "^", left, right: parseBitAnd() }; }
      return left;
    }
    function parseBitAnd() {
      let left = parseShift();
      while (atOp("&")) { next(); left = { type: "Binary", op: "&", left, right: parseShift() }; }
      return left;
    }
    function parseShift() {
      let left = parseArith();
      while (atOp("<<") || atOp(">>")) { const op = next().value; left = { type: "Binary", op, left, right: parseArith() }; }
      return left;
    }
    function parseArith() {
      let left = parseTerm();
      while (atOp("+") || atOp("-")) { const op = next().value; left = { type: "Binary", op, left, right: parseTerm() }; }
      return left;
    }
    function parseTerm() {
      let left = parseFactor();
      while (atOp("*") || atOp("/") || atOp("//") || atOp("%") || atOp("@")) {
        const op = next().value; left = { type: "Binary", op, left, right: parseFactor() };
      }
      return left;
    }
    function parseFactor() {
      if (atOp("+") || atOp("-") || atOp("~")) { const op = next().value; return { type: "Unary", op, operand: parseFactor() }; }
      return parsePower();
    }
    function parsePower() {
      const base = parseAwait();
      if (atOp("**")) { next(); return { type: "Binary", op: "**", left: base, right: parseFactor() }; }
      return base;
    }
    function parseAwait() {
      if (atKw("await")) { next(); return { type: "Await", value: parseAwait() }; }
      if (atKw("yield")) {
        next();
        let delegate = false;
        if (at("NAME", "from")) { next(); delegate = true; }
        let value = null;
        if (!at("NEWLINE") && !atOp(")") && !atOp("]") && !atOp("}") && !at("EOF") && !atOp(";"))
          value = parseExprList();
        return { type: "Yield", value, delegate };
      }
      return parsePostfix();
    }
    function parsePostfix() {
      let node = parseAtom();
      while (true) {
        if (atOp(".")) {
          next();
          const attr = eat("NAME").value;
          node = { type: "Attribute", obj: node, attr };
        } else if (atOp("(")) {
          node = { type: "Call", func: node, args: parseCallArgs() };
        } else if (atOp("[")) {
          next();
          const sub = parseSubscript();
          eatOp("]");
          node = { type: "Subscript", obj: node, index: sub };
        } else break;
      }
      return node;
    }
    function parseCallArgs() {
      eatOp("(");
      const args = [];
      while (!atOp(")")) {
        if (atOp("**")) { next(); args.push({ kind: "kwargs", value: parseExpression() }); }
        else if (atOp("*")) { next(); args.push({ kind: "star", value: parseExpression() }); }
        else if (at("NAME") && atOp2(1, "=")) {
          const name = next().value; next();
          args.push({ kind: "kw", name, value: parseExpression() });
        } else {
          const e = parseTest();
          // generator expression as sole arg
          if (atKw("for")) {
            args.push({ kind: "arg", value: parseCompFrom(e, "list") });
          } else {
            args.push({ kind: "arg", value: e });
          }
        }
        if (atOp(",")) next(); else break;
      }
      eatOp(")");
      return args;
    }
    function parseSubscript() {
      // slice or index
      let lower = null, upper = null, step = null, isSlice = false;
      if (!atOp(":")) lower = parseExpression();
      if (atOp(":")) {
        isSlice = true; next();
        if (!atOp(":") && !atOp("]")) upper = parseExpression();
        if (atOp(":")) { next(); if (!atOp("]")) step = parseExpression(); }
      }
      if (isSlice) return { type: "Slice", lower, upper, step };
      return lower;
    }

    function parseAtom() {
      const t = peek();
      if (t.type === "NUMBER") { next(); return { type: "Num", value: t.value }; }
      if (t.type === "STRING") {
        next();
        let node = { type: "Str", value: t.value };
        // adjacent string concatenation
        while (at("STRING") || at("FSTRING")) {
          const nx = next();
          const rhs = nx.type === "STRING" ? { type: "Str", value: nx.value } : { type: "FString", parts: nx.parts };
          node = { type: "Binary", op: "+", left: node, right: rhs, _concat: true };
        }
        return node;
      }
      if (t.type === "FSTRING") {
        next();
        let node = { type: "FString", parts: t.parts };
        while (at("STRING") || at("FSTRING")) {
          const nx = next();
          const rhs = nx.type === "STRING" ? { type: "Str", value: nx.value } : { type: "FString", parts: nx.parts };
          node = { type: "Binary", op: "+", left: node, right: rhs, _concat: true };
        }
        return node;
      }
      if (t.type === "NAME") { next(); return { type: "Name", id: t.value }; }
      if (atKw("None")) { next(); return { type: "Literal", value: "null" }; }
      if (atKw("True")) { next(); return { type: "Literal", value: "true" }; }
      if (atKw("False")) { next(); return { type: "Literal", value: "false" }; }
      if (atKw("lambda")) return parseLambda();
      if (atKw("await") || atKw("yield")) return parseAwait();
      if (atKw("not")) return parseNotTest();
      if (atOp("(")) return parseParenOrTuple();
      if (atOp("[")) return parseListOrComp();
      if (atOp("{")) return parseDictOrSet();
      throw new SnakeSyntaxError(`unexpected token '${t.value}'`, t.line, t.col);
    }

    function parseParenOrTuple() {
      eatOp("(");
      if (atOp(")")) { next(); return { type: "Tuple", elts: [] }; }
      const first = atOp("*") ? parseStarTargetOrExpr() : parseTest();
      if (atKw("for")) {
        const comp = parseCompFrom(first, "list");
        eatOp(")");
        return comp;
      }
      if (atOp(",")) {
        const elts = [first];
        while (atOp(",")) { next(); if (atOp(")")) break; elts.push(atOp("*") ? parseStarTargetOrExpr() : parseTest()); }
        eatOp(")");
        return { type: "Tuple", elts };
      }
      eatOp(")");
      return { type: "Group", value: first };
    }

    function parseListOrComp() {
      eatOp("[");
      if (atOp("]")) { next(); return { type: "List", elts: [] }; }
      const first = atOp("*") ? parseStarTargetOrExpr() : parseTest();
      if (atKw("for")) {
        const comp = parseCompFrom(first, "list");
        eatOp("]");
        return comp;
      }
      const elts = [first];
      while (atOp(",")) { next(); if (atOp("]")) break; elts.push(atOp("*") ? parseStarTargetOrExpr() : parseTest()); }
      eatOp("]");
      return { type: "List", elts };
    }

    function parseDictOrSet() {
      eatOp("{");
      if (atOp("}")) { next(); return { type: "Dict", keys: [], values: [] }; }
      if (atOp("**")) {
        // dict with unpack
        return parseDictRest(null, null, true);
      }
      const first = parseTest();
      if (atOp(":")) {
        next();
        const v = parseTest();
        if (atKw("for")) {
          const comp = parseCompFrom({ k: first, v }, "dict");
          eatOp("}");
          return comp;
        }
        return parseDictRest(first, v, false);
      }
      // set
      if (atKw("for")) { const comp = parseCompFrom(first, "set"); eatOp("}"); return comp; }
      const elts = [first];
      while (atOp(",")) { next(); if (atOp("}")) break; elts.push(parseTest()); }
      eatOp("}");
      return { type: "Set", elts };
    }
    function parseDictRest(firstKey, firstVal, startUnpack) {
      const keys = [], values = [];
      if (!startUnpack) { keys.push(firstKey); values.push(firstVal); }
      else { /* fallthrough to read **expr below */ }
      while (true) {
        if (startUnpack || atOp(",")) {
          if (!startUnpack) next();
          startUnpack = false;
          if (atOp("}")) break;
          if (atOp("**")) { next(); keys.push(null); values.push(parseTest()); continue; }
          if (atOp("}")) break;
          const k = parseTest();
          eatOp(":");
          const v = parseTest();
          keys.push(k); values.push(v);
        } else break;
      }
      eatOp("}");
      return { type: "Dict", keys, values };
    }

    function parseCompFrom(elt, kind) {
      // we are positioned at 'for'
      const generators = [];
      while (atKw("for")) {
        next();
        const target = parseTargetList();
        eat("KEYWORD", "in");
        const iter = parseOrTest();
        const ifs = [];
        while (atKw("if")) { next(); ifs.push(parseOrTest()); }
        generators.push({ target, iter, ifs });
      }
      return { type: "Comprehension", kind, elt, generators };
    }

    return parseProgram();
  }

  // ----------------------------------------------------------------------------
  // Code generator
  // ----------------------------------------------------------------------------
  function generate(ast) {
    const out = [];
    function emit(line, level) { out.push("  ".repeat(level) + line); }

    function makeScope(parent, kind) {
      return { vars: new Set(), parent, kind, globals: new Set() };
    }
    function declaredInChain(scope, name) {
      let s = scope;
      while (s) { if (s.vars.has(name)) return true; s = s.parent; }
      return false;
    }

    // collect bare-name assignment targets in this scope (no descent into nested fn/class/lambda/comp)
    function collectAssigned(stmts, acc, globals) {
      for (const s of stmts || []) collectStmt(s, acc, globals);
    }
    function collectStmt(s, acc, globals) {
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
        case "ExprStatement": collectWalrus(s.expr, acc); break;
        default: break;
      }
    }
    function collectTarget(t, acc) {
      if (!t) return;
      if (t.type === "Name") acc.add(t.id);
      else if (t.type === "Tuple" || t.type === "List") for (const e of t.elts) collectTarget(e, acc);
      else if (t.type === "Starred") collectTarget(t.value, acc);
      // Attribute/Subscript targets are not declarations
    }
    function collectWalrus(node, acc) {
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

    function genBody(stmts, scope, level) {
      for (const s of stmts) genStatement(s, scope, level);
    }

    function hoist(stmts, scope, level, params, isModule) {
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
        case "Import": return; // stripped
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
        case "ExprStatement":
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
        case "Binary": return genBinary(node, scope);
        case "BoolOp": return `(${genExpr(node.left, scope)} ${node.op} ${genExpr(node.right, scope)})`;
        case "Unary": {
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
      // negative literal index -> .at()
      if (idx.type === "Unary" && idx.op === "-" && idx.operand.type === "Num") {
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

    function genBinary(node, scope) {
      const l = genExpr(node.left, scope), r = genExpr(node.right, scope);
      if (node.op === "**") return `(${l} ** ${r})`;
      if (node.op === "//") return `Math.floor(${l} / ${r})`;
      if (node.op === "@") return `__matmul(${l}, ${r})`;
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

    function genFString(node, scope) {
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
            if (st.type === "ExprStatement") { exprNode = st.expr; break; }
          }
          if (!exprNode) exprNode = { type: "Literal", value: '""' };
          let code = genExpr(exprNode, scope);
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
    function applySpec(code, spec) {
      let m;
      if ((m = /^\.(\d+)f$/.exec(spec))) return `Number(${code}).toFixed(${m[1]})`;
      if (spec === ",") return `Number(${code}).toLocaleString()`;
      if ((m = /^0(\d+)d?$/.exec(spec))) return `String(${code}).padStart(${m[1]}, "0")`;
      if ((m = /^(\d+)d?$/.exec(spec))) return `String(${code}).padStart(${m[1]}, " ")`;
      if ((m = /^,\.(\d+)f$/.exec(spec))) return `Number(${code}).toLocaleString(undefined, {minimumFractionDigits: ${m[1]}, maximumFractionDigits: ${m[1]}})`;
      return `String(${code})`;
    }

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

    // module scope
    const moduleScope = makeScope(null, "module");
    moduleScope.vars.add("__lastexc");
    hoist(ast.body, moduleScope, 0, null, true);
    genBody(ast.body, moduleScope, 0);
    return out.join("\n");
  }

  // ----------------------------------------------------------------------------
  // Runtime prelude (Python builtins as JS) — installed once on globalThis
  // ----------------------------------------------------------------------------
  const PRELUDE = `
(function(){
  if (globalThis.__ssInstalled) return;
  globalThis.__ssInstalled = true;
  var G = globalThis;
  G.__lastexc = undefined;
  function wrapCtor(C){ return new Proxy(C, {
    apply: function(T,_,a){ return new T(...a); },
    construct: function(T,a){ return Reflect.construct(T, a); }
  }); }
  ["Date","Set","Map","WeakMap","WeakSet","RegExp","Promise"].forEach(function(nm){
    if (G[nm]) try { G[nm] = wrapCtor(G[nm]); } catch(e){}
  });
  G.new_ = function(C){ var a=[].slice.call(arguments,1); return new C(...a); };
  G.type_of = function(x){ return typeof x; };
  G.print = function(){ return console.log.apply(console, arguments); };
  G.len = function(x){
    if (x == null) throw new TypeError("len() of None");
    if (typeof x === "string" || Array.isArray(x)) return x.length;
    if (x instanceof Set || x instanceof Map) return x.size;
    if (typeof x.length === "number") return x.length;
    return Object.keys(x).length;
  };
  G.range = function(a,b,s){
    var start=0, stop, step=1;
    if (b===undefined){ stop=a; } else if (s===undefined){ start=a; stop=b; } else { start=a; stop=b; step=s; }
    var out=[]; if (step>0){ for(var i=start;i<stop;i+=step) out.push(i); } else { for(var i=start;i>stop;i+=step) out.push(i); }
    return out;
  };
  G.enumerate = function(it, start){ start=start||0; var out=[]; var i=start; for (const v of it){ out.push([i++, v]); } return out; };
  G.zip = function(){ var its=[].slice.call(arguments).map(function(x){return Array.from(x);}); var n=Math.min.apply(Math, its.map(function(a){return a.length;})); var out=[]; for(var i=0;i<n;i++) out.push(its.map(function(a){return a[i];})); return out; };
  G.str = function(x){ if (x===null||x===undefined) return x===null?"None":"undefined"; if (x===true) return "true"; if (x===false) return "false"; return String(x); };
  G.repr = G.__repr = function(x){ if (typeof x==="string") return JSON.stringify(x); return String(x); };
  G.int = function(x, base){ if (typeof x==="string") return parseInt(x, base||10); return Math.trunc(Number(x)); };
  G.float = function(x){ return parseFloat(x); };
  G.bool = function(x){ return Boolean(x); };
  G.abs = Math.abs;
  G.round = function(x, n){ if (n===undefined) return Math.round(x); var f=Math.pow(10,n); return Math.round(x*f)/f; };
  G.min = function(){ var a=arguments.length===1&&arguments[0]&&arguments[0][Symbol.iterator]?Array.from(arguments[0]):[].slice.call(arguments); return Math.min.apply(Math,a); };
  G.max = function(){ var a=arguments.length===1&&arguments[0]&&arguments[0][Symbol.iterator]?Array.from(arguments[0]):[].slice.call(arguments); return Math.max.apply(Math,a); };
  G.sum = function(it, start){ var s=start||0; for (const v of it) s+=v; return s; };
  G.sorted = function(it, opts){ var a=Array.from(it); opts=opts||{}; var key=opts.key; a.sort(function(x,y){ var kx=key?key(x):x, ky=key?key(y):y; return kx<ky?-1:kx>ky?1:0; }); if (opts.reverse) a.reverse(); return a; };
  G.reversed = function(it){ return Array.from(it).reverse(); };
  G.any = function(it){ for (const v of it) if (v) return true; return false; };
  G.all = function(it){ for (const v of it) if (!v) return false; return true; };
  G.isinstance = function(x, T){
    if (Array.isArray(T)) return T.some(function(t){ return G.isinstance(x,t); });
    if (T===G.str||T===String) return typeof x==="string";
    if (T===G.int||T===G.float||T===Number) return typeof x==="number";
    if (T===G.bool||T===Boolean) return typeof x==="boolean";
    if (T===Array||T===G.list) return Array.isArray(x);
    if (T===Object||T===G.dict) return x!==null && typeof x==="object" && !Array.isArray(x);
    try { return x instanceof T; } catch(e){ return false; }
  };
  G.list = function(it){ return it===undefined?[]:Array.from(it); };
  G.dict = function(o){ return o===undefined?{}:Object.assign({}, o); };
  G.tuple = function(it){ return it===undefined?[]:Array.from(it); };
  G.__in = function(x, c){
    if (c==null) return false;
    if (typeof c==="string") return c.indexOf(x) !== -1;
    if (Array.isArray(c)) return c.indexOf(x) !== -1;
    if (c instanceof Set || c instanceof Map) return c.has(x);
    return Object.prototype.hasOwnProperty.call(c, x);
  };
  G.__index = function(o, i){ if (typeof o==="string"||Array.isArray(o)) return o.at(i); return o[i]; };
  G.__slice = function(o, lo, hi, st){
    var isStr = typeof o === "string";
    var arr = isStr ? o : o;
    if (st===undefined || st===null || st===1){ var r=o.slice(lo===undefined?0:lo, hi===undefined?undefined:hi); return r; }
    var n=o.length; st=st||1;
    var result=[];
    var start, stop;
    if (st>0){ start=lo===undefined?0:(lo<0?Math.max(n+lo,0):lo); stop=hi===undefined?n:(hi<0?n+hi:Math.min(hi,n)); for(var i=start;i<stop;i+=st) result.push(o[i]); }
    else { start=lo===undefined?n-1:(lo<0?n+lo:Math.min(lo,n-1)); stop=hi===undefined?-1:(hi<0?n+hi:hi); for(var i=start;i>stop;i+=st) result.push(o[i]); }
    return isStr?result.join(""):result;
  };
  G.__matmul = function(a,b){ throw new Error("@ operator not supported"); };
  function mkexc(name, msg){ var e=new Error(msg); e.name=name; e.__pytype=name; return e; }
  G.__mkexc = mkexc;
  ["Exception","ValueError","KeyError","TypeError","RuntimeError","IndexError",
   "AttributeError","ZeroDivisionError","StopIteration","NotImplementedError","AssertionError"]
   .forEach(function(nm){ G[nm] = function(m){ return mkexc(nm, m); }; G[nm].__excName = nm; });
  G.__isexc = function(e, T){
    if (T===G.Exception || T===Error) return true;
    if (T && T.__excName) return e && (e.name===T.__excName || e.__pytype===T.__excName);
    try { return e instanceof T; } catch(_){ return false; }
  };
})();
`;

  // ----------------------------------------------------------------------------
  // Public API
  // ----------------------------------------------------------------------------
  function transpile(source, opts) {
    opts = opts || {};
    const tokens = tokenize(source);
    const ast = parse(tokens);
    return generate(ast);
  }

  function compile(source, opts) {
    return PRELUDE + "\n" + transpile(source, opts);
  }

  function run(source, opts) {
    const js = transpile(source, opts);
    const indirectEval = eval;
    // install prelude once, then run user code at global scope (so def/var become global)
    indirectEval(PRELUDE);
    // name the transpiled code so it appears as a source file in DevTools (breakpoints, stepping)
    const name = (opts && opts.filename) || "inline";
    const tagged = js + "\n//# sourceURL=snakescript/" + name.replace(/[^\w./-]/g, "_") + ".js\n";
    try {
      indirectEval(tagged);
    } catch (e) {
      console.error("[snakescript] runtime error in " + ((opts && opts.filename) || "inline") + ":", e);
      throw e;
    }
  }

  async function _autoboot() {
    if (typeof document === "undefined") return;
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
          run(code, { filename: node.src || "inline" });
        } catch (e) {
          console.error("[snakescript] failed to run script:", e);
        }
      }
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", exec);
    } else {
      exec();
    }
  }

  return { transpile, compile, run, PRELUDE, SnakeSyntaxError, version: VERSION, _autoboot };
});
