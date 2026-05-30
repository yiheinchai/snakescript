# corpus/py_numpy.py: import numpy as np; array/sum/dot/mean
#
# 'js' mode (default). Exercises the C-binding REPLACEMENT bridge: numpy is a
# C-extension package, so `import numpy as np` resolves (via cextLoader) to the
# hand-written JS replacement in src/bridge/replacements/numpy.mjs. The np
# namespace exposes array/arange/zeros/ones/dot/sum/mean; NdArray is a JSON-stable
# tagged Array so `result` values JSON.stringify like plain Arrays/Numbers.
#
# Assigns module-level `result_*` names a harness reads after eval. Expected
# values are the (scalar/list) numeric results numpy would produce.

import numpy as np

# --- construction ---
a = np.array([1, 2, 3, 4])
result_shape = a.shape[0]                              # 4

result_arange = list(np.arange(5))                     # [0, 1, 2, 3, 4]
result_zeros = list(np.zeros(3))                       # [0, 0, 0]
result_ones = list(np.ones(3))                         # [1, 1, 1]


# --- reductions ---
result_sum = np.sum(np.array([1, 2, 3, 4]))            # 10
result_mean = np.mean(np.array([2, 4, 6, 8]))          # 5.0 -> 5


# --- dot product (1-D vectors) ---
u = np.array([1, 2, 3])
v = np.array([4, 5, 6])
result_dot = np.dot(u, v)                              # 1*4 + 2*5 + 3*6 = 32


# --- elementwise add (np.add) ---
result_add = list(np.add(np.array([1, 2, 3]), np.array([10, 20, 30])))  # [11, 22, 33]


# --- a small pipeline: mean of elementwise sum ---
result_pipeline = np.mean(np.add(np.array([1, 1, 1]), np.array([2, 2, 2])))  # mean([3,3,3]) = 3
