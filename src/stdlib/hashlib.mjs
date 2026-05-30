/**
 * [M-stdlib] hashlib shim (pure-JS, dependency-free)
 *
 * Provides md5 / sha1 / sha256 as factory functions returning an updatable
 * hasher object exposing .update(s) (chainable), .hexdigest(), and .digest().
 * Hashing is computed over the UTF-8 bytes of the accumulated input string.
 * sha256 is the canonical NIST implementation; sha256('abc') == ba7816bf...20015ad.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const HASHLIB_NAMES = ['md5', 'sha1', 'sha256', 'new'];

// The hash core lives in ONE place as a JS-source string, shared by both the
// live (Node-testable) factory (via Function) and the PRELUDE SOURCE fragment.
// This keeps the algorithms DRY: a single canonical implementation.
const CORE = `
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

  function sha256Hex(input){
    var msg = (typeof input === 'string') ? utf8Bytes(input) : input.slice();
    var K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var bitLen = msg.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    var hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
    msg.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
    msg.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);
    function rotr(x, n){ return (x >>> n) | (x << (32 - n)); }
    var w = new Array(64);
    for (var off = 0; off < msg.length; off += 64){
      for (var t = 0; t < 16; t++){
        w[t] = ((msg[off + t*4] << 24) | (msg[off + t*4 + 1] << 16) | (msg[off + t*4 + 2] << 8) | (msg[off + t*4 + 3])) >>> 0;
      }
      for (var t2 = 16; t2 < 64; t2++){
        var s0 = rotr(w[t2-15], 7) ^ rotr(w[t2-15], 18) ^ (w[t2-15] >>> 3);
        var s1 = rotr(w[t2-2], 17) ^ rotr(w[t2-2], 19) ^ (w[t2-2] >>> 10);
        w[t2] = (w[t2-16] + s0 + w[t2-7] + s1) >>> 0;
      }
      var a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
      for (var i = 0; i < 64; i++){
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ ((~e) & g);
        var temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) >>> 0;
        h=g; g=f; f=e; e=(d + temp1) >>> 0; d=c; c=b; b=a; a=(temp1 + temp2) >>> 0;
      }
      H[0]=(H[0]+a)>>>0; H[1]=(H[1]+b)>>>0; H[2]=(H[2]+c)>>>0; H[3]=(H[3]+d)>>>0;
      H[4]=(H[4]+e)>>>0; H[5]=(H[5]+f)>>>0; H[6]=(H[6]+g)>>>0; H[7]=(H[7]+h)>>>0;
    }
    var out = '';
    for (var j = 0; j < 8; j++){ var hx=(H[j]>>>0).toString(16); while(hx.length<8) hx='0'+hx; out+=hx; }
    return out;
  }

  function md5Hex(input){
    var msg = (typeof input === 'string') ? utf8Bytes(input) : input.slice();
    function add32(a, b){ return (a + b) & 0xffffffff; }
    function rol(n, c){ return (n << c) | (n >>> (32 - c)); }
    function cmn(q, a, b, x, s, t){ a = add32(add32(a, q), add32(x, t)); return add32(rol(a, s), b); }
    function ff(a,b,c,d,x,s,t){ return cmn((b & c) | ((~b) & d), a, b, x, s, t); }
    function gg(a,b,c,d,x,s,t){ return cmn((b & d) | (c & (~d)), a, b, x, s, t); }
    function hh(a,b,c,d,x,s,t){ return cmn(b ^ c ^ d, a, b, x, s, t); }
    function ii(a,b,c,d,x,s,t){ return cmn(c ^ (b | (~d)), a, b, x, s, t); }
    var bitLen = msg.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    var loLen = bitLen >>> 0, hiLen = Math.floor(bitLen / 0x100000000) >>> 0;
    msg.push(loLen & 0xff, (loLen >>> 8) & 0xff, (loLen >>> 16) & 0xff, (loLen >>> 24) & 0xff);
    msg.push(hiLen & 0xff, (hiLen >>> 8) & 0xff, (hiLen >>> 16) & 0xff, (hiLen >>> 24) & 0xff);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    var x = new Array(16);
    for (var off = 0; off < msg.length; off += 64){
      for (var i = 0; i < 16; i++){
        x[i] = msg[off + i*4] | (msg[off + i*4 + 1] << 8) | (msg[off + i*4 + 2] << 16) | (msg[off + i*4 + 3] << 24);
      }
      var a=a0,b=b0,c=c0,d=d0;
      a=ff(a,b,c,d,x[0],7,0xd76aa478);d=ff(d,a,b,c,x[1],12,0xe8c7b756);c=ff(c,d,a,b,x[2],17,0x242070db);b=ff(b,c,d,a,x[3],22,0xc1bdceee);
      a=ff(a,b,c,d,x[4],7,0xf57c0faf);d=ff(d,a,b,c,x[5],12,0x4787c62a);c=ff(c,d,a,b,x[6],17,0xa8304613);b=ff(b,c,d,a,x[7],22,0xfd469501);
      a=ff(a,b,c,d,x[8],7,0x698098d8);d=ff(d,a,b,c,x[9],12,0x8b44f7af);c=ff(c,d,a,b,x[10],17,0xffff5bb1);b=ff(b,c,d,a,x[11],22,0x895cd7be);
      a=ff(a,b,c,d,x[12],7,0x6b901122);d=ff(d,a,b,c,x[13],12,0xfd987193);c=ff(c,d,a,b,x[14],17,0xa679438e);b=ff(b,c,d,a,x[15],22,0x49b40821);
      a=gg(a,b,c,d,x[1],5,0xf61e2562);d=gg(d,a,b,c,x[6],9,0xc040b340);c=gg(c,d,a,b,x[11],14,0x265e5a51);b=gg(b,c,d,a,x[0],20,0xe9b6c7aa);
      a=gg(a,b,c,d,x[5],5,0xd62f105d);d=gg(d,a,b,c,x[10],9,0x02441453);c=gg(c,d,a,b,x[15],14,0xd8a1e681);b=gg(b,c,d,a,x[4],20,0xe7d3fbc8);
      a=gg(a,b,c,d,x[9],5,0x21e1cde6);d=gg(d,a,b,c,x[14],9,0xc33707d6);c=gg(c,d,a,b,x[3],14,0xf4d50d87);b=gg(b,c,d,a,x[8],20,0x455a14ed);
      a=gg(a,b,c,d,x[13],5,0xa9e3e905);d=gg(d,a,b,c,x[2],9,0xfcefa3f8);c=gg(c,d,a,b,x[7],14,0x676f02d9);b=gg(b,c,d,a,x[12],20,0x8d2a4c8a);
      a=hh(a,b,c,d,x[5],4,0xfffa3942);d=hh(d,a,b,c,x[8],11,0x8771f681);c=hh(c,d,a,b,x[11],16,0x6d9d6122);b=hh(b,c,d,a,x[14],23,0xfde5380c);
      a=hh(a,b,c,d,x[1],4,0xa4beea44);d=hh(d,a,b,c,x[4],11,0x4bdecfa9);c=hh(c,d,a,b,x[7],16,0xf6bb4b60);b=hh(b,c,d,a,x[10],23,0xbebfbc70);
      a=hh(a,b,c,d,x[13],4,0x289b7ec6);d=hh(d,a,b,c,x[0],11,0xeaa127fa);c=hh(c,d,a,b,x[3],16,0xd4ef3085);b=hh(b,c,d,a,x[6],23,0x04881d05);
      a=hh(a,b,c,d,x[9],4,0xd9d4d039);d=hh(d,a,b,c,x[12],11,0xe6db99e5);c=hh(c,d,a,b,x[15],16,0x1fa27cf8);b=hh(b,c,d,a,x[2],23,0xc4ac5665);
      a=ii(a,b,c,d,x[0],6,0xf4292244);d=ii(d,a,b,c,x[7],10,0x432aff97);c=ii(c,d,a,b,x[14],15,0xab9423a7);b=ii(b,c,d,a,x[5],21,0xfc93a039);
      a=ii(a,b,c,d,x[12],6,0x655b59c3);d=ii(d,a,b,c,x[3],10,0x8f0ccc92);c=ii(c,d,a,b,x[10],15,0xffeff47d);b=ii(b,c,d,a,x[1],21,0x85845dd1);
      a=ii(a,b,c,d,x[8],6,0x6fa87e4f);d=ii(d,a,b,c,x[15],10,0xfe2ce6e0);c=ii(c,d,a,b,x[6],15,0xa3014314);b=ii(b,c,d,a,x[13],21,0x4e0811a1);
      a=ii(a,b,c,d,x[4],6,0xf7537e82);d=ii(d,a,b,c,x[11],10,0xbd3af235);c=ii(c,d,a,b,x[2],15,0x2ad7d2bb);b=ii(b,c,d,a,x[9],21,0xeb86d391);
      a0=add32(a0,a); b0=add32(b0,b); c0=add32(c0,c); d0=add32(d0,d);
    }
    function le(n){ var s=''; for(var i=0;i<4;i++){ var byte=(n>>>(i*8))&0xff; var h=byte.toString(16); if(h.length<2) h='0'+h; s+=h; } return s; }
    return le(a0) + le(b0) + le(c0) + le(d0);
  }

  function sha1Hex(input){
    var msg = (typeof input === 'string') ? utf8Bytes(input) : input.slice();
    var bitLen = msg.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    var hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
    msg.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
    msg.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);
    var h0=0x67452301,h1=0xEFCDAB89,h2=0x98BADCFE,h3=0x10325476,h4=0xC3D2E1F0;
    function rol(n, c){ return ((n << c) | (n >>> (32 - c))) >>> 0; }
    var w = new Array(80);
    for (var off = 0; off < msg.length; off += 64){
      for (var t = 0; t < 16; t++){
        w[t] = ((msg[off + t*4] << 24) | (msg[off + t*4 + 1] << 16) | (msg[off + t*4 + 2] << 8) | (msg[off + t*4 + 3])) >>> 0;
      }
      for (var t2 = 16; t2 < 80; t2++){ w[t2] = rol(w[t2-3] ^ w[t2-8] ^ w[t2-14] ^ w[t2-16], 1); }
      var a=h0,b=h1,c=h2,d=h3,e=h4;
      for (var i = 0; i < 80; i++){
        var f, k;
        if (i < 20){ f = (b & c) | ((~b) & d); k = 0x5A827999; }
        else if (i < 40){ f = b ^ c ^ d; k = 0x6ED9EBA1; }
        else if (i < 60){ f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
        else { f = b ^ c ^ d; k = 0xCA62C1D6; }
        var temp = (rol(a, 5) + f + e + k + w[i]) >>> 0;
        e=d; d=c; c=rol(b, 30); b=a; a=temp;
      }
      h0=(h0+a)>>>0; h1=(h1+b)>>>0; h2=(h2+c)>>>0; h3=(h3+d)>>>0; h4=(h4+e)>>>0;
    }
    function he(n){ var hx=(n>>>0).toString(16); while(hx.length<8) hx='0'+hx; return hx; }
    return he(h0) + he(h1) + he(h2) + he(h3) + he(h4);
  }

  function makeHasher(hexFn){
    return function(data){
      var buf = (data === undefined || data === null) ? '' : String(data);
      return {
        update: function(s){ buf += String(s); return this; },
        hexdigest: function(){ return hexFn(buf); },
        digest: function(){
          var hex = hexFn(buf), bytes = [];
          for (var i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.substr(i, 2), 16));
          return bytes;
        }
      };
    };
  }

  function buildNamespace(){
    var ns = { sha256: makeHasher(sha256Hex), sha1: makeHasher(sha1Hex), md5: makeHasher(md5Hex) };
    ns['new'] = function(name, data){
      var fns = { sha256: sha256Hex, sha1: sha1Hex, md5: md5Hex };
      var fn = fns[String(name).toLowerCase()];
      if (!fn) throw new Error('unsupported hash type: ' + name);
      return makeHasher(fn)(data);
    };
    return ns;
  }
`;

/**
 * Live hashlib namespace (Node-testable). Pure-JS; kernel unused.
 * Builds the namespace by evaluating the shared CORE, keeping a single
 * canonical algorithm definition (DRY) between Node and the PRELUDE.
 * @param {object} _kernel runtime kernel (unused)
 * @returns {object} hashlib namespace
 */
function factory(_kernel) {
  // eslint-disable-next-line no-new-func
  const build = new Function(CORE + '\nreturn buildNamespace();');
  return build();
}

const SOURCE = `
(function(){
${CORE}
  G.__ss_hashlib = buildNamespace();
})();
`;

export default {
  name: 'hashlib',
  all: HASHLIB_NAMES,
  factory,
  SOURCE,
};
