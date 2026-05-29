// snakescript semantic token provider.
// Scans <script type="text/python"> blocks in HTML and emits VS Code semantic tokens so the
// embedded Python is coloured like a real .py file under Pylance: parameters, self, function
// definitions, method-vs-property, calls, kwargs, builtins and decorators are distinguished.
const vscode = require("vscode");

const TYPES = ["namespace", "class", "function", "method", "property", "parameter", "variable", "decorator"];
const MODS = ["declaration", "definition", "readonly", "defaultLibrary"];
const legend = new vscode.SemanticTokensLegend(TYPES, MODS);

const KEYWORDS = new Set(["and","or","not","in","is","if","elif","else","for","while","def",
  "class","return","pass","break","continue","lambda","None","True","False","try","except",
  "finally","raise","import","from","as","global","nonlocal","del","yield","async","await",
  "with","assert"]);

// JS/browser globals kept verbatim in snakescript
const GLOBAL_OBJECTS = new Set(["document","window","console","Math","JSON","localStorage",
  "sessionStorage","navigator","location","history","globalThis","screen","performance"]);
const CONSTRUCTORS = new Set(["Date","Set","Map","WeakMap","WeakSet","RegExp","Promise","Object",
  "Array","Number","String","Boolean","Error","Symbol","Proxy","Reflect","Intl"]);
const GLOBAL_FUNCS = new Set(["fetch","setTimeout","setInterval","clearTimeout","clearInterval",
  "requestAnimationFrame","cancelAnimationFrame","parseInt","parseFloat","isNaN","isFinite",
  "encodeURIComponent","decodeURIComponent","structuredClone","queueMicrotask","atob","btoa"]);
// snakescript / Python builtins
const BUILTIN_FUNCS = new Set(["print","len","range","enumerate","zip","map","filter","sorted",
  "reversed","sum","min","max","abs","round","int","float","str","bool","list","dict","tuple",
  "set","any","all","isinstance","repr","new_","type_of","ord","chr","hasattr","getattr"]);

const RE_REGION = /<script\b[^>]*\btype\s*=\s*['"](?:text|application)\/(?:python|snakescript)['"][^>]*>([\s\S]*?)<\/script>/gi;

const MULTI_OPS = ["**=","//=",">>=","<<=","...","**","//","<<",">>","<=",">=","==","!=","->",":=",
  "+=","-=","*=","/=","%=","&=","|=","^=","&&","||","??","?."];

function isIdStart(c) { return /[A-Za-z_$]/.test(c); }
function isIdChar(c) { return /[A-Za-z0-9_$]/.test(c); }

// Tokenize a code span s[start,end) into {kind:'name'|'kw'|'num'|'op', text, off}.
// Strings and comments are skipped; f-string interpolations are scanned recursively.
function scanCode(s, start, end, out) {
  let i = start;
  while (i < end) {
    const c = s[i];
    if (c === " " || c === "\t" || c === "\r" || c === "\n") { i++; continue; }
    if (c === "#") { while (i < end && s[i] !== "\n") i++; continue; }
    const str = tryString(s, i, end);
    if (str) { i = readString(s, i, end, out); continue; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(s[i + 1] || ""))) {
      let j = i + 1;
      while (j < end && /[0-9a-fA-FxXoObB._eE+\-]/.test(s[j]) && !(s[j] === "+" || s[j] === "-" ? !/[eE]/.test(s[j - 1]) : false)) j++;
      // simpler: consume number-ish run
      j = i; while (j < end && /[0-9a-fA-F._xXoObBeE]/.test(s[j])) j++;
      out.push({ kind: "num", text: s.slice(i, j), off: i }); i = j; continue;
    }
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < end && isIdChar(s[j])) j++;
      const text = s.slice(i, j);
      out.push({ kind: KEYWORDS.has(text) ? "kw" : "name", text, off: i });
      i = j; continue;
    }
    // operator (greedy multi-char)
    let matched = null;
    for (const op of MULTI_OPS) { if (s.startsWith(op, i)) { matched = op; break; } }
    if (matched) { out.push({ kind: "op", text: matched, off: i }); i += matched.length; continue; }
    out.push({ kind: "op", text: c, off: i }); i++;
  }
}

function tryString(s, i, end) {
  const m = /^[rbfuRBFU]{0,3}('''|"""|'|")/.exec(s.slice(i, i + 6));
  return m ? { prefix: m[0].slice(0, -m[1].length).toLowerCase(), quote: m[1] } : null;
}

// Read a string starting at i; push interpolation tokens for f-strings. Returns index after it.
function readString(s, i, end, out) {
  const info = tryString(s, i, end);
  const isF = info.prefix.includes("f");
  i += info.prefix.length;
  const quote = info.quote;
  i += quote.length;
  while (i < end) {
    if (s.startsWith(quote, i)) { i += quote.length; break; }
    if (s[i] === "\\") { i += 2; continue; }
    if (isF && s[i] === "{" && s[i + 1] === "{") { i += 2; continue; }
    if (isF && s[i] === "}" && s[i + 1] === "}") { i += 2; continue; }
    if (isF && s[i] === "{") {
      // interpolation: find matching } at depth 0, with code ending at top-level ':' spec or '!conv'
      let j = i + 1, depth = 0, exprEnd = -1, strq = null;
      while (j < end) {
        const ch = s[j];
        if (strq) { if (ch === "\\") { j += 2; continue; } if (ch === strq) strq = null; j++; continue; }
        if (ch === "'" || ch === '"') { strq = ch; j++; continue; }
        if (ch === "(" || ch === "[" || ch === "{") { depth++; j++; continue; }
        if (ch === ")" || ch === "]") { depth--; j++; continue; }
        if (ch === "}") { if (depth === 0) { if (exprEnd < 0) exprEnd = j; break; } depth--; j++; continue; }
        if (depth === 0 && ch === ":" && exprEnd < 0) { exprEnd = j; j++; continue; }
        if (depth === 0 && ch === "!" && /[rsa]/.test(s[j + 1] || "") && (s[j + 2] === "}" || s[j + 2] === ":") && exprEnd < 0) { exprEnd = j; j++; continue; }
        j++;
      }
      if (exprEnd < 0) exprEnd = j;
      scanCode(s, i + 1, exprEnd, out);
      i = (j < end ? j + 1 : end); // skip past closing }
      continue;
    }
    i++;
  }
  return i;
}

function buildParamSet(toks) {
  const params = new Set();
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.kind !== "kw" || (t.text !== "def" && t.text !== "lambda")) continue;
    if (t.text === "def") {
      let j = k + 1;
      if (toks[j] && toks[j].kind === "name") j++; // function name
      if (!(toks[j] && toks[j].kind === "op" && toks[j].text === "(")) continue;
      j++; let depth = 1, expect = true;
      while (j < toks.length && depth > 0) {
        const u = toks[j];
        if (u.kind === "op") {
          if (u.text === "(" || u.text === "[" || u.text === "{") depth++;
          else if (u.text === ")" || u.text === "]" || u.text === "}") { depth--; if (depth === 0) break; }
          else if (depth === 1 && u.text === ",") expect = true;
          else if (depth === 1 && (u.text === "=" || u.text === ":")) expect = false;
        } else if (u.kind === "name" && depth === 1 && expect) { params.add(u.off); expect = false; }
        j++;
      }
    } else { // lambda
      let j = k + 1, depth = 0, expect = true;
      while (j < toks.length) {
        const u = toks[j];
        if (u.kind === "op") {
          if (u.text === "(" || u.text === "[" || u.text === "{") depth++;
          else if (u.text === ")" || u.text === "]" || u.text === "}") depth--;
          else if (depth === 0 && u.text === ":") break;
          else if (depth === 0 && u.text === ",") expect = true;
          else if (depth === 0 && u.text === "=") expect = false;
        } else if (u.kind === "name" && depth === 0 && expect) { params.add(u.off); expect = false; }
        j++;
      }
    }
  }
  return params;
}

function classify(content, contentStart, document, builder) {
  const toks = [];
  scanCode(content, 0, content.length, toks);
  // scanCode may emit tokens out of order (f-string interpolations); sort by offset.
  toks.sort((a, b) => a.off - b.off);
  const params = buildParamSet(toks);

  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.kind !== "name") continue;
    const prev = toks[k - 1];
    const next = toks[k + 1];
    const afterDot = prev && prev.kind === "op" && prev.text === ".";
    const isCall = next && next.kind === "op" && next.text === "(";
    const beforeDot = next && next.kind === "op" && next.text === ".";
    let type = "variable", mods = [];

    if (prev && prev.kind === "kw" && prev.text === "def") { type = "function"; mods = ["definition"]; }
    else if (prev && prev.kind === "kw" && prev.text === "class") { type = "class"; mods = ["definition"]; }
    else if (prev && prev.kind === "op" && prev.text === "@") { type = "decorator"; }
    else if (params.has(t.off)) { type = "parameter"; mods = ["declaration"]; }
    else if (t.text === "self" || t.text === "cls") { type = "parameter"; }
    else if (afterDot) { type = isCall ? "method" : "property"; }
    else if (GLOBAL_OBJECTS.has(t.text)) { type = "namespace"; mods = ["defaultLibrary"]; }
    else if (CONSTRUCTORS.has(t.text)) { type = "class"; mods = ["defaultLibrary"]; }
    else if (GLOBAL_FUNCS.has(t.text)) { type = "function"; mods = ["defaultLibrary"]; }
    else if (BUILTIN_FUNCS.has(t.text)) { type = "function"; mods = ["defaultLibrary"]; }
    else if (isCall) { type = "function"; }
    else if (next && next.kind === "op" && next.text === "=" && prev && prev.kind === "op" && (prev.text === "(" || prev.text === ",")) { type = "parameter"; }
    else { type = "variable"; }

    const absStart = contentStart + t.off;
    const start = document.positionAt(absStart);
    const endPos = document.positionAt(absStart + t.text.length);
    try { builder.push(new vscode.Range(start, endPos), type, mods); } catch (_) {}
  }
}

const provider = {
  provideDocumentSemanticTokens(document) {
    const builder = new vscode.SemanticTokensBuilder(legend);
    const text = document.getText();
    let m;
    RE_REGION.lastIndex = 0;
    while ((m = RE_REGION.exec(text)) !== null) {
      const content = m[1];
      const contentStart = m.index + m[0].indexOf(">", 0) + 1;
      try { classify(content, contentStart, document, builder); } catch (_) {}
    }
    return builder.build();
  },
};

function activate(context) {
  for (const lang of ["html", "vue", "php"]) {
    context.subscriptions.push(
      vscode.languages.registerDocumentSemanticTokensProvider({ language: lang }, provider, legend)
    );
  }
}
function deactivate() {}

module.exports = { activate, deactivate };
