/**
 * Runtime-name registry — the single source of truth for the emitted runtime
 * identifier names, shared DRY between codegen (which emits calls to them),
 * the kernel (which installs them), the bridge (which installs __import), and
 * the bundler (which asserts the assembled PRELUDE defines every one).
 *
 * [M-contract] module. No dependencies.
 *
 * The `RT` table maps stable keys to the BYTE-COMPATIBLE emitted identifiers the
 * monolith used (__slice/__index/__in/__repr/__matmul/__mkexc/__isexc/__lastexc)
 * plus the new bridge/install names (__import, __ssInstalled). Keys are stable;
 * values are the literal names that appear in generated JS and in the PRELUDE.
 *
 * `REQUIRED_RUNTIME_NAMES` is every RT value plus 'Set' (host-provided): the
 * assertion list the bundler checks against the assembled runtime so a missing
 * or renamed runtime name fails the build instead of silently miscompiling.
 */

'use strict';

/**
 * Stable-key -> emitted-identifier map. Frozen so downstream code can rely on
 * `RT.slice === '__slice'` never drifting at runtime.
 *
 * @type {Readonly<Record<string,string>>}
 */
export const RT = Object.freeze({
  // Tier-0 byte-compatible helpers (must match the monolith PRELUDE exactly).
  slice: '__slice',
  index: '__index',
  in_: '__in',
  repr: '__repr',
  matmul: '__matmul',
  mkexc: '__mkexc',
  isexc: '__isexc',
  lastexc: '__lastexc',
  // New names introduced by the modular runtime/bridge.
  import_: '__import',
  ssInstalled: '__ssInstalled',
});

/**
 * Every emitted runtime name the assembled PRELUDE must define, plus 'Set'
 * (provided by the host environment / wrapCtor). The bundler asserts each of
 * these is present in the assembled runtime source.
 *
 * @type {string[]}
 */
export const REQUIRED_RUNTIME_NAMES = [...Object.values(RT), 'Set'];

export default { RT, REQUIRED_RUNTIME_NAMES };
