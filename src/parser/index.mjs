// =============================================================================
// src/parser/index.mjs  —  [M-parser]
//
// Recursive-descent + Pratt-style layered-precedence parser for snakescript.
//
// PORTED behavior-preservingly from the monolith src/snakescript.js (lines
// 321-979). The grammar is UNCHANGED. The ONE additive change vs. the monolith:
// `import ...` / `from ... import ...` statements are no longer silently
// dropped to `{type:"Import"}` — they now build the real Import / ImportFrom AST
// nodes per the M-contract shapes, so a downstream import bridge can lower them.
//
// PUBLIC API:
//   parse(tokens) -> Module AST = mk(NT.Module, { body: [...stmts] })
//
// Every node uses the shared M-contract vocabulary (NT) and the mk() factory.
// `mk(type, props)` returns `{ type, ...props }`, so the emitted node objects are
// byte-identical to the literal `{ type: "...", ... }` objects the monolith
// produced — the codegen reads node fields by exactly these names.
// =============================================================================

import { KEYWORDS, SnakeSyntaxError } from "../errors.mjs";
import { NT, mk, is } from "./ast.mjs";

/**
 * Parse a token stream (as produced by the lexer) into a Module AST.
 *
 * @param {Array<{type:string, value:any, line:number, col:number, parts?:any}>} tokens
 *        Token stream terminated by an EOF token. Tokens carry INDENT/DEDENT/
 *        NEWLINE structure; FSTRING tokens carry a structured `.parts` array.
 * @returns {{type:'Module', body:Array}} the module AST.
 */
export function parse(tokens) {
  let p = 0;

  // ---- token cursor helpers --------------------------------------------------
  function peek(o = 0) { return tokens[p + o]; }
  function at(type, value) {
    const t = tokens[p];
    return t.type === type && (value === undefined || t.value === value);
  }
  function atKw(v) { return at("KEYWORD", v); }
  function atOp(v) { return at("OP", v); }
  function atOp2(o, v) { const t = peek(o); return t && t.type === "OP" && t.value === v; }
  function next() { return tokens[p++]; }
  function eat(type, value) {
    const t = tokens[p];
    if (t.type !== type || (value !== undefined && t.value !== value))
      throw new SnakeSyntaxError(`expected ${value || type} but got '${t.value}'`, t.line, t.col);
    return tokens[p++];
  }
  function eatOp(v) { return eat("OP", v); }
  function skipNewlines() { while (at("NEWLINE")) next(); }

  // ---- program ---------------------------------------------------------------
  function parseProgram() {
    const body = [];
    skipNewlines();
    while (!at("EOF")) {
      body.push(parseStatement());
      skipNewlines();
    }
    return mk(NT.Module, { body });
  }

  // ---- block / suite ---------------------------------------------------------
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

  // ---- statements ------------------------------------------------------------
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
      return mk(NT.Block, { body });
    }
    if (at("NEWLINE")) next();
    return stmt;
  }

  function parseSimpleStatement() {
    if (atKw("return")) {
      next();
      let value = null;
      if (!at("NEWLINE") && !atOp(";") && !at("EOF") && !at("DEDENT")) value = parseExprList();
      return mk(NT.Return, { value });
    }
    if (atKw("pass")) { next(); return mk(NT.Pass, {}); }
    if (atKw("break")) { next(); return mk(NT.Break, {}); }
    if (atKw("continue")) { next(); return mk(NT.Continue, {}); }
    if (atKw("raise")) {
      next();
      let exc = null, cause = null;
      if (!at("NEWLINE") && !atOp(";") && !at("EOF") && !at("DEDENT")) {
        exc = parseExpression();
        if (atKw("from")) { next(); cause = parseExpression(); }
      }
      return mk(NT.Raise, { exc, cause });
    }
    if (atKw("global") || atKw("nonlocal")) {
      const kind = next().value;
      const names = [eat("NAME").value];
      while (atOp(",")) { next(); names.push(eat("NAME").value); }
      return mk(NT.Global, { kind, names });
    }
    if (atKw("del")) {
      next();
      const targets = [parseExpression()];
      while (atOp(",")) { next(); targets.push(parseExpression()); }
      return mk(NT.Del, { targets });
    }
    if (atKw("import")) return parseImport();
    if (atKw("from")) return parseFromImport();
    if (atKw("assert")) {
      next();
      const test = parseExpression();
      let msg = null;
      if (atOp(",")) { next(); msg = parseExpression(); }
      return mk(NT.Assert, { test, msg });
    }
    // expression / assignment
    return parseExprStatement();
  }

  // ---- import / from-import (the ONE additive change vs. the monolith) --------
  //
  // The monolith swallowed the rest of the logical line and returned a bare
  // `{type:"Import"}` no-op. We now build real, structured Import / ImportFrom
  // nodes per the M-contract:
  //
  //   import a.b.c            -> Import { names:[{module:'a.b.c', alias:null}] }
  //   import os.path as p     -> Import { names:[{module:'os.path', alias:'p'}] }
  //   import a, b as c        -> Import { names:[{module:'a',alias:null},
  //                                              {module:'b',alias:'c'}] }
  //   from m import x, y as z -> ImportFrom { module:'m',
  //                                names:[{name:'x',alias:null},
  //                                       {name:'y',alias:'z'}], star:false }
  //   from m import *         -> ImportFrom { module:'m', names:[], star:true }
  //   from m import (a, b)    -> ImportFrom { module:'m',
  //                                names:[{name:'a'...},{name:'b'...}], star:false }
  //
  // A "dotted name" is one-or-more NAME tokens joined by '.' operators. We read
  // identifiers as NAME tokens; if a Python keyword ever shows up as a path
  // segment the lexer would have tagged it KEYWORD, so we only accept NAME here,
  // matching the rest of the parser's identifier handling.

  /** Read a dotted module path like `a.b.c`, returning the joined string. */
  function parseDottedName() {
    const parts = [eat("NAME").value];
    while (atOp(".")) { next(); parts.push(eat("NAME").value); }
    return parts.join(".");
  }

  function parseImport() {
    eat("KEYWORD", "import");
    const names = [];
    do {
      const module = parseDottedName();
      let alias = null;
      if (atKw("as")) { next(); alias = eat("NAME").value; }
      names.push({ module, alias });
    } while (atOp(",") && next());
    return mk(NT.Import, { names });
  }

  function parseFromImport() {
    eat("KEYWORD", "from");
    // Module spec may be a dotted name, optionally prefixed by leading dots for
    // relative imports (e.g. `from . import x`, `from ..pkg import y`). We
    // capture any leading-dot prefix so the module string round-trips faithfully.
    let dots = "";
    while (atOp(".") || atOp("...")) { dots += next().value; }
    let module = dots;
    if (at("NAME")) module += parseDottedName();
    eat("KEYWORD", "import");
    let star = false;
    const names = [];
    if (atOp("*")) {
      next();
      star = true;
    } else {
      const parenthesized = atOp("(");
      if (parenthesized) next();
      do {
        if (parenthesized && atOp(")")) break; // trailing comma before ')'
        const name = eat("NAME").value;
        let alias = null;
        if (atKw("as")) { next(); alias = eat("NAME").value; }
        names.push({ name, alias });
      } while (atOp(",") && next());
      if (parenthesized) eatOp(")");
    }
    return mk(NT.ImportFrom, { module, names, star });
  }

  // ---- expression-statement / assignment -------------------------------------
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
      return mk(NT.Tuple, { elts });
    }
    return first;
  }

  function parseExprStatement() {
    const first = parseTargetOrExpr();
    // augmented assignment
    if (at("OP") && /^(\+=|-=|\*=|\/=|\/\/=|%=|\*\*=|&=|\|=|\^=|<<=|>>=)$/.test(peek().value)) {
      const op = next().value;
      const value = parseExprList();
      return mk(NT.AugAssign, { target: first, op, value });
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
      return mk(NT.Assign, { targets, value });
    }
    return mk(NT.Expr, { expr: first });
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
      return mk(NT.Tuple, { elts });
    }
    return first;
  }
  function parseStarTargetOrExpr() {
    if (atOp("*")) { next(); return mk(NT.Starred, { value: parseExpression() }); }
    return parseExpression();
  }

  // ---- compound statements ---------------------------------------------------
  function parseFuncDef() {
    eat("KEYWORD", "def");
    const name = eat("NAME").value;
    const params = parseParams();
    // optional return annotation
    if (atOp("->")) { next(); parseExpression(); }
    eatOp(":");
    const body = parseBlock();
    return mk(NT.FunctionDef, { name, params, body });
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
    return mk(NT.ClassDef, { name, bases, body });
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
    return mk(NT.If, { test, body, orelse });
  }
  function parseElif() {
    eat("KEYWORD", "elif");
    const test = parseExpression();
    eatOp(":");
    const body = parseBlock();
    let orelse = [];
    if (atKw("elif")) orelse = [parseElif()];
    else if (atKw("else")) { next(); eatOp(":"); orelse = parseBlock(); }
    return mk(NT.If, { test, body, orelse });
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
    return mk(NT.For, { target, iter, body, orelse });
  }
  // for/comprehension targets: parse postfix expressions only, so the `in`
  // keyword that follows is NOT swallowed as a comparison operator.
  function parseTargetAtom() {
    if (atOp("*")) { next(); return mk(NT.Starred, { value: parseTargetAtom() }); }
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
      return mk(NT.Tuple, { elts });
    }
    return first;
  }

  function parseWhile() {
    eat("KEYWORD", "while");
    const test = parseExpression();
    eatOp(":");
    const body = parseBlock();
    return mk(NT.While, { test, body });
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
    return mk(NT.Try, { body, handlers, orelse, finalbody });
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
    return mk(NT.With, { items, body });
  }

  // ---- expressions (layered precedence) --------------------------------------
  function parseExpression() { return parseTest(); }

  function parseTest() {
    if (atKw("lambda")) return parseLambda();
    const expr = parseOrTest();
    if (atKw("if")) {
      next();
      const cond = parseOrTest();
      eat("KEYWORD", "else");
      const orelse = parseTest();
      return mk(NT.Conditional, { body: expr, test: cond, orelse });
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
    return mk(NT.Lambda, { params, body });
  }

  function parseOrTest() {
    let left = parseAndTest();
    while (atKw("or")) { next(); left = mk(NT.BoolOp, { op: "||", left, right: parseAndTest() }); }
    return left;
  }
  function parseAndTest() {
    let left = parseNotTest();
    while (atKw("and")) { next(); left = mk(NT.BoolOp, { op: "&&", left, right: parseNotTest() }); }
    return left;
  }
  function parseNotTest() {
    if (atKw("not")) { next(); return mk(NT.UnaryOp, { op: "!", operand: parseNotTest() }); }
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
    return mk(NT.Compare, { left, ops, comparators: comps });
  }
  function parseBitOr() {
    let left = parseBitXor();
    while (atOp("|")) { next(); left = mk(NT.BinOp, { op: "|", left, right: parseBitXor() }); }
    return left;
  }
  function parseBitXor() {
    let left = parseBitAnd();
    while (atOp("^")) { next(); left = mk(NT.BinOp, { op: "^", left, right: parseBitAnd() }); }
    return left;
  }
  function parseBitAnd() {
    let left = parseShift();
    while (atOp("&")) { next(); left = mk(NT.BinOp, { op: "&", left, right: parseShift() }); }
    return left;
  }
  function parseShift() {
    let left = parseArith();
    while (atOp("<<") || atOp(">>")) { const op = next().value; left = mk(NT.BinOp, { op, left, right: parseArith() }); }
    return left;
  }
  function parseArith() {
    let left = parseTerm();
    while (atOp("+") || atOp("-")) { const op = next().value; left = mk(NT.BinOp, { op, left, right: parseTerm() }); }
    return left;
  }
  function parseTerm() {
    let left = parseFactor();
    while (atOp("*") || atOp("/") || atOp("//") || atOp("%") || atOp("@")) {
      const op = next().value; left = mk(NT.BinOp, { op, left, right: parseFactor() });
    }
    return left;
  }
  function parseFactor() {
    if (atOp("+") || atOp("-") || atOp("~")) { const op = next().value; return mk(NT.UnaryOp, { op, operand: parseFactor() }); }
    return parsePower();
  }
  function parsePower() {
    const base = parseAwait();
    if (atOp("**")) { next(); return mk(NT.BinOp, { op: "**", left: base, right: parseFactor() }); }
    return base;
  }
  function parseAwait() {
    if (atKw("await")) { next(); return mk(NT.Await, { value: parseAwait() }); }
    if (atKw("yield")) {
      next();
      let delegate = false;
      if (at("NAME", "from")) { next(); delegate = true; }
      let value = null;
      if (!at("NEWLINE") && !atOp(")") && !atOp("]") && !atOp("}") && !at("EOF") && !atOp(";"))
        value = parseExprList();
      return mk(NT.Yield, { value, delegate });
    }
    return parsePostfix();
  }
  function parsePostfix() {
    let node = parseAtom();
    while (true) {
      if (atOp(".")) {
        next();
        const attr = eat("NAME").value;
        node = mk(NT.Attribute, { obj: node, attr });
      } else if (atOp("(")) {
        node = mk(NT.Call, { func: node, args: parseCallArgs() });
      } else if (atOp("[")) {
        next();
        const sub = parseSubscript();
        eatOp("]");
        node = mk(NT.Subscript, { obj: node, index: sub });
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
    if (isSlice) return mk(NT.Slice, { lower, upper, step });
    return lower;
  }

  function parseAtom() {
    const t = peek();
    if (t.type === "NUMBER") { next(); return mk(NT.Num, { value: t.value }); }
    if (t.type === "STRING") {
      next();
      let node = mk(NT.Str, { value: t.value });
      // adjacent string concatenation
      while (at("STRING") || at("FSTRING")) {
        const nx = next();
        const rhs = nx.type === "STRING" ? mk(NT.Str, { value: nx.value }) : mk(NT.FString, { parts: nx.parts });
        node = mk(NT.BinOp, { op: "+", left: node, right: rhs, _concat: true });
      }
      return node;
    }
    if (t.type === "FSTRING") {
      next();
      let node = mk(NT.FString, { parts: t.parts });
      while (at("STRING") || at("FSTRING")) {
        const nx = next();
        const rhs = nx.type === "STRING" ? mk(NT.Str, { value: nx.value }) : mk(NT.FString, { parts: nx.parts });
        node = mk(NT.BinOp, { op: "+", left: node, right: rhs, _concat: true });
      }
      return node;
    }
    if (t.type === "NAME") { next(); return mk(NT.Name, { id: t.value }); }
    if (atKw("None")) { next(); return mk(NT.Literal, { value: "null" }); }
    if (atKw("True")) { next(); return mk(NT.Literal, { value: "true" }); }
    if (atKw("False")) { next(); return mk(NT.Literal, { value: "false" }); }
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
    if (atOp(")")) { next(); return mk(NT.Tuple, { elts: [] }); }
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
      return mk(NT.Tuple, { elts });
    }
    eatOp(")");
    return mk(NT.Group, { value: first });
  }

  function parseListOrComp() {
    eatOp("[");
    if (atOp("]")) { next(); return mk(NT.List, { elts: [] }); }
    const first = atOp("*") ? parseStarTargetOrExpr() : parseTest();
    if (atKw("for")) {
      const comp = parseCompFrom(first, "list");
      eatOp("]");
      return comp;
    }
    const elts = [first];
    while (atOp(",")) { next(); if (atOp("]")) break; elts.push(atOp("*") ? parseStarTargetOrExpr() : parseTest()); }
    eatOp("]");
    return mk(NT.List, { elts });
  }

  function parseDictOrSet() {
    eatOp("{");
    if (atOp("}")) { next(); return mk(NT.Dict, { keys: [], values: [] }); }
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
    return mk(NT.Set, { elts });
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
    return mk(NT.Dict, { keys, values });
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
    return mk(NT.Comprehension, { kind, elt, generators });
  }

  return parseProgram();
}

// Re-export contract symbols so consumers that already depend on parser/index
// can reach the shared vocabulary without a second import. (Pure convenience;
// these are the SAME objects from ast.mjs — not redefinitions.)
export { NT, mk, is, KEYWORDS, SnakeSyntaxError };
