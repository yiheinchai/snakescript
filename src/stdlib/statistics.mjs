export const SOURCE = `
(function(){
  if (typeof globalThis === 'undefined') return;
  var G = globalThis;
  function toArr(it){ return Array.from(it); }
  function sum(a){ var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function sortedCopy(a){ var c = a.slice(); c.sort(function(x, y){ return x - y; }); return c; }
  G.__ss_statistics = {
    mean: function(data){ var a = toArr(data); return sum(a) / a.length; },
    fmean: function(data){ var a = toArr(data); return sum(a) / a.length; },
    median: function(data){
      var a = sortedCopy(toArr(data));
      var n = a.length;
      var mid = Math.floor(n / 2);
      if (n % 2 === 1) return a[mid];
      return (a[mid - 1] + a[mid]) / 2;
    },
    median_low: function(data){
      var a = sortedCopy(toArr(data));
      var n = a.length;
      if (n % 2 === 1) return a[Math.floor(n / 2)];
      return a[n / 2 - 1];
    },
    median_high: function(data){
      var a = sortedCopy(toArr(data));
      var n = a.length;
      if (n % 2 === 1) return a[Math.floor(n / 2)];
      return a[n / 2];
    },
    mode: function(data){
      var a = toArr(data);
      var counts = new Map();
      var order = [];
      for (var i = 0; i < a.length; i++) {
        var k = a[i];
        if (!counts.has(k)) { counts.set(k, 0); order.push(k); }
        counts.set(k, counts.get(k) + 1);
      }
      var best = order.length ? order[0] : undefined;
      var bestCount = -1;
      for (var j = 0; j < order.length; j++) {
        var c = counts.get(order[j]);
        if (c > bestCount) { bestCount = c; best = order[j]; }
      }
      return best;
    },
    pvariance: function(data, mu){
      var a = toArr(data);
      var m = (mu === undefined) ? sum(a) / a.length : mu;
      var t = 0;
      for (var i = 0; i < a.length; i++) { var d = a[i] - m; t += d * d; }
      return t / a.length;
    },
    pstdev: function(data, mu){
      return Math.sqrt(G.__ss_statistics.pvariance(data, mu));
    },
    variance: function(data, xbar){
      var a = toArr(data);
      var m = (xbar === undefined) ? sum(a) / a.length : xbar;
      var t = 0;
      for (var i = 0; i < a.length; i++) { var d = a[i] - m; t += d * d; }
      return t / (a.length - 1);
    },
    stdev: function(data, xbar){
      return Math.sqrt(G.__ss_statistics.variance(data, xbar));
    },
    harmonic_mean: function(data){
      var a = toArr(data);
      var t = 0;
      for (var i = 0; i < a.length; i++) { t += 1 / a[i]; }
      return a.length / t;
    },
  };
})();
`;

export const factory = (kernel) => globalThis.__ss_statistics;

export const all = [
  'mean', 'fmean', 'median', 'median_low', 'median_high', 'mode',
  'pvariance', 'pstdev', 'variance', 'stdev', 'harmonic_mean',
];

export default { name: 'statistics', SOURCE, factory, all };
