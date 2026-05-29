# snakescript

**Write Python inside HTML and run it in the browser as a 1-for-1 replacement for JavaScript.**

```html
<script src="src/snakescript.js"></script>
<script type="text/python">
def on_click(e):
    count = int(document.getElementById("n").innerHTML) + 1
    document.getElementById("n").innerHTML = str(count)
    console.log("clicked", e.target)

document.getElementById("btn").addEventListener("click", on_click)
data = await fetch("/api/items").then(lambda r: r.json())
</script>
```

snakescript is **not** Pyodide and **not** an interpreter. It is a purely *syntactic*
Python → JavaScript transpiler that runs in the browser. It changes only what Python
syntax forces (`def`, `:`, indentation, `lambda`, f-strings, `and`/`or`/`not`,
`None`/`True`/`False`, `a if c else b`) and **passes every identifier, member access, and
browser API token through unchanged**.

That is the whole point: unlike PyScript, the API surface is *exactly* native browser
JavaScript — `document.getElementById`, `.addEventListener`, `.innerHTML`, `.classList`,
`fetch`, `JSON.parse`, `localStorage`, `Math`, `Date`, `setTimeout`, `.map`/`.filter`, …
You convert JS to snakescript by changing syntax, not API names.

## Live demo

**https://yiheinchai.github.io/snakescript/**

The demo is a full medical-question-bank single-page app (“Omnimed”): ~2,500 lines of
application logic — quiz engine, exam simulator, spaced-repetition flashcards, OSCE
stations, analytics, a command palette — **written entirely in Python** and transpiled to
JS at load. (`index.original.html` keeps the original JavaScript for comparison.)

**Playground:** https://yiheinchai.github.io/snakescript/playground.html — edit Python in
the browser and watch it run live. Transpilation is client-side, so this works on static
hosting (GitHub Pages) with no server.

## How it works

`src/snakescript.js` is a single dependency-free file. Loaded via a `<script>` tag, on
`DOMContentLoaded` it finds every `<script type="text/python">` (inline or `src=`),
transpiles it, and runs the result at global scope so top-level `def`s become global
functions (inline `onclick="..."` handlers work). Pipeline: **tokenize → parse → generate**.

Because the output *is* JavaScript, all runtime semantics are JS semantics (truthiness,
`===`, number division, prototype methods). See [`SPEC.md`](SPEC.md) for the full transpiler
contract and [`TRANSLATION.md`](TRANSLATION.md) for the JS → snakescript conversion rules.

### A taste of the mapping

| Python (snakescript) | JavaScript (emitted) |
|---|---|
| `def f(a, b=2):` | `function f(a, b=2){ … }` |
| `lambda x: x + 1` | `(x) => (x + 1)` |
| `x if c else y` | `(c ? x : y)` |
| `a and b`, `not a`, `None` | `a && b`, `!(a)`, `null` |
| `f"{n} of {total}"` | `` `${n} of ${total}` `` |
| `[x*x for x in range(n) if x % 2]` | filtered/mapped IIFE |
| `for i in range(a, b, s):` | `for (i = a; … ; i += s)` |
| `raise ValueError("x")` / `except ValueError` | `throw …` / `catch` with type check |
| `Set(...)`, `Date(...)` | `new Set(...)`, `new Date(...)` |

## Usage

```bash
# transpile a file to JS
node bin/ssc.mjs app.py

# run it under Node
node bin/ssc.mjs app.py --run

# serve the demo locally (then open http://localhost:8000/)
python3 -m http.server 8000

# dev server with live-reload: edit any .py/.html and the browser refreshes on save
node dev.mjs            # http://localhost:8000
```

The transpiler runs at load with no build step, so the dev loop is just **edit → save →
reload** (`node dev.mjs` automates the reload). The transpiled output is tagged with
`//# sourceURL`, so it appears as a named source in DevTools for breakpoints/stepping.

In a page:

```html
<script src="src/snakescript.js"></script>
<script type="text/python" src="app.py"></script>   <!-- external file, or inline -->
```

## Editor support

`vscode-snakescript/` is a VS Code extension that highlights embedded Python in HTML like a
real `.py` file: a TextMate base layer plus a **semantic token provider** that classifies
parameters, `self`, function definitions, methods vs properties, calls, kwargs, builtins,
and decorators (including inside f-string interpolations). Install by copying the folder to
`~/.vscode/extensions/` and reloading the window.

## Project layout

```
src/snakescript.js   the transpiler + runtime + browser loader (single file)
bin/ssc.mjs          CLI: transpile or run a .py file
test/transpiler.test.mjs   behavior tests (transpile -> run -> assert)
test/verify.mjs      headless (Playwright) check of the demo app
build.mjs            assembles chunks/*.py into index.html
chunks/              the Omnimed app, in Python, split into sections
index.html           the demo (snakescript edition — the build output)
index.original.html  the original JavaScript app, for comparison
questions/, stations/  mock data the demo fetches
SPEC.md, TRANSLATION.md   transpiler contract + conversion rules
```

## Tests

```bash
npm test        # node test/transpiler.test.mjs   (64 behavior tests)
npm run build   # rebuild index.html from chunks/*.py
```

## Limitations

Documented in [`SPEC.md`](SPEC.md): no Python stdlib (use JS `Math`/`RegExp`/etc.), `==`
becomes `===` (no value-equality for objects/lists), f-string format specs are a practical
subset, and there is no type inference. The translation of the demo app is written to stay
inside the supported subset.

## License

MIT
