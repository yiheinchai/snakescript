# corpus/py_basics.py: comprehensions, f-strings, try/except, closures (Tier-0)
#
# Tier-0 ('js' mode, the default). Everything here is plain Python whose behavior
# coincides with the byte-identical JS the monolith emits: int math is JS Number,
# == is ===, and/or short-circuit, list/str prototype methods, etc.
#
# The file assigns module-level `result_*` names that a harness reads after eval.

# --- comprehensions ---
squares = [x * x for x in range(5)]                 # [0, 1, 4, 9, 16]
evens = [x for x in range(10) if x % 2 == 0]        # [0, 2, 4, 6, 8]
pairs = [i * j for i in range(2) for j in range(3)] # [0,0,0,0,1,2]
doubled = {k: k * 2 for k in range(3)}              # {0:0, 1:2, 2:4}

result_squares = squares
result_evens = evens
result_pairs = pairs
result_doubled_2 = doubled[2]                        # 4


# --- f-strings ---
name = "world"
n = 7
result_greet = f"hello {name}"                        # "hello world"
result_calc = f"{n} doubled is {n * 2}"              # "7 doubled is 14"
result_fixed = f"{3.14159:.2f}"                       # "3.14"
result_padded = f"{5:02d}"                            # "05"
result_brace = f"{{literal}}={1 + 1}"                # "{literal}=2"


# --- try / except ---
def safe_div(a, b):
    try:
        if b == 0:
            raise ValueError("divide by zero")
        return a // b
    except ValueError as e:
        return -1
    finally:
        pass

result_div_ok = safe_div(10, 2)                       # 5
result_div_bad = safe_div(10, 0)                      # -1


# --- closures ---
def make_counter():
    state = {"n": 0}

    def inc():
        state["n"] += 1
        return state["n"]

    return inc

counter = make_counter()
counter()
counter()
result_counter = counter()                            # 3


def adder(base):
    return lambda x: x + base

add10 = adder(10)
result_add = add10(5)                                 # 15


# --- control flow ---
def classify(x):
    if x < 0:
        return "neg"
    elif x == 0:
        return "zero"
    else:
        return "pos"

acc = 0
for i in range(1, 5):
    acc += i
result_loop_sum = acc                                 # 10

collected = []
for i in range(10):
    if i == 2:
        continue
    if i == 5:
        break
    collected.append(i)                               # list.append -> JS push passthrough
result_collected = collected                          # [0, 1, 3, 4]

result_classify = classify(0)                         # "zero"
