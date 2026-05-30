// textwrap stdlib shim. Registered under name 'textwrap'.
// Dependency-free greedy word wrapping + dedent/indent/shorten.
export const NAME = 'textwrap';

export const SOURCE = `
(function(G){
  function wrap(text, width){
    if (width === undefined || width === null) width = 70;
    var words = String(text).split(/\\s+/).filter(function(w){ return w.length > 0; });
    var lines = [];
    var cur = '';
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (cur === '') {
        cur = w;
      } else if (cur.length + 1 + w.length <= width) {
        cur = cur + ' ' + w;
      } else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur !== '') lines.push(cur);
    return lines;
  }
  function fill(text, width){
    return wrap(text, width).join('\\n');
  }
  function shorten(text, width, placeholder){
    if (width === undefined || width === null) width = 70;
    if (placeholder === undefined || placeholder === null) placeholder = ' [...]';
    var words = String(text).split(/\\s+/).filter(function(w){ return w.length > 0; });
    var collapsed = words.join(' ');
    if (collapsed.length <= width) return collapsed;
    // Greedily pack whole words, reserving room for the placeholder.
    var max = width - placeholder.length;
    var cur = '';
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var candidate = cur === '' ? w : cur + ' ' + w;
      if (candidate.length <= max) {
        cur = candidate;
      } else {
        break;
      }
    }
    if (cur === '') {
      // Nothing fits; just truncate the placeholder itself to width.
      return placeholder.slice(0, width);
    }
    return cur + placeholder;
  }
  function dedent(text){
    var lines = String(text).split('\\n');
    var margin = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var stripped = line.replace(/^[ \\t]+/, '');
      if (stripped === '') continue; // ignore whitespace-only lines
      var indent = line.slice(0, line.length - stripped.length);
      if (margin === null) {
        margin = indent;
      } else {
        // Reduce margin to common prefix.
        var n = 0;
        var lim = Math.min(margin.length, indent.length);
        while (n < lim && margin.charAt(n) === indent.charAt(n)) n++;
        margin = margin.slice(0, n);
      }
    }
    if (!margin) return lines.map(function(l){
      return (l.replace(/^[ \\t]+/, '') === '') ? '' : l;
    }).join('\\n');
    return lines.map(function(l){
      if (l.replace(/^[ \\t]+/, '') === '') return '';
      return l.indexOf(margin) === 0 ? l.slice(margin.length) : l;
    }).join('\\n');
  }
  function indent(text, prefix){
    if (prefix === undefined || prefix === null) prefix = '';
    var lines = String(text).split('\\n');
    return lines.map(function(l){
      return l.replace(/^[ \\t]*$/, '') === '' ? l : prefix + l;
    }).join('\\n');
  }
  var m = {
    wrap: wrap,
    fill: fill,
    shorten: shorten,
    dedent: dedent,
    indent: indent
  };
  G.__ss_textwrap = m;
})(typeof globalThis !== 'undefined' ? globalThis : this);
`;

export const factory = (kernel) => (typeof globalThis !== 'undefined' ? globalThis : this).__ss_textwrap;

export const all = ['wrap', 'fill', 'shorten', 'dedent', 'indent'];

export default { name: NAME, SOURCE, factory, all };
