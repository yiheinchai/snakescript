/**
 * [M-stdlib] random shim
 *
 * Seedable PRNG (mulberry32) so seed() is reproducible. Returns plain Numbers
 * and mutates plain Arrays in place (shuffle), preserving JSON identity.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const RANDOM_NAMES = [
  'seed', 'random', 'randint', 'randrange', 'choice', 'choices',
  'shuffle', 'uniform', 'sample', 'gauss',
];

/**
 * Live random namespace (Node-testable). Uses kernel.iter only to normalize
 * iterables passed to choice/sample/choices.
 * @param {object} kernel runtime kernel (for iter)
 * @returns {object} random namespace
 */
function factory(kernel) {
  const toArr = (seq) => (Array.isArray(seq) ? seq : Array.from(kernel && kernel.iter ? kernel.iter(seq) : seq));
  // mulberry32 deterministic PRNG.
  let state = (Date.now() >>> 0) || 1;
  const next = () => {
    state |= 0; state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const seed = (s) => {
    if (s === undefined || s === null) { state = (Date.now() >>> 0) || 1; }
    else if (typeof s === 'number') { state = (s >>> 0) || 1; }
    else { let h = 2166136261; const str = String(s); for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } state = (h >>> 0) || 1; }
  };
  const random = () => next();
  const uniform = (a, b) => a + (b - a) * next();
  const randint = (a, b) => a + Math.floor(next() * (b - a + 1)); // inclusive both ends
  const randrange = (a, b, step) => {
    let start = a; let stop = b; let st = step;
    if (b === undefined) { start = 0; stop = a; }
    if (st === undefined) st = 1;
    const n = Math.floor((stop - start) / st);
    return start + st * Math.floor(next() * n);
  };
  const choice = (seq) => { const a = toArr(seq); return a[Math.floor(next() * a.length)]; };
  const choices = (seq, opts) => {
    const a = toArr(seq);
    const k = (opts && opts.k) || 1;
    const out = [];
    for (let i = 0; i < k; i++) out.push(a[Math.floor(next() * a.length)]);
    return out;
  };
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return undefined; // Python shuffle returns None
  };
  const sample = (seq, k) => {
    const a = toArr(seq).slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a.slice(0, k);
  };
  const gauss = (mu = 0, sigma = 1) => {
    const u1 = next() || 1e-12; const u2 = next();
    return mu + sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
  return { seed, random, randint, randrange, choice, choices, shuffle, uniform, sample, gauss };
}

const SOURCE = `
(function(){
  var state = (Date.now()>>>0)||1;
  var next = function(){
    state|=0; state=(state+0x6D2B79F5)|0;
    var t = Math.imul(state^(state>>>15), 1|state);
    t = (t + Math.imul(t^(t>>>7), 61|t)) ^ t;
    return ((t^(t>>>14))>>>0)/4294967296;
  };
  var toArr = function(seq){ return Array.isArray(seq)?seq:Array.from(G.__iter?G.__iter(seq):seq); };
  G.__ss_random = {
    seed: function(s){
      if(s===undefined||s===null){ state=(Date.now()>>>0)||1; }
      else if(typeof s==='number'){ state=(s>>>0)||1; }
      else { var h=2166136261; var str=String(s); for(var i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619);} state=(h>>>0)||1; }
    },
    random: function(){ return next(); },
    uniform: function(a,b){ return a+(b-a)*next(); },
    randint: function(a,b){ return a+Math.floor(next()*(b-a+1)); },
    randrange: function(a,b,step){ var start=a,stop=b,st=step; if(b===undefined){start=0;stop=a;} if(st===undefined)st=1; var n=Math.floor((stop-start)/st); return start+st*Math.floor(next()*n); },
    choice: function(seq){ var a=toArr(seq); return a[Math.floor(next()*a.length)]; },
    choices: function(seq,opts){ var a=toArr(seq); var k=(opts&&opts.k)||1; var out=[]; for(var i=0;i<k;i++) out.push(a[Math.floor(next()*a.length)]); return out; },
    shuffle: function(arr){ for(var i=arr.length-1;i>0;i--){ var j=Math.floor(next()*(i+1)); var t=arr[i]; arr[i]=arr[j]; arr[j]=t; } return undefined; },
    sample: function(seq,k){ var a=toArr(seq).slice(); for(var i=a.length-1;i>0;i--){ var j=Math.floor(next()*(i+1)); var t=a[i]; a[i]=a[j]; a[j]=t; } return a.slice(0,k); },
    gauss: function(mu,sigma){ if(mu===undefined)mu=0; if(sigma===undefined)sigma=1; var u1=next()||1e-12; var u2=next(); return mu+sigma*Math.sqrt(-2*Math.log(u1))*Math.cos(2*Math.PI*u2); }
  };
})();
`;

export default {
  name: 'random',
  all: RANDOM_NAMES,
  factory,
  SOURCE,
};
