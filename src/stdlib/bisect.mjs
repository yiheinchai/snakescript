export const SOURCE = `
(function(){
  if (typeof globalThis === 'undefined') return;
  var G = globalThis;
  function bisectLeft(a, x, lo, hi){
    if (lo === undefined) lo = 0;
    if (hi === undefined) hi = a.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (a[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function bisectRight(a, x, lo, hi){
    if (lo === undefined) lo = 0;
    if (hi === undefined) hi = a.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (x < a[mid]) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }
  G.__ss_bisect = {
    bisect_left: bisectLeft,
    bisect_right: bisectRight,
    bisect: bisectRight,
    insort_left: function(a, x, lo, hi){
      var i = bisectLeft(a, x, lo, hi);
      a.splice(i, 0, x);
      return a;
    },
    insort_right: function(a, x, lo, hi){
      var i = bisectRight(a, x, lo, hi);
      a.splice(i, 0, x);
      return a;
    },
    insort: function(a, x, lo, hi){
      var i = bisectRight(a, x, lo, hi);
      a.splice(i, 0, x);
      return a;
    },
  };
})();
`;

export const factory = (kernel) => globalThis.__ss_bisect;

export const all = [
  'bisect_left', 'bisect_right', 'bisect', 'insort_left', 'insort_right', 'insort',
];

export default { name: 'bisect', SOURCE, factory, all };
