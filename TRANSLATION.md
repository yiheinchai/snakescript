# JS → snakescript translation rules

Goal: rewrite JavaScript as snakescript (Python syntax) changing **only what Python syntax
forces**. Keep **all** identifiers, method names, and browser APIs exactly as in JS.
`document`, `window`, `console`, `localStorage`, `fetch`, `JSON`, `Math`, `Date`,
`setTimeout`, `.addEventListener`, `.map`, `.filter`, `.forEach`, `.push`, `.innerHTML`,
`.classList`, `.dataset`, `.querySelector`, `.style`, `Object.keys`, `Array.isArray`,
`parseInt`, `.toFixed`, `.padStart`, `.toLocaleString`, `.slice`, `.join`, `.split` … all
stay **verbatim**.

## Statement / block syntax
| JS | snakescript |
|---|---|
| `{ … }` block | indentation + `:` |
| `function f(a, b){…}` | `def f(a, b):` |
| arrow `x => expr` | `lambda x: expr` |
| arrow `(x) => { stmts }` | a named nested `def` (lambdas are expression-only) |
| `const`/`let`/`var X = v` | `X = v` (drop the keyword) |
| `;` line ends | newline |
| `if (c) {…} else if(d){…} else {…}` | `if c:` / `elif d:` / `else:` |
| `for (const x of xs)` | `for x in xs:` |
| `for (let i=0;i<n;i++)` | `for i in range(n):` |
| `for (let i=a;i<b;i+=s)` | `for i in range(a, b, s):` |
| `arr.forEach(x => …)` | keep `arr.forEach(lambda x: …)` *(if body is one expr)*; else a nested `def` + `arr.forEach(name)` |
| `while (c)` | `while c:` |
| `switch(x){ case 'a': … }` | `if x == 'a':` / `elif …:` chain |
| `try{}catch(e){}` | `try:` / `except Exception as e:` |
| `try{}catch{}` (no binding) | `try:` / `except:` |
| `try{}finally{}` | `try:` / `finally:` |
| `throw new Error(m)` | `raise Error(m)` *(no `new`; builtins provide Error/ValueError/…)* |

## Expression syntax
| JS | snakescript |
|---|---|
| `a === b` / `a !== b` | `a == b` / `a != b` |
| `a == b` (loose) | `a == b` (becomes `===` — fine for app's primitive compares) |
| `a && b` / `a \|\| b` / `!a` | `a and b` / `a or b` / `not a` |
| `c ? a : b` | `a if c else b` |
| `null` / `undefined` | `None` (both map to `null`; use `None`) |
| `true` / `false` | `True` / `False` |
| `x ?? y` | `x if x is not None else y` *(or just `x or y` when falsy-safe)* |
| `obj?.prop` | `obj.prop` *(no optional chaining; guard with `if obj:` when needed)* |
| `` `text ${e}` `` | `f"text {e}"` (triple-quote `f"""…"""` if multi-line) |
| `{a: 1, b: x}` object | `{"a": 1, "b": x}` (quote string keys) |
| `[1, 2, 3]` | `[1, 2, 3]` |
| `{...a, b:1}` spread in obj | `{**a, "b": 1}` |
| `[...a, b]` spread in arr | `[*a, b]` |
| `f(...args)` | `f(*args)` |
| `[a, b] = pair` | `a, b = pair` |
| `[a, [b, c]] = …` nested | `a, (b, c) = …` |
| `x++` / `x--` | `x += 1` / `x -= 1` *(statement only; no in-expression `++`)* |
| `a ** b`, `Math.pow` | `a ** b` (or keep `Math.pow`) |
| `i++` inside expr | refactor to statement |

## Things that need a small rewrite
- **Arrow with block body / multiple statements** → define a named function:
  ```js
  arr.forEach(x => { doA(x); doB(x); });
  ```
  ```python
  def _h(x):
      doA(x)
      doB(x)
  arr.forEach(_h)
  ```
- **`.map(x => ({...}))`** (returning an object) → `arr.map(lambda x: {"k": x.k})`.
- **Default params** `function f(a, b = 5)` → `def f(a, b=5):`.
- **Template literal with backtick `\`` or `${` literal** → escape in f-string as needed.
- **Regex** `/foo/g` → `RegExp("foo", "g")` (no regex literal syntax in Python).
- **`typeof x === 'string'`** → keep as `typeof(x) == "string"`? `typeof` is an operator in
  JS, not a function. snakescript has no `typeof`. Use the provided builtin `type_of(x)`
  (emits `typeof x`) OR `isinstance(x, str)`. Prefer `isinstance`.
- **`new Foo()`** → `Foo()` (the transpiler does not use `new`; builtins/`Date`/`Set`/`Map`/
  `RegExp` are wrapped to work without `new`). For arbitrary JS classes needing `new`, call
  the provided `new_(Cls, ...args)` helper.
- **Comma operator / multiple statements on one line** → split into separate lines.
- **`obj.hasOwnProperty(k)`** stays; or use `k in obj`.

## Truthiness & equality (IMPORTANT)
Because output runs as JS, `if x:` uses **JS** truthiness (`0`, `""`, `null`, `undefined`,
`NaN`, `false` are falsy; **empty array/object are truthy**, unlike Python). The Omnimed JS
already relies on JS truthiness, so a faithful translation keeps the same behavior — do
**not** "Pythonify" emptiness checks. Keep `if arr.length:` rather than `if arr:` when the
original checked length.

## Indentation
4 spaces per level. No tabs.

## What to keep identical (do not translate)
All Web APIs and JS built-in objects/methods. When in doubt, leave the token exactly as the
JS had it — the transpiler passes member access and calls through unchanged.
