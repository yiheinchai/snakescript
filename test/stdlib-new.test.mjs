// test/stdlib-new.test.mjs — acceptance coverage for the stdlib shims and the
// requests C-extension replacement wired in during the integration pass:
//   statistics, heapq, bisect, enum, string, textwrap, copy, hashlib, base64,
//   os, sys (stdlib) + requests (cext replacement).
//
// Each case drives the module the way a user would — `import <mod>` / `from m
// import X` — through the public compile()/__import bridge against the freshly
// built bundle (src/snakescript.js). This locks in the gap-[17] fix: the
// assembled PRELUDE must define the registry (__import / registerModule) and
// the loader chain, and every shim/replacement must register itself so the
// emitted `__import('<mod>')` resolves to the real namespace (not a no-op).
//
// IMPORTANT: the assembled PRELUDE is a single `__ssInstalled`-guarded IIFE, so
// only the FIRST program eval'd in a given realm installs/registers anything.
// To mirror real one-program-per-page runs (and avoid cross-test contamination),
// each case runs the compiled program in a FRESH node child process.
//
// Lightweight assert style matching the sibling suites; the run-all harness
// greps for "<n> passed, <m> failed".

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const ENTRY = path.join(REPO, 'src', 'index.mjs');

let passed = 0, failed = 0;
const results = [];
function check(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; results.push(`  ✗ ${name}: ${e.message}`); }
}

// Compile+run `pySrc` (which must assign its result to globalThis.__R) in a
// fresh child process; returns the JSON-parsed value of __R.
function evalReturn(pySrc) {
  const runner =
    'const src=' + JSON.stringify(pySrc) + ';' +
    'import(' + JSON.stringify(ENTRY) + ').then((ss)=>{' +
    'globalThis.__R=undefined;' +
    '(0,eval)(ss.compile(src));' +
    'process.stdout.write(JSON.stringify(globalThis.__R===undefined?null:globalThis.__R));});';
  const out = execFileSync('node', ['--input-type=module', '-e', runner], { encoding: 'utf8' });
  return JSON.parse(out);
}

// Like evalReturn but reports `typeof globalThis.__R` from the child — used when
// the value is a function (which does not survive JSON.stringify). The Python
// source must assign the attribute itself to __R (plain attribute access only;
// the transpiler parses Python, not JS expressions like `typeof`).
function evalTypeof(pySrc) {
  const runner =
    'const src=' + JSON.stringify(pySrc) + ';' +
    'import(' + JSON.stringify(ENTRY) + ').then((ss)=>{' +
    'globalThis.__R=undefined;' +
    '(0,eval)(ss.compile(src));' +
    'process.stdout.write(typeof globalThis.__R);});';
  return execFileSync('node', ['--input-type=module', '-e', runner], { encoding: 'utf8' });
}

function eq(a, b, msg) {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  if (ja !== jb) throw new Error(`${msg || ''} got ${ja} expected ${jb}`);
}

// ---- statistics -----------------------------------------------------------
check('statistics.mean', () => eq(evalReturn("import statistics\nglobalThis.__R = statistics.mean([1,2,3,4])"), 2.5));
check('statistics.median odd', () => eq(evalReturn("import statistics\nglobalThis.__R = statistics.median([1,2,3,4,5])"), 3));
check('statistics.median even', () => eq(evalReturn("import statistics\nglobalThis.__R = statistics.median([1,2,3,4])"), 2.5));
check('statistics.stdev', () => { const v = evalReturn("import statistics\nglobalThis.__R = statistics.stdev([1,2,3,4,5])"); if (Math.abs(v - 1.5811388300841898) >= 1e-9) throw new Error('got ' + v); });
check('statistics.mode', () => eq(evalReturn("import statistics\nglobalThis.__R = statistics.mode([1,1,2,3])"), 1));

// ---- heapq ----------------------------------------------------------------
check('heapq.heapify+heappop', () => eq(evalReturn("import heapq\nh=[3,1,2]\nheapq.heapify(h)\nglobalThis.__R = heapq.heappop(h)"), 1));
check('heapq.heappush(0)+heappop', () => eq(evalReturn("import heapq\nh=[3,1,2]\nheapq.heapify(h)\nheapq.heappush(h,0)\nglobalThis.__R = heapq.heappop(h)"), 0));
check('heapq.nsmallest', () => eq(evalReturn("import heapq\nglobalThis.__R = heapq.nsmallest(3,[5,1,2,9,1,6])"), [1, 1, 2]));
check('heapq.nlargest', () => eq(evalReturn("import heapq\nglobalThis.__R = heapq.nlargest(2,[5,1,2,9,1,6])"), [9, 6]));

// ---- bisect ---------------------------------------------------------------
check('bisect.bisect_left', () => eq(evalReturn("import bisect\nglobalThis.__R = bisect.bisect_left([1,3,5,7],5)"), 2));
check('bisect.bisect_right', () => eq(evalReturn("import bisect\nglobalThis.__R = bisect.bisect_right([1,3,5,7],5)"), 3));
check('bisect.insort', () => eq(evalReturn("import bisect\na=[1,3,5,7]\nbisect.insort(a,4)\nglobalThis.__R = a"), [1, 3, 4, 5, 7]));

// ---- enum -----------------------------------------------------------------
check('enum dict form value', () => eq(evalReturn("from enum import Enum\nColor=Enum('Color',{'RED':1,'GREEN':2,'BLUE':3})\nglobalThis.__R = Color.RED.value"), 1));
check('enum list form value-lookup', () => eq(evalReturn("from enum import Enum\nColor=Enum('Color',['RED','GREEN','BLUE'])\nglobalThis.__R = Color(3).name"), 'BLUE'));
check('enum str()', () => eq(evalReturn("from enum import Enum\nColor=Enum('Color',['RED','GREEN'])\nglobalThis.__R = String(Color.RED)"), 'Color.RED'));
check('IntEnum string form', () => eq(evalReturn("from enum import IntEnum\nS=IntEnum('S','SMALL MEDIUM LARGE')\nglobalThis.__R = S.LARGE.value"), 3));

// ---- string ---------------------------------------------------------------
check('string.ascii_lowercase', () => eq(evalReturn("import string\nglobalThis.__R = string.ascii_lowercase"), 'abcdefghijklmnopqrstuvwxyz'));
check('string.digits', () => eq(evalReturn("import string\nglobalThis.__R = string.digits"), '0123456789'));
check('string.capwords', () => eq(evalReturn("import string\nglobalThis.__R = string.capwords('hello world')"), 'Hello World'));

// ---- textwrap -------------------------------------------------------------
check('textwrap.wrap', () => eq(evalReturn("import textwrap\nglobalThis.__R = textwrap.wrap('one two three',7)"), ['one two', 'three']));
check('textwrap.fill', () => eq(evalReturn("import textwrap\nglobalThis.__R = textwrap.fill('aaa bbb ccc ddd',7)"), 'aaa bbb\nccc ddd'));
check('textwrap.dedent', () => eq(evalReturn("import textwrap\nglobalThis.__R = textwrap.dedent('    a\\n    b')"), 'a\nb'));

// ---- copy -----------------------------------------------------------------
check('copy.deepcopy independence', () => {
  const r = evalReturn("import copy\na=[1,[2,3]]\nb=copy.deepcopy(a)\nb[1].push(4)\nglobalThis.__R = [JSON.stringify(a),JSON.stringify(b)]");
  eq(r[0], '[1,[2,3]]', 'original unchanged');
  eq(r[1], '[1,[2,3,4]]', 'copy mutated');
});

// ---- hashlib --------------------------------------------------------------
check('hashlib.sha256(abc) NIST vector', () => eq(evalReturn("import hashlib\nglobalThis.__R = hashlib.sha256('abc').hexdigest()"), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));
check('hashlib.md5(abc)', () => eq(evalReturn("import hashlib\nglobalThis.__R = hashlib.md5('abc').hexdigest()"), '900150983cd24fb0d6963f7d28e17f72'));
check('hashlib.sha1(abc)', () => eq(evalReturn("import hashlib\nglobalThis.__R = hashlib.sha1('abc').hexdigest()"), 'a9993e364706816aba3e25717850c26c9cd0d89d'));

// ---- base64 ---------------------------------------------------------------
check('base64.b64encode', () => eq(evalReturn("import base64\nglobalThis.__R = base64.b64encode('hello')"), 'aGVsbG8='));
check('base64 utf-8 roundtrip', () => eq(evalReturn("import base64\nglobalThis.__R = base64.b64decode(base64.b64encode('héllo wörld'))"), 'héllo wörld'));

// ---- os -------------------------------------------------------------------
check('os.path.join', () => eq(evalReturn("import os\nglobalThis.__R = os.path.join('a','b','c')"), 'a/b/c'));
check('os.path.basename', () => eq(evalReturn("import os\nglobalThis.__R = os.path.basename('a/b/c.txt')"), 'c.txt'));
check('os.path.splitext', () => eq(evalReturn("import os\nglobalThis.__R = os.path.splitext('f.txt')"), ['f', '.txt']));

// ---- sys ------------------------------------------------------------------
check('sys.platform', () => eq(evalReturn("import sys\nglobalThis.__R = sys.platform"), 'browser'));
check('sys.maxsize > 0', () => { const v = evalReturn("import sys\nglobalThis.__R = sys.maxsize"); if (!(v > 0)) throw new Error('got ' + v); });

// ---- requests (cext replacement) ------------------------------------------
// requests.get / requests.Response are functions, so we assign the attribute in
// Python and check its type from the JS host (functions don't JSON-serialize).
check('requests.get is callable', () => eq(evalTypeof("import requests\nglobalThis.__R = requests.get"), 'function'));
check('requests has Response', () => eq(evalTypeof("import requests\nglobalThis.__R = requests.Response"), 'function'));

// ---- summary --------------------------------------------------------------
console.log(`stdlib-new.test: ${passed} passed, ${failed} failed`);
if (results.length) console.log(results.join('\n'));
process.exit(failed ? 1 : 0);
