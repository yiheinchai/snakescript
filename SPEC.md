# snakescript transpiler — SPEC

snakescript lets you write Python *syntax* inside `<script type="text/python">` and
runs it in the browser. It is **not** an interpreter and **not** Pyodide. It is a
**purely syntactic** Python→JavaScript transpiler: Python language constructs become the
equivalent JS constructs, while **every identifier, member access, call target and
browser API token passes through untouched**.

That single rule is what makes the DX "exactly like JavaScript":

```python
btn = document.getElementById("go")          # document.getElementById("go")
def on_click(e):                              # function on_click(e){
    console.log("hit", e.target.dataset.id)  #   console.log("hit", e.target.dataset.id)
    el.classList.toggle("active", n > 0)     #   el.classList.toggle("active", n > 0)
btn.addEventListener("click", on_click)       # btn.addEventListener("click", on_click)
data = await fetch(url).then(lambda r: r.json()) # await fetch(url).then(r => r.json())
```

Because the output **is** JavaScript and runs as JavaScript, **all runtime semantics are
JS semantics** (truthiness, `===`, number division, prototype methods). We never
reimplement Python's standard library. We only map *syntax*.

---

## 1. Module shape

`src/snakescript.js` is a single dependency-free file usable in 3 ways:

1. **Browser auto-run** — when loaded via `<script src="…/snakescript.js">`, on
   `DOMContentLoaded` it finds every `<script type="text/python">` (inline or `src=`),
   transpiles, wraps in an `async` IIFE, and `eval`s it in global scope, in document order.
2. **Browser API** — exposes `window.snakescript = { transpile, run, version }`.
3. **Node/CommonJS+ESM** — `module.exports = { transpile }` and also works when imported
   from an `.mjs` via `createRequire`. `bin/ssc.mjs` is the CLI: `node bin/ssc.mjs file.py`.

`transpile(source: string, opts?: {filename?: string}) -> string` returns JS text.
On a syntax error it throws `SnakeSyntaxError` with `{message, line, col}`.

---

## 2. Pipeline

`source → tokenize → parse → generate → js`

### 2.1 Tokenizer

Produces a flat token list. Token types:
`NEWLINE, INDENT, DEDENT, NAME, NUMBER, STRING, FSTRING, OP, KEYWORD, EOF`.

Rules:
- **Indentation**: track an indent stack. A logical line's leading whitespace, compared to
  the stack top, emits `INDENT` (push) or one/more `DEDENT` (pop). Tabs = error (require spaces) —
  but be lenient: treat a tab as 8 cols. Blank lines and comment-only lines emit nothing.
- **Line continuation**: implicit inside `() [] {}` (track bracket depth — no NEWLINE while
  depth > 0); explicit with trailing `\`.
- **Comments**: `#` to end of line, dropped. (Allow `#` inside strings.)
- **Numbers**: int, float, `1e3`, `0x..`, `0b..`, `_` separators, leading-dot floats.
- **Strings**: `'...'`, `"..."`, triple `'''…'''`/`"""…"""`. Prefixes (case-insensitive,
  any order): `r` raw, `b` (treat as normal str), `f`/`rf`/`fr` → FSTRING. Escapes pass
  through to JS unchanged **except** we must re-quote safely (see codegen).
- **f-strings** are tokenized as a STRUCTURED token: a list of parts, each either
  `{type:"text", value}` or `{type:"expr", tokens|source, conv?, spec?}`. Parse `{` … `}`
  honoring nested brackets, `{{`/`}}` literal-brace escapes, and `!r`/`!s` conversions and
  `:spec` format specs (capture spec text; only a minimal set is honored, see codegen).
- **Keywords**: `and or not in is if elif else for while def return pass break continue
  None True False lambda class try except finally raise import from as global nonlocal del
  yield async await with assert`.
- **Operators** (longest-match): `** // << >> <= >= == != -> := ... + - * / % @ & | ^ ~ <
  > = ( ) [ ] { } , : . ;` and augmented `+= -= *= /= //= %= **= &= |= ^= <<= >>=`.

### 2.2 Parser

Recursive-descent producing an AST (plain objects with `type`). Pratt/precedence for
expressions. Track `(line,col)` on nodes for errors. Supported grammar — **statements**:

- `assign`: targets `=` value (chained `a = b = v`); tuple/list **destructuring**
  `a, b = …` / `[a, b] = …` / `a, *rest = …`; subscript/attr targets.
- `augassign`: `x += 1` etc.
- `exprstmt`
- `if / elif* / else`
- `while [else]`  (ignore `else` on loops → treat as always-run-after; for our subset, error if used)
- `for target in iter [else]`
- `funcdef`: `[async] def name(params): body`. Params: positional, defaults,
  `*args`, `**kwargs`, keyword-only after `*`. Decorators (`@expr` lines) supported:
  apply as `name = deco(name)` after definition.
- `return [expr]`, `pass`, `break`, `continue`
- `try / except [Type [as name]]* / else? / finally?`
- `raise [expr]`
- `with expr [as name]:` → best-effort (call `__enter__`/`__exit__`? NO — for our subset,
  only support `with` rarely; emit a try/finally that calls `.close?.()`. Document as limited.)
- `global` / `nonlocal` → **no-op** (JS scoping via `var`/closure handles it; see codegen).
- `del x` → `delete x` (member/subscript) ; for a bare name, emit `x = undefined`.
- `import` / `from … import …` → **stripped** with a warning comment (browser has no modules
  here; APIs are globals). `import x as y` likewise stripped.
- `assert cond[, msg]` → `if(!(cond)) throw new Error(msg||"AssertionError")`
- `class` (see §4 — minimal support).

**Expressions**:
- literals: number, string, fstring, `None/True/False`, list `[…]`, dict `{k:v}`,
  set `{a,b}` (→ `new Set([…])`), tuple `(a,b)` (→ array `[a,b]`; parenthesized single
  expr is just grouping).
- name, attribute `a.b`, subscript `a[b]`, **slice** `a[i:j:k]`.
- call `f(a, b=1, *xs, **kw)`.
- unary `+ - ~ not`, binary arithmetic `+ - * / % ** // @`, bitwise `& | ^ << >>`,
  boolean `and or`, comparisons incl. **chained** (`a < b < c`) and `in / not in / is /
  is not`.
- ternary `a if c else b`.
- `lambda params: expr`.
- comprehensions: list `[e for x in it if c]`, set `{e for …}`, dict `{k:v for …}`,
  generator `(e for …)` (treated like a list comp). Multiple `for`/`if` clauses.
- `await expr`, `yield`/`yield from` (only inside `async`/generator; generators →
  `function*`).
- walrus `:=` → assignment expression (emit `(x = v)`).
- f-string (already structured by tokenizer).

### 2.3 Code generator

Emits readable JS with 2-space indentation. Wrap whole program so top-level `await` is
legal (the loader wraps each script in `(async () => { … })().catch(...)`).

---

## 3. Mapping table (Python → JS)

| Python | JavaScript |
|---|---|
| `def f(a, b=2):` | `function f(a, b=2){ … }` |
| `async def f():` | `async function f(){ … }` |
| `lambda x: x+1` | `(x) => x + 1` |
| `if c:` / `elif` / `else` | `if(c){}` / `else if(c){}` / `else{}` |
| `for x in it:` | `for (const x of it){}` |
| `for i in range(a,b,s):` | `for (let i=a; i<b; i+=s){}` (s default 1; handle 1-arg `range(n)` and negative step `<`/`>`) |
| `for k in range_like` general | `range()` builtin returns a real Array, so `for…of` works too |
| `while c:` | `while(c){}` |
| `x and y` / `x or y` / `not x` | `x && y` / `x \|\| y` / `!(x)` |
| `==` `!=` | `===` `!==` |
| `is` / `is not` | `===` / `!==` |
| `a < b < c` | `(a < b && b < c)` |
| `x in arr` | `__in(x, arr)` (runtime: array→includes, string→includes, obj→`x in obj`, Set→has) |
| `x not in arr` | `!__in(x, arr)` |
| `a if c else b` | `(c ? a : b)` |
| `None` `True` `False` | `null` `true` `false` |
| `[a, b] = v` / `a, b = v` | `let [a, b] = v` (destructuring; `*rest`→`...rest`) |
| `a, b = b, a` | `[a, b] = [b, a]` |
| `{ "k": v }` | `{ "k": v }` (dict→object; non-literal key `{k: v}`→`{[k]: v}`) |
| `{a, b}` | `new Set([a, b])` |
| `(a, b)` | `[a, b]` (tuple→array) |
| `f"{x:.2f} {y!r}"` | template literal (see §5) |
| `a[i:j]` | `__slice(a, i, j)` (runtime; supports neg + step) — but `a[i:j]` with simple pos ints may emit `a.slice(i,j)` |
| `a[-1]` | `__index(a, -1)` → `a.at(-1)`; positive literal/var index stays `a[i]` |
| `x ** y` | `(x ** y)` |
| `a // b` | `Math.floor(a / b)` |
| `del a.b` / `del a[b]` | `delete a.b` / `delete a[b]` |
| `raise E(msg)` | `throw E(msg)` (note: no `new` — see §6 builtins map errors) |
| `try/except E as e:` | `try{}catch(e){ … }` (multiple excepts → `if(e instanceof E)` chain; bare except = catch-all) |
| `try/finally` | `try{}finally{}` |
| `global`/`nonlocal`/`import` | stripped (no-op) |
| `pass` | `;` (empty) |
| `assert c, m` | `if(!(c)) throw new Error(m)` |
| comprehension `[e for x in it if c]` | `it.filter((x)=>c).map((x)=>e)` when single clause; otherwise a runtime `__comp` IIFE accumulator |

### Variable declarations (critical)

Python has no `var/let/const`. We must emit declarations. Strategy:
- Per **function/module scope**, track names that are assigned (assignment targets, `for`
  targets, function params already declared, `def`/`class` names, walrus, except-as,
  comprehension vars are block-scoped to their IIFE/arrow so excluded).
- The **first** assignment to a name in a scope emits `let NAME = …`; subsequent
  assignments emit `NAME = …`.
- `for (const x of it)` and `for (let i=…)` declare their own target (don't also `let` it).
- Destructuring first-occurrence emits `let [a,b] = …`.
- This yields function-scoped-ish behavior matching Python while staying valid JS. Closures
  over loop variables: `for…of` uses `const` per-iteration (safe); `range` loops use `let`
  (matches Python's single binding — document the rare closure-in-range caveat).
- Hoisting: `def`/`class` and any name assigned anywhere in the scope are effectively
  available; because we `let` at first *textual* assignment, forward references to a
  not-yet-assigned name behave like JS TDZ. The Omnimed code defines before use, so OK.

---

## 4. Classes (minimal)

```python
class Foo(Bar):
    def __init__(self, x):
        self.x = x
    def go(self):
        return self.x
```
→
```js
class Foo extends Bar {
  constructor(x){ super(...arguments); this.x = x; }   // super only if base present
  go(){ return this.x; }
}
```
- `__init__`→`constructor`; first param of every method is the receiver and is **dropped**
  from the JS param list; references to it inside the body are rewritten to `this`.
- `self` is conventional; use the actual first-param name. `cls`/`@classmethod`,
  `@staticmethod`, `@property` → supported best-effort (`static`, getter). The Omnimed app
  uses **no classes**, so this is low priority but must not crash if present.

---

## 5. f-strings (the hard part)

Tokenizer splits an f-string into ordered parts. Codegen emits a **template literal**:

- text parts: emit verbatim into the backtick body, but escape `` ` ``, `\`, and `${`
  sequences that are *literal* (i.e. `$` followed by `{` in source text → `\${`).
- `{{` / `}}` → literal `{` / `}`.
- expr parts: `${ <transpiled-expr> }`. The expr's tokens are parsed by the **same parser**
  and generated by the **same codegen** (recursive). So
  `f"{names[s] or s}"` → `` `${names[s] || s}` ``, and
  `f"{'a' if cond else 'b'}"` → `` `${cond ? 'a' : 'b'}` ``.
- conversions: `!r` → wrap expr in `__repr(...)` ; `!s` → `String(...)`.
- format spec: support a **minimal** practical set used by the app, else fall back to
  `String(expr)`:
  - `:.Nf` → `Number(expr).toFixed(N)`
  - `:,` → `Number(expr).toLocaleString()`
  - `:Nd` / `:0Nd` zero/space pad → `String(expr).padStart(N, '0'|' ')`
  - unknown spec → `String(expr)` (document the limitation)
- Multi-line triple-quoted f-strings map naturally to multi-line template literals.
- Nested f-strings inside interpolations (e.g. `${arr.map(lambda x: f"...")}`) work because
  the inner expr is transpiled recursively, producing a nested backtick literal.

---

## 6. Builtins shim (`__ss` runtime, prepended once)

A small set of Python builtins that have no 1:1 JS token. Implemented as real JS functions
injected into scope (via a prelude). Keep tiny; the translation prefers JS APIs.

- `print(...a)` → `console.log(...a)`
- `len(x)` → string/array `.length`, Set/Map `.size`, else `Object.keys(x).length`
- `range(a,b,s)` → Array of ints (also used directly by `for` optimization)
- `enumerate(it, start=0)` → array of `[i, v]`
- `str/int/float/bool` → `String` / `parseInt(x,10)` (float-aware: `int(x)`=trunc) /
  `parseFloat`/`Number` / `Boolean`. `int(x)` should truncate toward zero like Python:
  `Math.trunc(Number(x))` when no base; `parseInt` when string+base.
- `abs, min, max, round, sum, sorted, reversed, map, filter, zip, any, all, isinstance`
  - `sorted(it, key=?, reverse=?)`, `round` → Python banker's? No — use `Math.round` (document).
  - `isinstance(x, T)` → `x instanceof T` with Number/String/Array/Object/Boolean mapping.
- `__in, __slice, __index, __repr, __comp` helpers as described.
- error names available as constructors: `Error, ValueError→TypeError? ` — map common
  Python exceptions (`ValueError, KeyError, TypeError, RuntimeError, Exception`) to JS
  `Error` subclasses created in the prelude so `raise ValueError("x")` and
  `except ValueError` work.

The prelude is emitted once per program (browser: once globally; guard with
`if(!window.__ss)`).

---

## 7. Non-goals / documented limitations

- No Python stdlib (`os`, `re` module, `math` module — use JS `Math`, `RegExp`).
  `re`-style needs JS `RegExp`. Document in TRANSLATION.md.
- No operator overloading, metaclasses, generators-as-coroutines beyond `async`,
  context managers (`with`) beyond best-effort, multiple inheritance.
- Integer math is JS `number` (no bigint promotion).
- `==` becomes `===` — comparing two dicts/lists by value is NOT supported (JS reference
  equality). Translation must use element-wise checks (the app does).
- f-string format specs limited to §5 set.

These limits are acceptable: the Omnimed translation is written to stay inside this subset.
