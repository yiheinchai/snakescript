/**
 * AST vocabulary — the single source of truth for node-type strings, shared
 * DRY between the parser (which builds nodes) and codegen (which dispatches on
 * node.type). Independently-built parser and codegen compose only because they
 * agree on the exact string constants exported here.
 *
 * The `NT` table enumerates every node kind the current parser emits (verified
 * against the monolith's codegen `node.type === '...'` dispatch and the
 * parser's `{ type: '...' }` constructions), PLUS the new real Import /
 * ImportFrom shapes the monolith dropped, plus a few forward-looking kinds the
 * contract reserves (Comprehension, Starred) so 'py'-mode features can land
 * without re-touching this vocabulary.
 *
 * No behavioral logic lives here — pure data + two tiny pure helpers — so this
 * module cannot regress any test.
 *
 * Dependencies: none.
 */

'use strict';

/**
 * Node-type string enum. Keys and values are intentionally identical so that
 * `NT.For === 'For'`; downstream code may compare `node.type === NT.For`.
 *
 * @type {Readonly<Record<string,string>>}
 */
export const NT = Object.freeze({
  // ----- module root -----
  Module: 'Module',

  // ----- statements -----
  FunctionDef: 'FunctionDef',
  ClassDef: 'ClassDef',
  If: 'If',
  For: 'For',
  While: 'While',
  Try: 'Try',
  With: 'With',
  Return: 'Return',
  Assign: 'Assign',
  AugAssign: 'AugAssign',
  Expr: 'Expr',
  Pass: 'Pass',
  Break: 'Break',
  Continue: 'Continue',
  Raise: 'Raise',
  Del: 'Del',
  Global: 'Global',
  Nonlocal: 'Nonlocal',
  // Real import nodes — the monolith silently dropped imports; we now build them.
  Import: 'Import',
  ImportFrom: 'ImportFrom',

  // ----- expressions -----
  Name: 'Name',
  Num: 'Num',
  Str: 'Str',
  Bool: 'Bool',
  FString: 'FString',
  Call: 'Call',
  Attribute: 'Attribute',
  Subscript: 'Subscript',
  BinOp: 'BinOp',
  BoolOp: 'BoolOp',
  UnaryOp: 'UnaryOp',
  Compare: 'Compare',
  Lambda: 'Lambda',
  Await: 'Await',
  Yield: 'Yield',
  List: 'List',
  Dict: 'Dict',
  Set: 'Set',
  Tuple: 'Tuple',
  // Comprehensions: the monolith emits specialized kinds; a generic
  // Comprehension kind is reserved by the contract for the unified lowering.
  ListComp: 'ListComp',
  DictComp: 'DictComp',
  SetComp: 'SetComp',
  Comprehension: 'Comprehension',
  // Slicing + unpacking.
  Slice: 'Slice',
  Starred: 'Starred',

  // ----- additional kinds the live parser/codegen actually use -----
  // These are emitted by the monolith-faithful parser (mk(NT.X, ...)) and read
  // by codegen's genStatement/genExpr. They were omitted from the original
  // contract sketch; without them mk(NT.Conditional, ...) produced
  // {type: undefined, ...} and codegen threw "cannot generate expr: undefined".
  Block: 'Block',          // ;-separated simple-statement group
  Assert: 'Assert',        // assert <test>[, <msg>]
  Literal: 'Literal',      // None/True/False (emitted as raw null/true/false)
  Group: 'Group',          // parenthesized single expression (x)
  Conditional: 'Conditional', // ternary  body if test else orelse
  Walrus: 'Walrus',        // walrus assignment (:=)
});

/**
 * Node factory — DRY constructor used by the parser instead of inline object
 * literals. `mk(NT.Assign, { targets, value })` === `{ type:'Assign', targets, value }`.
 *
 * @param {string} type one of the NT.* values
 * @param {object} [props] additional node fields
 * @returns {object} the AST node
 */
export function mk(type, props) {
  return { type, ...props };
}

/**
 * Type guard — `is(node, NT.Call)` is true iff node is a Call node. Null-safe.
 *
 * @param {any} node a candidate AST node (may be null/undefined)
 * @param {string} type one of the NT.* values
 * @returns {boolean}
 */
export function is(node, type) {
  return !!node && node.type === type;
}

/*
 * Node shapes (documentation contract for parser + codegen):
 *
 *   Import:
 *     { type: 'Import',
 *       names: [ { module: 'a.b.c', alias: 'np' | null }, ... ] }
 *     // `import math`           -> names:[{module:'math', alias:null}]
 *     // `import numpy as np`    -> names:[{module:'numpy', alias:'np'}]
 *     // `import a.b.c`          -> names:[{module:'a.b.c', alias:null}]
 *
 *   ImportFrom:
 *     { type: 'ImportFrom',
 *       module: 'collections',
 *       names: [ { name: 'defaultdict', alias: null }, ... ],
 *       star: false }
 *     // `from collections import defaultdict, Counter`
 *     //   -> module:'collections',
 *     //      names:[{name:'defaultdict',alias:null},{name:'Counter',alias:null}],
 *     //      star:false
 *     // `from m import *`  -> module:'m', names:[], star:true
 */
