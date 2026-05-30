var result;
function add(a, b = 10) {
  return (a + b);
}
globalThis.add = add;
result = add(5);