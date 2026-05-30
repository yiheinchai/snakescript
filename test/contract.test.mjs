/**
 * Tests for [M-contract]: src/errors.mjs, src/parser/ast.mjs,
 * src/codegen/runtime-names.mjs.
 *
 * Standalone-runnable: `node test/contract.test.mjs`.
 * Inline eq/ok helpers (DRY-copied harness style; not imported, to keep the
 * file independent).
 */

'use strict';

import { SnakeSyntaxError, KEYWORDS } from '../src/errors.mjs';
import { NT, mk, is } from '../src/parser/ast.mjs';
import { RT, REQUIRED_RUNTIME_NAMES } from '../src/codegen/runtime-names.mjs';

let passed = 0;
let failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; }
  else { failed++; console.error('  FAIL:', msg); }
}
function eq(got, expected, msg) {
  const g = JSON.stringify(got);
  const e = JSON.stringify(expected);
  ok(g === e, `${msg} — got ${g}, expected ${e}`);
}

// ----- errors.mjs ----------------------------------------------------------
{
  const err = new SnakeSyntaxError('Unexpected token', 3, 12);
  ok(err instanceof Error, 'SnakeSyntaxError extends Error');
  ok(err.name === 'SnakeSyntaxError', 'name is SnakeSyntaxError');
  ok(err.line === 3, 'line field set');
  ok(err.col === 12, 'col field set');
  ok(err.message === 'Unexpected token (line 3, col 12)',
    'message decorated with location');

  ok(KEYWORDS instanceof Set, 'KEYWORDS is a Set');
  for (const kw of ['async', 'await', 'with', 'assert', 'nonlocal', 'global',
    'lambda', 'yield', 'del', 'raise', 'is', 'def', 'class', 'import', 'from']) {
    ok(KEYWORDS.has(kw), `KEYWORDS contains "${kw}"`);
  }
  ok(KEYWORDS.size === 35, `KEYWORDS has 35 entries (got ${KEYWORDS.size})`);
}

// ----- ast.mjs: NT vocabulary ---------------------------------------------
{
  // Every NT key maps to an identical string value.
  for (const [k, v] of Object.entries(NT)) {
    ok(k === v, `NT.${k} === '${k}'`);
  }
  // Required core kinds from the contract are present.
  for (const kind of ['Module', 'FunctionDef', 'ClassDef', 'If', 'For',
    'While', 'Try', 'With', 'Return', 'Assign', 'AugAssign', 'Expr',
    'Import', 'ImportFrom', 'Name', 'Num', 'Str', 'FString', 'Call',
    'Attribute', 'Subscript', 'BinOp', 'BoolOp', 'UnaryOp', 'Compare',
    'Lambda', 'List', 'Dict', 'Set', 'Tuple', 'Comprehension', 'Slice',
    'Starred']) {
    ok(NT[kind] === kind, `NT defines ${kind}`);
  }
  // Kinds actually emitted by the current monolith parser/codegen.
  for (const kind of ['Bool', 'Await', 'Yield', 'Pass', 'Break', 'Continue',
    'Raise', 'Del', 'Global', 'Nonlocal', 'ListComp', 'DictComp', 'SetComp']) {
    ok(NT[kind] === kind, `NT defines emitted kind ${kind}`);
  }
  ok(Object.isFrozen(NT), 'NT is frozen');
}

// ----- ast.mjs: mk + is ----------------------------------------------------
{
  const n = mk(NT.Assign, { targets: ['x'], value: { type: NT.Num, value: 1 } });
  eq(n, { type: 'Assign', targets: ['x'], value: { type: 'Num', value: 1 } },
    'mk builds {type, ...props}');
  ok(is(n, NT.Assign), 'is() true for matching type');
  ok(!is(n, NT.Call), 'is() false for non-matching type');
  ok(!is(null, NT.Assign), 'is() null-safe (null)');
  ok(!is(undefined, NT.Assign), 'is() null-safe (undefined)');
}

// ----- ast.mjs: acceptance node shapes ------------------------------------
{
  // "x = 1" — Name + Num + Assign kinds exist & compose.
  const assign = mk(NT.Assign, {
    targets: [mk(NT.Name, { id: 'x' })],
    value: mk(NT.Num, { value: 1 }),
  });
  eq(assign, {
    type: 'Assign',
    targets: [{ type: 'Name', id: 'x' }],
    value: { type: 'Num', value: 1 },
  }, 'x = 1 node shape');

  // "import math"
  eq(mk(NT.Import, { names: [{ module: 'math', alias: null }] }),
    { type: 'Import', names: [{ module: 'math', alias: null }] },
    'import math shape');

  // "import numpy as np"
  eq(mk(NT.Import, { names: [{ module: 'numpy', alias: 'np' }] }),
    { type: 'Import', names: [{ module: 'numpy', alias: 'np' }] },
    'import numpy as np shape');

  // "from collections import defaultdict, Counter"
  eq(mk(NT.ImportFrom, {
    module: 'collections',
    names: [{ name: 'defaultdict', alias: null }, { name: 'Counter', alias: null }],
    star: false,
  }), {
    type: 'ImportFrom',
    module: 'collections',
    names: [{ name: 'defaultdict', alias: null }, { name: 'Counter', alias: null }],
    star: false,
  }, 'from collections import defaultdict, Counter shape');

  // "from m import *"
  eq(mk(NT.ImportFrom, { module: 'm', names: [], star: true }),
    { type: 'ImportFrom', module: 'm', names: [], star: true },
    'from m import * shape');
}

// ----- runtime-names.mjs ---------------------------------------------------
{
  eq(RT, {
    slice: '__slice', index: '__index', in_: '__in', repr: '__repr',
    matmul: '__matmul', mkexc: '__mkexc', isexc: '__isexc', lastexc: '__lastexc',
    import_: '__import', ssInstalled: '__ssInstalled',
  }, 'RT table exact');
  ok(Object.isFrozen(RT), 'RT is frozen');

  // REQUIRED_RUNTIME_NAMES = every RT value + 'Set'.
  for (const v of Object.values(RT)) {
    ok(REQUIRED_RUNTIME_NAMES.includes(v), `REQUIRED includes ${v}`);
  }
  ok(REQUIRED_RUNTIME_NAMES.includes('Set'), 'REQUIRED includes Set');
  ok(REQUIRED_RUNTIME_NAMES.length === Object.keys(RT).length + 1,
    'REQUIRED length = RT count + 1');
}

// ----- summary -------------------------------------------------------------
console.log(`contract.test.mjs: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
