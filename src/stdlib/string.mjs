// string stdlib shim. Registered under name 'string'.
// Exposes module constants + capwords() via the import bridge.
export const NAME = 'string';

export const SOURCE = `
(function(G){
  var ascii_lowercase = 'abcdefghijklmnopqrstuvwxyz';
  var ascii_uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var ascii_letters = ascii_lowercase + ascii_uppercase;
  var digits = '0123456789';
  var hexdigits = '0123456789abcdefABCDEF';
  var octdigits = '01234567';
  // Build punctuation from char codes to avoid quote-escaping fragility.
  // Char codes correspond to the Python string.punctuation set, in order.
  var __punctCodes = [33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,58,59,60,61,62,63,64,91,92,93,94,95,96,123,124,125,126];
  var punctuation = String.fromCharCode.apply(null, __punctCodes);
  var whitespace = ' \\t\\n\\r\\x0b\\x0c';
  var printable = digits + ascii_letters + punctuation + whitespace;
  var m = {
    ascii_lowercase: ascii_lowercase,
    ascii_uppercase: ascii_uppercase,
    ascii_letters: ascii_letters,
    digits: digits,
    hexdigits: hexdigits,
    octdigits: octdigits,
    punctuation: punctuation,
    whitespace: whitespace,
    printable: printable,
    capwords: function(s, sep){
      var parts;
      if (sep === undefined || sep === null) {
        parts = String(s).split(/\\s+/).filter(function(p){ return p.length > 0; });
        return parts.map(function(w){
          return w.length ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w;
        }).join(' ');
      }
      parts = String(s).split(sep);
      return parts.map(function(w){
        return w.length ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w;
      }).join(sep);
    }
  };
  G.__ss_string = m;
})(typeof globalThis !== 'undefined' ? globalThis : this);
`;

export const factory = (kernel) => (typeof globalThis !== 'undefined' ? globalThis : this).__ss_string;

export const all = [
  'ascii_lowercase', 'ascii_uppercase', 'ascii_letters', 'digits', 'hexdigits',
  'octdigits', 'punctuation', 'whitespace', 'printable', 'capwords',
];

export default { name: NAME, SOURCE, factory, all };
