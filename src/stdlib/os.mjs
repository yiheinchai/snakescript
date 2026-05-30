/**
 * [M-stdlib] os shim
 *
 * Minimal browser-safe `os` namespace: sep/linesep/environ/getcwd plus a nested
 * `path` object (join/basename/dirname/splitext/exists/abspath/...). Filesystem
 * predicates return false (no FS in the browser); path string ops are real.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const OS_NAMES = ['sep', 'linesep', 'name', 'environ', 'getcwd', 'getenv', 'path'];

// Single canonical implementation shared (DRY) between Node factory and PRELUDE.
const CORE = `
  function buildNamespace(){
    var path = {
      sep: '/',
      join: function(){
        var parts = Array.prototype.slice.call(arguments);
        var out = '';
        for (var i = 0; i < parts.length; i++){
          var p = String(parts[i]);
          if (p === '') continue;
          if (p.charAt(0) === '/'){ out = p; }
          else if (out === '' || out.charAt(out.length - 1) === '/'){ out += p; }
          else { out += '/' + p; }
        }
        return out;
      },
      basename: function(p){ p = String(p); var idx = p.lastIndexOf('/'); return idx < 0 ? p : p.slice(idx + 1); },
      dirname: function(p){
        p = String(p); var idx = p.lastIndexOf('/');
        if (idx < 0) return ''; if (idx === 0) return '/'; return p.slice(0, idx);
      },
      splitext: function(p){
        p = String(p);
        var slash = p.lastIndexOf('/');
        var base = slash < 0 ? p : p.slice(slash + 1);
        var dot = base.lastIndexOf('.');
        if (dot <= 0) return [p, ''];
        var root = p.slice(0, p.length - (base.length - dot));
        return [root, base.slice(dot)];
      },
      exists: function(p){ return false; },
      isfile: function(p){ return false; },
      isdir: function(p){ return false; },
      abspath: function(p){ return String(p); },
      normpath: function(p){ return String(p); }
    };
    return {
      sep: '/',
      linesep: '\\n',
      name: 'posix',
      environ: {},
      getcwd: function(){ return '/'; },
      getenv: function(key, dflt){ return dflt === undefined ? null : dflt; },
      path: path
    };
  }
`;

/**
 * Live os namespace (Node-testable). Pure-JS; kernel unused.
 * @param {object} _kernel runtime kernel (unused)
 * @returns {object} os namespace
 */
function factory(_kernel) {
  // eslint-disable-next-line no-new-func
  const build = new Function(CORE + '\nreturn buildNamespace();');
  return build();
}

const SOURCE = `
(function(){
${CORE}
  G.__ss_os = buildNamespace();
})();
`;

export default {
  name: 'os',
  all: OS_NAMES,
  factory,
  SOURCE,
};
