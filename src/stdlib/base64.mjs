/**
 * [M-stdlib] base64 shim (self-contained, no btoa/atob)
 *
 * b64encode / b64decode plus urlsafe and standard variants. Operates on strings,
 * treating bytes as UTF-8. Alphabet tables are implemented inline so there is no
 * dependency on btoa/atob availability.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const BASE64_NAMES = [
  'b64encode', 'b64decode',
  'standard_b64encode', 'standard_b64decode',
  'urlsafe_b64encode', 'urlsafe_b64decode',
];

// Single canonical implementation shared (DRY) between the Node-testable factory
// and the PRELUDE SOURCE fragment.
const CORE = `
  var STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  function utf8Bytes(str){
    str = String(str);
    var bytes = [];
    for (var i = 0; i < str.length; i++){
      var c = str.charCodeAt(i);
      if (c < 0x80){ bytes.push(c); }
      else if (c < 0x800){ bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length){
        var c2 = str.charCodeAt(i + 1);
        if (c2 >= 0xdc00 && c2 <= 0xdfff){
          var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
          bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
          i++;
        } else { bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
      } else { bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
    }
    return bytes;
  }

  function bytesToUtf8(bytes){
    var out = '', i = 0;
    while (i < bytes.length){
      var b = bytes[i++];
      if (b < 0x80){ out += String.fromCharCode(b); }
      else if (b < 0xe0){ out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f)); }
      else if (b < 0xf0){ out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)); }
      else {
        var cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      }
    }
    return out;
  }

  function encodeWith(alphabet, str){
    var bytes = utf8Bytes(str), out = '';
    for (var i = 0; i < bytes.length; i += 3){
      var b0 = bytes[i];
      var b1 = (i + 1 < bytes.length) ? bytes[i + 1] : 0;
      var b2 = (i + 2 < bytes.length) ? bytes[i + 2] : 0;
      var triple = (b0 << 16) | (b1 << 8) | b2;
      out += alphabet[(triple >> 18) & 0x3f];
      out += alphabet[(triple >> 12) & 0x3f];
      out += (i + 1 < bytes.length) ? alphabet[(triple >> 6) & 0x3f] : '=';
      out += (i + 2 < bytes.length) ? alphabet[triple & 0x3f] : '=';
    }
    return out;
  }

  function decodeWith(alphabet, str){
    str = String(str);
    var lookup = {};
    for (var k = 0; k < alphabet.length; k++) lookup[alphabet[k]] = k;
    var bytes = [], acc = 0, accBits = 0;
    for (var i = 0; i < str.length; i++){
      var ch = str[i];
      if (ch === '=' ) break;
      var v = lookup[ch];
      if (v === undefined) continue;
      acc = (acc << 6) | v;
      accBits += 6;
      if (accBits >= 8){ accBits -= 8; bytes.push((acc >> accBits) & 0xff); }
    }
    return bytesToUtf8(bytes);
  }

  function buildNamespace(){
    return {
      b64encode: function(s){ return encodeWith(STD, s); },
      b64decode: function(s){ return decodeWith(STD, s); },
      standard_b64encode: function(s){ return encodeWith(STD, s); },
      standard_b64decode: function(s){ return decodeWith(STD, s); },
      urlsafe_b64encode: function(s){ return encodeWith(URL, s); },
      urlsafe_b64decode: function(s){ return decodeWith(URL, s); }
    };
  }
`;

/**
 * Live base64 namespace (Node-testable). Pure-JS; kernel unused.
 * @param {object} _kernel runtime kernel (unused)
 * @returns {object} base64 namespace
 */
function factory(_kernel) {
  // eslint-disable-next-line no-new-func
  const build = new Function(CORE + '\nreturn buildNamespace();');
  return build();
}

const SOURCE = `
(function(){
${CORE}
  G.__ss_base64 = buildNamespace();
})();
`;

export default {
  name: 'base64',
  all: BASE64_NAMES,
  factory,
  SOURCE,
};
