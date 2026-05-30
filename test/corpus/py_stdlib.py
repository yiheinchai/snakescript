# corpus/py_stdlib.py: import math/json/collections/itertools usage
#
# 'js' mode (default). Exercises the in-bundle stdlib shims resolved through the
# import bridge: `import math` -> const math = __import('math'), etc. Only the
# imported shims' SOURCE fragments are spliced into PRELUDE (usage-driven).
#
# Assigns module-level `result_*` names a harness reads after eval. Expected
# values are the CPython results.

import math
import json
from collections import defaultdict, Counter
import itertools


# --- math ---
result_pi = round(math.pi, 5)                         # 3.14159
result_sqrt = math.sqrt(16)                           # 4.0 -> 4 under JS Number
result_floor = math.floor(3.9)                        # 3
result_ceil = math.ceil(3.1)                          # 4
result_pow = math.pow(2, 10)                          # 1024.0 -> 1024
result_gcd = math.gcd(12, 18)                         # 6


# --- json ---
obj = {"name": "snake", "nums": [1, 2, 3]}
encoded = json.dumps(obj)
result_json_roundtrip = json.loads(encoded)           # {"name":"snake","nums":[1,2,3]}
result_json_has_nums = json.loads(encoded)["nums"]    # [1, 2, 3]


# --- collections.defaultdict ---
groups = defaultdict(list)
for word in ["apple", "avocado", "banana", "cherry"]:
    groups[word[0]].append(word)
result_group_a = groups["a"]                          # ["apple", "avocado"]
result_group_b = groups["b"]                          # ["banana"]


# --- collections.Counter ---
counts = Counter(["x", "y", "x", "z", "x", "y"])
result_count_x = counts["x"]                          # 3
result_count_y = counts["y"]                          # 2
result_most = counts.most_common(1)[0][0]             # "x"


# --- itertools ---
result_chain = list(itertools.chain([1, 2], [3, 4]))  # [1, 2, 3, 4]
result_repeat = list(itertools.repeat(9, 3))          # [9, 9, 9]
result_islice = list(itertools.islice(range(100), 3)) # [0, 1, 2]
