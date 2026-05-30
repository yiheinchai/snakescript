/**
 * [M-stdlib] index — aggregates all stdlib shims.
 *
 * Responsibilities:
 *  - SHIMS: name -> shim-descriptor map ({ name, all, factory, SOURCE }).
 *  - registerAll(registry): register each shim into the bridge registry via the
 *    shimLoader convention so `import math` resolves to the live namespace.
 *  - sourceFor(names): concatenate the SOURCE fragments for the imported module
 *    names, for usage-driven PRELUDE assembly (zero bloat when nothing imported).
 *
 * Every shim is built ON TOP of the runtime kernel (single eq/repr/iter) — no
 * duplicated semantics. SOURCE fragments bind their namespace onto the global
 * as `__ss_<name>` so the bridge registry / __import can hand it back.
 *
 * Kernel access: the live (Node-testable) factory form needs eq/repr/iter. At
 * install time the kernel functions are present on globalThis (installed by the
 * assembled PRELUDE as __eq/__repr/__iter/__truthy). We read them from there so
 * this module has NO static dependency that would break the zero-dep bundler or
 * standalone loading before runtime/kernel.mjs exists. Does NOT import codegen.
 */

import math from './math.mjs';
import random from './random.mjs';
import json from './json.mjs';
import re from './re.mjs';
import datetime from './datetime.mjs';
import collections from './collections.mjs';
import itertools from './itertools.mjs';
import functools from './functools.mjs';
import typing from './typing.mjs';
import statistics from './statistics.mjs';
import heapq from './heapq.mjs';
import bisect from './bisect.mjs';
import enumShim from './enum.mjs';
import string from './string.mjs';
import textwrap from './textwrap.mjs';
import copy from './copy.mjs';
import hashlib from './hashlib.mjs';
import base64 from './base64.mjs';
import os from './os.mjs';
import sys from './sys.mjs';

/** name -> shim descriptor. */
export const SHIMS = {
  math, random, json, re, datetime, collections, itertools, functools, typing,
  statistics, heapq, bisect, enum: enumShim, string, textwrap, copy, hashlib, base64, os, sys,
};

/**
 * Build a kernel-shaped object of live functions for passing to factories.
 * Prefers the installed globals (G.__eq/__repr/__iter/__truthy) so there is a
 * single shared semantics implementation; falls back to minimal pure-JS
 * implementations when the kernel has not been installed (standalone tests).
 * @returns {{eq:Function, repr:Function, iter:Function, truthy:Function}}
 */
function resolveKernel() {
  const G = typeof globalThis !== 'undefined' ? globalThis : {};
  if (typeof G.__eq === 'function' && typeof G.__iter === 'function') {
    return {
      eq: G.__eq,
      repr: G.__repr || ((v) => String(v)),
      iter: G.__iter,
      truthy: G.__truthy || ((v) => Boolean(v)),
    };
  }
  // Minimal standalone fallback (only used before kernel is installed).
  const eq = (a, b) => {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => eq(x, b[i]));
    return false;
  };
  return {
    eq,
    repr: (v) => (typeof v === 'string' ? JSON.stringify(v) : String(v)),
    iter: (v) => {
      if (v == null) return [];
      if (typeof v === 'string') return Array.from(v);
      if (typeof v[Symbol.iterator] === 'function') return v;
      if (typeof v === 'object') return Object.keys(v);
      return [v];
    },
    truthy: (v) => Boolean(v),
  };
}

/**
 * Register every shim into the bridge registry under the shimLoader convention.
 * Each factory is invoked lazily by the registry; the live kernel is resolved at
 * call time so installation order (kernel-before-shims) is respected.
 * @param {{register:Function}} registry from makeRegistry()
 */
export function registerAll(registry) {
  if (!registry || typeof registry.register !== 'function') {
    throw new TypeError('registerAll(registry): registry must expose register(name, factory)');
  }
  for (const key of Object.keys(SHIMS)) {
    const shim = SHIMS[key];
    // Lazy, memoized-by-registry factory; resolve kernel at resolution time.
    registry.register(shim.name, () => shim.factory(resolveKernel()));
  }
}

/**
 * Concatenate the SOURCE fragments for the given imported module names.
 * Used by the import pre-pass to assemble only the needed PRELUDE fragments.
 * Unknown / non-stdlib names are silently skipped (handled by other loaders).
 * @param {string[]} names module names to include
 * @returns {string} concatenated JS source fragments (may be empty)
 */
export function sourceFor(names) {
  if (!names || !names.length) return '';
  const seen = new Set();
  const out = [];
  for (const name of names) {
    if (seen.has(name)) continue;
    seen.add(name);
    const shim = SHIMS[name];
    if (shim && shim.SOURCE) {
      out.push(shim.SOURCE);
      // Registration bridge. Two shim styles coexist:
      //  - "registerModule" style (math/json/...): the SOURCE itself calls
      //    registerModule(name, factory). Nothing more to do.
      //  - "global" style (statistics/heapq/.../string/textwrap/enum/...): the
      //    SOURCE only installs G.__ss_<name>. For `import <name>` to resolve via
      //    the loader chain, that namespace must be registered into the table.
      //    We emit a guarded registerModule for those so both styles end up in
      //    the registry uniformly. The guard keeps it idempotent and harmless if
      //    a SOURCE already registered itself.
      if (!/registerModule\s*\(/.test(shim.SOURCE)) {
        const g = `globalThis.__ss_${shim.name}`;
        out.push(
          `if (typeof registerModule === 'function' && typeof ${g} !== 'undefined') {` +
          ` registerModule(${JSON.stringify(shim.name)}, function(){ return ${g}; }); }`
        );
      }
    }
  }
  return out.join('\n');
}

export default { SHIMS, registerAll, sourceFor };
