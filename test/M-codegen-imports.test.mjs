// test/M-codegen-imports.test.mjs
//
// Unit tests for [M-codegen-imports] src/codegen/imports.mjs : lowerImport().
//
// Run: node test/M-codegen-imports.test.mjs
//
// This module depends (per the M-contract) on src/parser/ast.mjs ({NT, is})
// and src/codegen/runtime-names.mjs ({RT}). Those contract modules may not
// exist yet when this test is run in isolation. To stay runnable standalone we
// provision minimal contract-faithful stubs in a temp dir, copy imports.mjs
// next to them, and import that copy. Once the real modules land, the same
// imports.mjs is exercised unchanged through the real contract.
//
// Helpers eq/ok are inlined (DRY-copied from the transpiler.test.mjs harness
// style) so this file has zero shared-test-util dependency.

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..');

let passed = 0;
let failed = 0;
function ok(cond, msg) {
  if (cond) {
    passed++;
  } else {
    failed++;
    console.error('  FAIL: ' + msg);
  }
}
function eq(got, expected, msg) {
  ok(
    got === expected,
    (msg || 'eq') + '\n    expected: ' + JSON.stringify(expected) + '\n    got:      ' + JSON.stringify(got)
  );
}

// ---------------------------------------------------------------------------
// Resolve a module specifier for imports.mjs, preferring the real contract
// deps if present, otherwise materialising stubs in a temp dir.
// ---------------------------------------------------------------------------
async function loadLowerImport() {
  const realAst = join(REPO, 'src', 'parser', 'ast.mjs');
  const realNames = join(REPO, 'src', 'codegen', 'runtime-names.mjs');
  let haveReal = false;
  try {
    readFileSync(realAst);
    readFileSync(realNames);
    haveReal = true;
  } catch {
    haveReal = false;
  }

  if (haveReal) {
    const mod = await import(pathToFileURL(join(REPO, 'src', 'codegen', 'imports.mjs')).href);
    return { lowerImport: mod.lowerImport, mode: 'real-deps' };
  }

  // Provision a temp tree mirroring the import layout:
  //   <tmp>/src/parser/ast.mjs
  //   <tmp>/src/codegen/runtime-names.mjs
  //   <tmp>/src/codegen/imports.mjs   (copy of the real file under test)
  const root = mkdtempSync(join(tmpdir(), 'ss-imports-'));
  mkdirSync(join(root, 'src', 'parser'), { recursive: true });
  mkdirSync(join(root, 'src', 'codegen'), { recursive: true });

  writeFileSync(
    join(root, 'src', 'parser', 'ast.mjs'),
    `export const NT = { Import: 'Import', ImportFrom: 'ImportFrom' };
export function is(node, type) { return !!node && node.type === type; }
`
  );
  writeFileSync(
    join(root, 'src', 'codegen', 'runtime-names.mjs'),
    `export const RT = { import_: '__import' };
`
  );
  const src = readFileSync(join(REPO, 'src', 'codegen', 'imports.mjs'), 'utf8');
  writeFileSync(join(root, 'src', 'codegen', 'imports.mjs'), src);

  const mod = await import(pathToFileURL(join(root, 'src', 'codegen', 'imports.mjs')).href);
  return { lowerImport: mod.lowerImport, mode: 'stub-deps' };
}

const { lowerImport, mode } = await loadLowerImport();
console.log('M-codegen-imports.test.mjs  (deps: ' + mode + ')');

// ---------------------------------------------------------------------------
// Contract examples (EXACT strings from the M-contract).
// ---------------------------------------------------------------------------
eq(
  lowerImport({ type: 'Import', names: [{ module: 'math', alias: null }] }),
  "const math = __import('math');",
  'import math'
);
eq(
  lowerImport({ type: 'Import', names: [{ module: 'numpy', alias: 'np' }] }),
  "const np = __import('numpy');",
  'import numpy as np'
);
eq(
  lowerImport({
    type: 'ImportFrom',
    module: 'collections',
    names: [{ name: 'defaultdict' }, { name: 'Counter' }],
  }),
  "const {defaultdict, Counter} = __import('collections');",
  'from collections import defaultdict, Counter'
);

// ---------------------------------------------------------------------------
// Acceptance snippets from the module spec.
// ---------------------------------------------------------------------------

// "import os.path as p"  -> alias bound to the full dotted path
eq(
  lowerImport({ type: 'Import', names: [{ module: 'os.path', alias: 'p' }] }),
  "const p = __import('os.path');",
  'import os.path as p'
);

// "import a.b.c"  (no alias) -> top package name bound, full path imported
eq(
  lowerImport({ type: 'Import', names: [{ module: 'a.b.c', alias: null }] }),
  "const a = __import('a.b.c');",
  'import a.b.c'
);

// "from typing import List as L" -> renamed destructure
eq(
  lowerImport({
    type: 'ImportFrom',
    module: 'typing',
    names: [{ name: 'List', alias: 'L' }],
  }),
  "const {List: L} = __import('typing');",
  'from typing import List as L'
);

// ---------------------------------------------------------------------------
// Additional behaviour.
// ---------------------------------------------------------------------------

// from m import * -> splat namespace onto global scope
eq(
  lowerImport({ type: 'ImportFrom', module: 'm', names: [], star: true }),
  "Object.assign(globalThis, __import('m'));",
  'from m import *'
);

// from m import a as b, c -> mixed alias / plain
eq(
  lowerImport({
    type: 'ImportFrom',
    module: 'm',
    names: [{ name: 'a', alias: 'b' }, { name: 'c' }],
  }),
  "const {a: b, c} = __import('m');",
  'from m import a as b, c'
);

// multiple plain imports: import os, sys
eq(
  lowerImport({
    type: 'Import',
    names: [{ module: 'os', alias: null }, { module: 'sys', alias: null }],
  }),
  "const os = __import('os'); const sys = __import('sys');",
  'import os, sys'
);

// no trailing newline guarantee
const out = lowerImport({ type: 'Import', names: [{ module: 'math', alias: null }] });
ok(!out.endsWith('\n'), 'no trailing newline');

// wrong node type throws
let threw = false;
try {
  lowerImport({ type: 'Name', id: 'x' });
} catch {
  threw = true;
}
ok(threw, 'non-import node throws');

// ---------------------------------------------------------------------------
console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
