// Behavior tests: transpile snakescript, run the JS, assert results.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const ss = require(join(here, "..", "src", "snakescript.js"));

let pass = 0, fail = 0;
const fails = [];

// run snakescript and return the value of a global `result`
function runSS(code) {
  const js = ss.compile(code + "\n");
  const wrapped = `${js}\n; (typeof result !== "undefined" ? result : undefined)`;
  return (0, eval)(wrapped);
}

function eq(name, code, expected) {
  let got;
  try { got = runSS(code); } catch (e) { fail++; fails.push(`${name}: THREW ${e.message}\n--- JS ---\n${safeTranspile(code)}`); return; }
  const a = JSON.stringify(got), b = JSON.stringify(expected);
  if (a === b) pass++;
  else { fail++; fails.push(`${name}: got ${a} expected ${b}\n--- JS ---\n${safeTranspile(code)}`); }
}
function ok(name, code) {
  try { ss.transpile(code + "\n"); pass++; }
  catch (e) { fail++; fails.push(`${name}: transpile failed: ${e.message}`); }
}
function safeTranspile(code) { try { return ss.transpile(code + "\n"); } catch (e) { return "TRANSPILE ERROR: " + e.message; } }

// ---- basics ----
eq("arithmetic", `result = 2 + 3 * 4`, 14);
eq("floordiv", `result = 7 // 2`, 3);
eq("power", `result = 2 ** 10`, 1024);
eq("bool ops", `result = (True and False) or (not False)`, true);
eq("ternary", `x = 5\nresult = "big" if x > 3 else "small"`, "big");
eq("none", `result = None`, null);
eq("compare chain", `x = 5\nresult = 1 < x < 10`, true);
eq("string eq", `result = "a" == "a"`, true);
eq("in list", `result = 3 in [1, 2, 3]`, true);
eq("not in", `result = 5 not in [1, 2, 3]`, true);
eq("in string", `result = "ell" in "hello"`, true);
eq("in dict", `d = {"a": 1}\nresult = "a" in d`, true);

// ---- fstrings ----
eq("fstring basic", `n = 3\nresult = f"n={n}"`, "n=3");
eq("fstring expr", `d = {"a": "X"}\nresult = f"{d['a'] or 'Y'}"`, "X");
eq("fstring ternary", `c = False\nresult = f"{'on' if c else 'off'}"`, "off");
eq("fstring spec fixed", `result = f"{3.14159:.2f}"`, "3.14");
eq("fstring pad", `result = f"{5:02d}"`, "05");
eq("fstring map join", `xs = [1,2,3]\nresult = f"<{xs.map(lambda x: f'#{x}').join(', ')}>"`, "<#1, #2, #3>");
eq("fstring brace literal", `result = f"{{x}}={1+1}"`, "{x}=2");
eq("triple fstring", `a=1\nresult = f"""line {a}\nend"""`, "line 1\nend");

// ---- functions, lambdas ----
eq("def + call", `def add(a, b=10):\n    return a + b\nresult = add(5)`, 15);
eq("lambda", `f = lambda x: x * 2\nresult = f(21)`, 42);
eq("lambda noargs", `f = lambda: 7\nresult = f()`, 7);
eq("closure", `def mk():\n    n = 0\n    def inc():\n        return 1\n    return inc()\nresult = mk()`, 1);
eq("nested mutate outer (global-style)", `c = 0\ndef bump():\n    global c\n    c = c + 1\nbump()\nbump()\nresult = c`, 2);

// ---- collections ----
eq("list methods passthrough", `a = [3,1,2]\na.push(4)\nresult = a`, [3,1,2,4]);
eq("dict literal", `d = {"x": 1, "y": 2}\nresult = d["y"]`, 2);
eq("dict spread", `a = {"x":1}\nb = {**a, "y":2}\nresult = b`, {x:1,y:2});
eq("array spread", `a=[1,2]\nresult = [*a, 3]`, [1,2,3]);
eq("set", `s = {1,2,2,3}\nresult = s.size`, 3);
eq("tuple unpack", `a, b = [1, 2]\nresult = a + b`, 3);
eq("swap", `a = 1\nb = 2\na, b = b, a\nresult = [a, b]`, [2,1]);
eq("starred unpack", `a, *rest = [1,2,3,4]\nresult = rest`, [2,3,4]);

// ---- comprehensions ----
eq("list comp", `result = [x*x for x in range(4)]`, [0,1,4,9]);
eq("list comp filter", `result = [x for x in range(10) if x % 2 == 0]`, [0,2,4,6,8]);
eq("iterate keys", `result = [k for k in Object.keys({"a":1,"b":2})]`, ["a","b"]);
eq("dict comp real", `d = {x: x*2 for x in range(3)}\nresult = d[2]`, 4);
eq("nested comp", `result = [i*j for i in range(2) for j in range(2)]`, [0,0,0,1]);

// ---- control flow ----
eq("if elif else", `def f(x):\n    if x < 0:\n        return "neg"\n    elif x == 0:\n        return "zero"\n    else:\n        return "pos"\nresult = f(0)`, "zero");
eq("for range", `s = 0\nfor i in range(1, 5):\n    s += i\nresult = s`, 10);
eq("for range step", `out = []\nfor i in range(10, 0, -2):\n    out.push(i)\nresult = out`, [10,8,6,4,2]);
eq("for of array", `out = []\nfor v in [10, 20]:\n    out.push(v)\nresult = out`, [10,20]);
eq("while", `i = 0\nwhile i < 3:\n    i += 1\nresult = i`, 3);
eq("break continue", `out = []\nfor i in range(10):\n    if i == 2:\n        continue\n    if i == 4:\n        break\n    out.push(i)\nresult = out`, [0,1,3]);

// ---- try/except ----
eq("try except", `def f():\n    try:\n        raise ValueError("bad")\n    except ValueError as e:\n        return "caught"\nresult = f()`, "caught");
eq("try bare except", `def f():\n    try:\n        return JSON.parse("{")\n    except:\n        return None\nresult = f()`, null);
eq("try finally", `out = []\ndef f():\n    try:\n        out.push(1)\n    finally:\n        out.push(2)\nf()\nresult = out`, [1,2]);

// ---- slices / negative index ----
eq("slice", `a = [1,2,3,4,5]\nresult = a[1:3]`, [2,3]);
eq("slice open", `a = [1,2,3,4,5]\nresult = a[2:]`, [3,4,5]);
eq("neg index", `a = [1,2,3]\nresult = a[-1]`, 3);
eq("slice step", `a = [0,1,2,3,4,5]\nresult = a[::2]`, [0,2,4]);
eq("string slice", `result = "hello"[1:4]`, "ell");

// ---- JS interop (the whole point) ----
eq("json roundtrip", `o = {"a": [1,2,3]}\nresult = JSON.parse(JSON.stringify(o))`, {a:[1,2,3]});
eq("Math", `result = Math.floor(3.9) + Math.max(1, 7)`, 10);
eq("array map filter", `result = [1,2,3,4].filter(lambda x: x > 1).map(lambda x: x * 10)`, [20,30,40]);
eq("string methods", `result = "a,b,c".split(",").join("-")`, "a-b-c");
eq("Object keys", `o = {"a":1,"b":2}\nresult = Object.keys(o).length`, 2);
eq("new Set via wrap", `s = Set([1,2,3])\nresult = [*s]`, [1,2,3]);
eq("padStart", `result = "5".padStart(3, "0")`, "005");
eq("default param expr", `def g(a, b=[1,2]):\n    return a + b.length\nresult = g(10)`, 12);
eq("augmented index", `d = {"n": 1}\nd["n"] += 5\nresult = d["n"]`, 6);

// ---- realistic omnimed-style snippet ----
eq("normalize-ish", `
def normalize(q):
    return {
        "id": q["id"],
        "choices": (q["choices"] or []).map(lambda c: {"text": c["name"], "correct": c["answer"] == True}),
        "topic": (q["presentations"] or [{}])[0]["name"] or "General",
    }
out = normalize({"id": 7, "choices": [{"name": "A", "answer": True}], "presentations": [{"name": "Cardio"}]})
result = [out["id"], out["choices"][0]["correct"], out["topic"]]
`, [7, true, "Cardio"]);

eq("formatTime", `
def formatTime(s):
    m = Math.floor(s / 60)
    return f"{m}:{(s % 60).toString().padStart(2, '0')}"
result = formatTime(125)
`, "2:05");

eq("shuffle deterministic-ish length", `
def shuffle(arr):
    for i in range(arr.length - 1, 0, -1):
        j = Math.floor(0 * (i + 1))
        arr[i], arr[j] = arr[j], arr[i]
    return arr
result = shuffle([1,2,3,4]).length
`, 4);

// ---- report ----
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) {
  console.log("\nFAILURES:\n" + fails.map((f, i) => `${i + 1}. ${f}`).join("\n\n"));
  process.exit(1);
}
