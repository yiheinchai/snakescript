/**
 * [M-stdlib] re shim
 *
 * Maps Python's `re` onto JS RegExp with a thin Match adapter. Translates the
 * common subset of Python flags and patterns. findall returns plain Arrays;
 * sub returns plain strings; Match exposes .group()/.groups()/.start()/.end().
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const RE_NAMES = ['compile', 'match', 'search', 'findall', 'finditer', 'sub', 'split', 'escape', 'I', 'M', 'S', 'IGNORECASE', 'MULTILINE', 'DOTALL'];

/**
 * Live re namespace (Node-testable). Pure JS; kernel unused.
 * @param {object} _kernel runtime kernel (unused)
 * @returns {object} re namespace
 */
function factory(_kernel) {
  const I = 1, M = 2, S = 4; // Python-ish flag bits
  const flagsToJs = (flags) => {
    let f = 'g';
    if (typeof flags === 'string') return flags.includes('g') ? flags : flags + 'g';
    if (flags & I) f += 'i';
    if (flags & M) f += 'm';
    if (flags & S) f += 's';
    return f;
  };
  // Python (?P<name>...) -> JS (?<name>...)
  const translate = (pat) => pat.replace(/\(\?P<([^>]+)>/g, '(?<$1>').replace(/\(\?P=([^)]+)\)/g, '\\k<$1>');

  function makeMatch(m, input) {
    if (!m) return null;
    return {
      group(i) {
        if (i === undefined || i === 0) return m[0];
        if (typeof i === 'string') return (m.groups && m.groups[i]) ?? null;
        return m[i] ?? null;
      },
      groups() { return Array.prototype.slice.call(m, 1); },
      groupdict() { return m.groups ? { ...m.groups } : {}; },
      start() { return m.index; },
      end() { return m.index + m[0].length; },
      span() { return [m.index, m.index + m[0].length]; },
      0: m[0],
      string: input,
    };
  }

  function Pattern(pat, flags) {
    const jsFlags = flagsToJs(flags);
    const src = translate(pat);
    const baseFlags = jsFlags.replace(/g/g, '');
    return {
      pattern: pat,
      match(s) { const r = new RegExp('^(?:' + src + ')', baseFlags); return makeMatch(r.exec(s), s); },
      search(s) { const r = new RegExp(src, baseFlags); return makeMatch(r.exec(s), s); },
      findall(s) {
        const r = new RegExp(src, baseFlags + 'g'); const out = []; let m;
        while ((m = r.exec(s)) !== null) {
          if (m.length > 2) out.push(Array.prototype.slice.call(m, 1));
          else if (m.length === 2) out.push(m[1]);
          else out.push(m[0]);
          if (m.index === r.lastIndex) r.lastIndex++;
        }
        return out;
      },
      finditer(s) {
        const r = new RegExp(src, baseFlags + 'g'); const out = []; let m;
        while ((m = r.exec(s)) !== null) { out.push(makeMatch(m, s)); if (m.index === r.lastIndex) r.lastIndex++; }
        return out;
      },
      sub(repl, s, count) {
        const r = new RegExp(src, baseFlags + 'g');
        let jsRepl = repl;
        if (typeof repl === 'string') jsRepl = repl.replace(/\\(\d+)/g, '$$$1');
        if (count === undefined || count === 0) return s.replace(r, jsRepl);
        let n = 0;
        return s.replace(r, (...args) => (n++ < count ? (typeof jsRepl === 'function' ? jsRepl(...args) : args[0].replace(new RegExp(src, baseFlags), jsRepl)) : args[0]));
      },
      split(s, maxsplit) {
        const r = new RegExp(src, baseFlags + 'g');
        if (maxsplit === undefined || maxsplit === 0) return s.split(r);
        const parts = s.split(r);
        if (parts.length <= maxsplit + 1) return parts;
        return parts.slice(0, maxsplit).concat(parts.slice(maxsplit).join(''));
      },
    };
  }

  return {
    I, M, S, IGNORECASE: I, MULTILINE: M, DOTALL: S,
    compile: (pat, flags) => Pattern(pat, flags),
    match: (pat, s, flags) => Pattern(pat, flags).match(s),
    search: (pat, s, flags) => Pattern(pat, flags).search(s),
    findall: (pat, s, flags) => Pattern(pat, flags).findall(s),
    finditer: (pat, s, flags) => Pattern(pat, flags).finditer(s),
    sub: (pat, repl, s, count, flags) => Pattern(pat, flags).sub(repl, s, count),
    split: (pat, s, maxsplit, flags) => Pattern(pat, flags).split(s, maxsplit),
    escape: (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  };
}

const SOURCE = `
(function(){
  var I=1, M=2, S=4;
  var flagsToJs = function(flags){ var f='g'; if(typeof flags==='string') return flags.indexOf('g')>=0?flags:flags+'g'; if(flags&I)f+='i'; if(flags&M)f+='m'; if(flags&S)f+='s'; return f; };
  var translate = function(pat){ return pat.replace(/\\(\\?P<([^>]+)>/g,'(?<$1>').replace(/\\(\\?P=([^)]+)\\)/g,'\\\\k<$1>'); };
  var makeMatch = function(m, input){
    if(!m) return null;
    return {
      group: function(i){ if(i===undefined||i===0) return m[0]; if(typeof i==='string'){ return (m.groups&&m.groups[i])!=null?m.groups[i]:null; } return m[i]!=null?m[i]:null; },
      groups: function(){ return Array.prototype.slice.call(m,1); },
      groupdict: function(){ return m.groups?Object.assign({},m.groups):{}; },
      start: function(){ return m.index; },
      end: function(){ return m.index+m[0].length; },
      span: function(){ return [m.index, m.index+m[0].length]; },
      0: m[0], string: input
    };
  };
  var Pattern = function(pat, flags){
    var jsFlags = flagsToJs(flags); var src = translate(pat); var baseFlags = jsFlags.replace(/g/g,'');
    return {
      pattern: pat,
      match: function(s){ var r=new RegExp('^(?:'+src+')', baseFlags); return makeMatch(r.exec(s), s); },
      search: function(s){ var r=new RegExp(src, baseFlags); return makeMatch(r.exec(s), s); },
      findall: function(s){ var r=new RegExp(src, baseFlags+'g'); var out=[]; var m; while((m=r.exec(s))!==null){ if(m.length>2) out.push(Array.prototype.slice.call(m,1)); else if(m.length===2) out.push(m[1]); else out.push(m[0]); if(m.index===r.lastIndex) r.lastIndex++; } return out; },
      finditer: function(s){ var r=new RegExp(src, baseFlags+'g'); var out=[]; var m; while((m=r.exec(s))!==null){ out.push(makeMatch(m,s)); if(m.index===r.lastIndex) r.lastIndex++; } return out; },
      sub: function(repl, s, count){ var r=new RegExp(src, baseFlags+'g'); var jsRepl=repl; if(typeof repl==='string') jsRepl=repl.replace(/\\\\(\\d+)/g,'$$$1'); if(count===undefined||count===0) return s.replace(r, jsRepl); var n=0; return s.replace(r, function(){ var args=Array.prototype.slice.call(arguments); return (n++<count)?(typeof jsRepl==='function'?jsRepl.apply(null,args):args[0].replace(new RegExp(src, baseFlags), jsRepl)):args[0]; }); },
      split: function(s, maxsplit){ var r=new RegExp(src, baseFlags+'g'); if(maxsplit===undefined||maxsplit===0) return s.split(r); var parts=s.split(r); if(parts.length<=maxsplit+1) return parts; return parts.slice(0,maxsplit).concat(parts.slice(maxsplit).join('')); }
    };
  };
  G.__ss_re = {
    I:I, M:M, S:S, IGNORECASE:I, MULTILINE:M, DOTALL:S,
    compile: function(pat,flags){ return Pattern(pat,flags); },
    match: function(pat,s,flags){ return Pattern(pat,flags).match(s); },
    search: function(pat,s,flags){ return Pattern(pat,flags).search(s); },
    findall: function(pat,s,flags){ return Pattern(pat,flags).findall(s); },
    finditer: function(pat,s,flags){ return Pattern(pat,flags).finditer(s); },
    sub: function(pat,repl,s,count,flags){ return Pattern(pat,flags).sub(repl,s,count); },
    split: function(pat,s,maxsplit,flags){ return Pattern(pat,flags).split(s,maxsplit); },
    escape: function(s){ return s.replace(/[.*+?^\${}()|[\\]\\\\]/g,'\\\\$&'); }
  };
})();
`;

export default {
  name: 're',
  all: RE_NAMES,
  factory,
  SOURCE,
};
