# snakescript: python
# corpus/py_semantics.py: [1,2]==[1,2], truthiness of [], //% sign (py-mode)
#
# Tier-1 ('py' mode), opted in via the leading pragma comment above. This file
# exercises the runtime-kernel semantics that DIFFER from Tier-0 JS:
#   - value-equality of lists / dicts / tuples / sets (kernel eq())
#   - Python truthiness: [], {}, "", 0, None are falsy (kernel truthy())
#   - floor-division // and modulo % with Python sign rules (toward -inf)
#
# Assigns module-level `result_*` names a harness reads after eval. The expected
# values below are the CPython results.

# --- value-equality of containers ---
result_list_eq = [1, 2, 3] == [1, 2, 3]              # True (py value-equality)
result_list_neq = [1, 2] == [1, 2, 3]               # False
result_nested_eq = [[1], [2]] == [[1], [2]]         # True
result_dict_eq = {"a": 1, "b": 2} == {"b": 2, "a": 1}  # True (order-independent)
result_dict_neq = {"a": 1} == {"a": 2}              # False
result_tuple_eq = (1, 2) == (1, 2)                  # True
result_set_eq = {1, 2, 3} == {3, 2, 1}             # True


# --- Python truthiness ---
def truthy(v):
    if v:
        return True
    return False

result_empty_list = truthy([])                       # False
result_full_list = truthy([0])                       # True  (non-empty, even of falsy)
result_empty_dict = truthy({})                       # False
result_full_dict = truthy({"a": 1})                  # True
result_empty_str = truthy("")                        # False
result_full_str = truthy("x")                        # True
result_zero = truthy(0)                              # False
result_nonzero = truthy(3)                           # True
result_none = truthy(None)                           # False

# `or` returns the first truthy operand (Python semantics, value-based truthiness)
result_or_default = [] or "fallback"                 # "fallback"
result_or_keep = [1] or "fallback"                   # [1]
result_and = "a" and "b"                             # "b"
result_and_short = "" and "b"                        # ""


# --- floor-division and modulo sign semantics (toward negative infinity) ---
result_fd_pp = 7 // 2                                 # 3
result_fd_np = -7 // 2                                # -4  (NOT -3 like JS Math.trunc)
result_fd_pn = 7 // -2                                # -4
result_fd_nn = -7 // -2                               # 3

result_mod_pp = 7 % 3                                 # 1
result_mod_np = -7 % 3                                # 2   (result takes sign of divisor)
result_mod_pn = 7 % -3                                # -2
result_mod_nn = -7 % -3                               # -1

# divmod-style identity: a == (a // b) * b + (a % b)
result_divmod_identity = (-7 // 3) * 3 + (-7 % 3)    # -7
