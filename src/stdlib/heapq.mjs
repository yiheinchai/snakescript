export const SOURCE = `
(function(){
  if (typeof globalThis === 'undefined') return;
  var G = globalThis;
  function siftDown(a, start, pos){
    var newitem = a[pos];
    while (pos > start) {
      var parent = (pos - 1) >> 1;
      if (newitem < a[parent]) { a[pos] = a[parent]; pos = parent; }
      else break;
    }
    a[pos] = newitem;
  }
  function siftUp(a, pos){
    var endpos = a.length;
    var startpos = pos;
    var newitem = a[pos];
    var childpos = 2 * pos + 1;
    while (childpos < endpos) {
      var rightpos = childpos + 1;
      if (rightpos < endpos && !(a[childpos] < a[rightpos])) childpos = rightpos;
      a[pos] = a[childpos];
      pos = childpos;
      childpos = 2 * pos + 1;
    }
    a[pos] = newitem;
    siftDown(a, startpos, pos);
  }
  G.__ss_heapq = {
    heapify: function(a){
      var n = a.length;
      for (var i = (n >> 1) - 1; i >= 0; i--) siftUp(a, i);
    },
    heappush: function(a, item){
      a.push(item);
      siftDown(a, 0, a.length - 1);
    },
    heappop: function(a){
      var lastelt = a.pop();
      if (a.length) {
        var returnitem = a[0];
        a[0] = lastelt;
        siftUp(a, 0);
        return returnitem;
      }
      return lastelt;
    },
    heapreplace: function(a, item){
      var returnitem = a[0];
      a[0] = item;
      siftUp(a, 0);
      return returnitem;
    },
    heappushpop: function(a, item){
      if (a.length && a[0] < item) {
        var t = a[0]; a[0] = item; item = t;
        siftUp(a, 0);
      }
      return item;
    },
    nsmallest: function(n, iterable){
      var a = Array.from(iterable);
      a.sort(function(x, y){ return x - y; });
      return a.slice(0, n);
    },
    nlargest: function(n, iterable){
      var a = Array.from(iterable);
      a.sort(function(x, y){ return y - x; });
      return a.slice(0, n);
    },
  };
})();
`;

export const factory = (kernel) => globalThis.__ss_heapq;

export const all = [
  'heapify', 'heappush', 'heappop', 'heapreplace', 'heappushpop', 'nsmallest', 'nlargest',
];

export default { name: 'heapq', SOURCE, factory, all };
