/**
 * [M-stdlib] math shim
 *
 * Maps Python's `math` module onto JS `Math` plus a few constants. Every
 * function returns a plain Number so default output JSON-serializes identically.
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const MATH_NAMES = [
  'pi', 'e', 'tau', 'inf', 'nan',
  'sqrt', 'floor', 'ceil', 'trunc', 'fabs', 'factorial',
  'exp', 'log', 'log2', 'log10', 'pow',
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
  'sinh', 'cosh', 'tanh',
  'degrees', 'radians', 'hypot', 'copysign', 'fmod',
  'gcd', 'isnan', 'isinf', 'isfinite', 'comb', 'perm',
];

/**
 * Live math namespace (Node-testable). Pure-JS; ignores kernel.
 * @param {object} _kernel runtime kernel (unused)
 * @returns {object} math namespace
 */
function factory(_kernel) {
  const gcd2 = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; };
  const factorial = (n) => { if (n < 0) throw new Error('factorial() not defined for negative values'); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
  return {
    pi: Math.PI,
    e: Math.E,
    tau: Math.PI * 2,
    inf: Infinity,
    nan: NaN,
    sqrt: (x) => Math.sqrt(x),
    floor: (x) => Math.floor(x),
    ceil: (x) => Math.ceil(x),
    trunc: (x) => Math.trunc(x),
    fabs: (x) => Math.abs(x),
    factorial,
    exp: (x) => Math.exp(x),
    log: (x, base) => (base === undefined ? Math.log(x) : Math.log(x) / Math.log(base)),
    log2: (x) => Math.log2(x),
    log10: (x) => Math.log10(x),
    pow: (x, y) => Math.pow(x, y),
    sin: (x) => Math.sin(x),
    cos: (x) => Math.cos(x),
    tan: (x) => Math.tan(x),
    asin: (x) => Math.asin(x),
    acos: (x) => Math.acos(x),
    atan: (x) => Math.atan(x),
    atan2: (y, x) => Math.atan2(y, x),
    sinh: (x) => Math.sinh(x),
    cosh: (x) => Math.cosh(x),
    tanh: (x) => Math.tanh(x),
    degrees: (x) => (x * 180) / Math.PI,
    radians: (x) => (x * Math.PI) / 180,
    hypot: (...a) => Math.hypot(...a),
    copysign: (x, y) => (Math.sign(y) < 0 || Object.is(y, -0) ? -Math.abs(x) : Math.abs(x)),
    fmod: (x, y) => x % y,
    gcd: (...a) => a.reduce((g, n) => gcd2(g, n), 0),
    isnan: (x) => Number.isNaN(x),
    isinf: (x) => x === Infinity || x === -Infinity,
    isfinite: (x) => Number.isFinite(x),
    comb: (n, k) => (k < 0 || k > n ? 0 : factorial(n) / (factorial(k) * factorial(n - k))),
    perm: (n, k = n) => (k < 0 || k > n ? 0 : factorial(n) / factorial(n - k)),
  };
}

// PRELUDE fragment: builds the live factory inline and binds __ss_math.
const SOURCE = `
(function(){
  var gcd2 = function(a,b){ a=Math.abs(a); b=Math.abs(b); while(b){ var t=b; b=a%b; a=t; } return a; };
  var factorial = function(n){ if(n<0) throw new Error('factorial() not defined for negative values'); var r=1; for(var i=2;i<=n;i++) r*=i; return r; };
  G.__ss_math = {
    pi: Math.PI, e: Math.E, tau: Math.PI*2, inf: Infinity, nan: NaN,
    sqrt: function(x){return Math.sqrt(x);}, floor: function(x){return Math.floor(x);},
    ceil: function(x){return Math.ceil(x);}, trunc: function(x){return Math.trunc(x);},
    fabs: function(x){return Math.abs(x);}, factorial: factorial,
    exp: function(x){return Math.exp(x);},
    log: function(x,base){return base===undefined?Math.log(x):Math.log(x)/Math.log(base);},
    log2: function(x){return Math.log2(x);}, log10: function(x){return Math.log10(x);},
    pow: function(x,y){return Math.pow(x,y);},
    sin: function(x){return Math.sin(x);}, cos: function(x){return Math.cos(x);}, tan: function(x){return Math.tan(x);},
    asin: function(x){return Math.asin(x);}, acos: function(x){return Math.acos(x);}, atan: function(x){return Math.atan(x);},
    atan2: function(y,x){return Math.atan2(y,x);},
    sinh: function(x){return Math.sinh(x);}, cosh: function(x){return Math.cosh(x);}, tanh: function(x){return Math.tanh(x);},
    degrees: function(x){return x*180/Math.PI;}, radians: function(x){return x*Math.PI/180;},
    hypot: function(){return Math.hypot.apply(Math, arguments);},
    copysign: function(x,y){return (Math.sign(y)<0||Object.is(y,-0))?-Math.abs(x):Math.abs(x);},
    fmod: function(x,y){return x%y;},
    gcd: function(){var a=Array.prototype.slice.call(arguments); return a.reduce(function(g,n){return gcd2(g,n);},0);},
    isnan: function(x){return Number.isNaN(x);}, isinf: function(x){return x===Infinity||x===-Infinity;},
    isfinite: function(x){return Number.isFinite(x);},
    comb: function(n,k){return (k<0||k>n)?0:factorial(n)/(factorial(k)*factorial(n-k));},
    perm: function(n,k){ if(k===undefined)k=n; return (k<0||k>n)?0:factorial(n)/factorial(n-k);}
  };
})();
`;

export default {
  name: 'math',
  all: MATH_NAMES,
  factory,
  SOURCE,
};
