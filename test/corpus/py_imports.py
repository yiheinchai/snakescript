# corpus/py_imports.py: unused import + from m import a,b uncalled (no-op fallback) + registered module
#
# 'js' mode (default). Verifies the import-bridge's BACKWARD-COMPATIBLE behavior:
#   - an UNUSED import of an unknown module is harmless (was: stripped to no-op)
#   - `from m import a, b` binds names that may never be called (no-op fallback)
#   - a REGISTERED module (here a stdlib shim) actually resolves and works
#
# The no-op Proxy fallback must perfectly mimic the old strip-to-no-op so the
# zero-import demo + tests see no behavior change while registered modules resolve.
#
# Assigns module-level `result_*` names a harness reads after eval.

# --- unused import of an unknown module: must be a harmless no-op ---
import some_unknown_package                            # never referenced

# --- from-import of an unknown module: names bound but never called ---
from another_mystery_module import thing_a, thing_b    # uncalled; must not throw at import

# Accessing an attribute on the no-op namespace must also be tolerant (no throw),
# returning an undefined-ish / no-op callable. We don't assert its value (it is
# intentionally undefined-ish), only that referencing it does not raise.
_probe_ok = True
try:
    _ = some_unknown_package.anything
    _ = another_mystery_module  # bare ref of the from-imported module name not bound; skip
except Exception:
    _probe_ok = False
result_noop_probe = _probe_ok                          # True


# --- a REGISTERED module (stdlib shim) resolves and works for real ---
import math
from itertools import chain

result_real_sqrt = math.sqrt(81)                       # 9.0 -> 9
result_real_chain = list(chain([1], [2, 3]))           # [1, 2, 3]


# --- mixing: unused import does not shadow or break a used one ---
import json                                            # used below
import yet_another_unused_lib                          # unused, must stay harmless

result_real_json = json.loads(json.dumps({"k": 5}))["k"]  # 5

# Final sentinel proving the whole module evaluated past every import line.
result_reached_end = True                              # True
