var result;
function f() {
  try {
    throw ValueError("bad");
  } catch (e) {
    __lastexc = e;
    if (__isexc(e, ValueError)) {
      return "caught";
    }
    else { throw e; }
  }
}
globalThis.f = f;
result = f();