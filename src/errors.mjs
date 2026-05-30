/**
 * Shared error type + keyword set for the snakescript pipeline.
 *
 * This is the single source of truth imported by the lexer and parser.
 * Ported verbatim (behavior-preserving) from the monolith src/snakescript.js
 * (errors block L24-32, KEYWORDS block L34-40).
 *
 * No dependencies — this module must land first conceptually.
 */

'use strict';

/**
 * Raised by the lexer/parser on a syntax error.
 *
 * The message is decorated with the (line, col) location exactly as the
 * monolith did, and the structured fields {message, name, line, col} are
 * exposed for programmatic inspection.
 *
 * @example
 *   throw new SnakeSyntaxError('Unexpected token', 3, 12);
 *   //=> Error: "Unexpected token (line 3, col 12)", .line===3, .col===12
 */
export class SnakeSyntaxError extends Error {
  /**
   * @param {string} message human-readable description (without location)
   * @param {number} line    1-based source line
   * @param {number} col     1-based source column
   */
  constructor(message, line, col) {
    super(`${message} (line ${line}, col ${col})`);
    this.name = 'SnakeSyntaxError';
    this.line = line;
    this.col = col;
  }
}

/**
 * Python keywords recognized by the lexer.
 *
 * Ported verbatim from the monolith so the lexer (which tags NAME vs KEYWORD)
 * and the parser (which dispatches on keyword text) agree on exactly one set.
 * 35 entries — covers every keyword the grammar references, including
 * async/await/with/assert/nonlocal/global/lambda/yield/del/raise/is.
 *
 * @type {Set<string>}
 */
export const KEYWORDS = new Set([
  'def', 'return', 'if', 'elif', 'else', 'while', 'for', 'in', 'break',
  'continue', 'pass', 'class', 'import', 'from', 'as', 'with', 'lambda',
  'and', 'or', 'not', 'is', 'None', 'True', 'False', 'global', 'nonlocal',
  'try', 'except', 'finally', 'raise', 'assert', 'del', 'yield', 'async', 'await',
]);
