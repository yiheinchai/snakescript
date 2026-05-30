# snakescript test corpus + per-module tests

This directory is owned by the **[M-tests]** module. It provides:

1. **Acceptance fixtures** — real Python programs under `test/corpus/*.py` that span every
   capability the refactor is meant to deliver (Tier-0 basics, Tier-1 value semantics, the
   stdlib shims, the import bridge incl. the no-op fallback, and the numpy-lite replacement).
2. **Per-module regression tests** — one `test/<module>.test.mjs` per source module. Each imports
   the corresponding ESM module **directly** (e.g. `lexer.test.mjs` imports `src/lexer/index.mjs`)
   so the module is testable **before** the bundled `src/snakescript.js` exists. This is how the
   parallel agents validate their work independently.
3. **A golden byte-identity gate** — `golden.test.mjs` asserts that `'js'`-mode `generate()` output
   and zero-shim `assemblePrelude([])` are byte-identical to the pre-refactor monolith on the
   corpus. It reads (and, on first run with `--update`, writes) snapshot files under
   `test/corpus/.golden/<case>.js`.

## Running

Every test file is a **zero-dependency, standalone Node script**:

```sh
node test/lexer.test.mjs
node test/parser.test.mjs
node test/codegen.test.mjs
node test/runtime.test.mjs
node test/bridge.test.mjs
node test/stdlib.test.mjs
node test/golden.test.mjs
```

Each prints `N passed, M failed` and exits non-zero on failure, exactly like the existing
`test/transpiler.test.mjs`. The integration owner later adds these to the `npm test` script;
**[M-tests] does not edit `package.json`.**

## Skip-on-missing-module convention

These tests import ESM module paths **owned by other agents**. To keep the suite runnable
*incrementally* — before those modules land — every test file dynamically imports its target
inside a `try/catch`. If the import fails (module not yet written, or a syntax error in a
work-in-progress sibling), the file prints a clear

```
SKIP <module>.test.mjs: <reason>
```

line and exits `0` (skip, not failure). Once the real module exists the same file runs its full
assertion set. This means a green run of one agent's tests never depends on another agent having
finished — a missing dependency is a *skip*, a present-but-wrong dependency is a *failure*.

A test helper, `loadOrSkip(specifier)`, encapsulates this. It is copied inline into each test
file (≈10 lines) rather than imported from a shared util, so the test files stay independent and
have no cross-test import edges.

## Test harness style (DRY-copied, not shared)

Following `test/transpiler.test.mjs`, each file defines its own tiny harness inline:

- `eq(name, got, expected)` — compares via `JSON.stringify` equality.
- `ok(name, cond, [msg])` — asserts truthiness.
- `report()` — prints the pass/fail summary and `process.exit(1)` on any failure.

We deliberately **do not** factor these into a shared module: keeping them inline makes every
test file self-contained and removes an import edge that could itself break the "runnable in
isolation" property.

## Corpus files

| file | exercises | mode |
|------|-----------|------|
| `py_basics.py`    | comprehensions, f-strings, try/except, closures, control flow | Tier-0 `js` (default) |
| `py_semantics.py` | `[1,2]==[1,2]` value-equality, truthiness of `[]`/`{}`/`''`/`0`, `//` & `%` sign | Tier-1 `py` (pragma) |
| `py_stdlib.py`    | `import math`, `import json`, `from collections import ...`, `import itertools` | `js` + shims |
| `py_imports.py`   | unused `import`, `from m import a, b` left uncalled (no-op fallback), one registered module | `js` |
| `py_numpy.py`     | `import numpy as np`; `np.array`, `np.sum`, `np.dot`, `np.mean` (numpy-lite cext replacement) | `js` |

The corpus is intentionally written in **real Python** (no JS interop tricks) so the same files
could in principle be run under CPython to confirm the expected results the tests assert. Each
file ends by assigning a module-level `result` (or several `result_*` names) that a harness can
read after eval, mirroring the `result` convention of `transpiler.test.mjs`.

## Mode pragmas

`py_semantics.py` opens with a leading comment pragma:

```python
# snakescript: python
```

per the architecture's mode-resolution step (`# ss: strict` / `# snakescript: python`, or
`opts.semantics`). All other corpus files default to `js` mode so they never regress the existing
71 behavior tests or the Omnimed demo.
