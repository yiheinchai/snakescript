/**
 * [M-stdlib] sys shim
 *
 * Minimal browser-safe `sys` namespace: platform/version/maxsize/argv plus a
 * no-op exit(). Values are constants so default JSON serialization is stable.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const SYS_NAMES = ['platform', 'version', 'version_info', 'maxsize', 'argv', 'path', 'exit'];

// Single canonical implementation shared (DRY) between Node factory and PRELUDE.
const CORE = `
  function buildNamespace(){
    return {
      platform: 'browser',
      version: '3.11.0 (snakescript)',
      version_info: [3, 11, 0],
      maxsize: Number.MAX_SAFE_INTEGER,
      argv: [''],
      path: [],
      byteorder: 'little',
      modules: {},
      executable: '',
      exit: function(code){ return undefined; }
    };
  }
`;

/**
 * Live sys namespace (Node-testable). Pure-JS; kernel unused.
 * @param {object} _kernel runtime kernel (unused)
 * @returns {object} sys namespace
 */
function factory(_kernel) {
  // eslint-disable-next-line no-new-func
  const build = new Function(CORE + '\nreturn buildNamespace();');
  return build();
}

const SOURCE = `
(function(){
${CORE}
  G.__ss_sys = buildNamespace();
})();
`;

export default {
  name: 'sys',
  all: SYS_NAMES,
  factory,
  SOURCE,
};
