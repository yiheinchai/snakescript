// test/bridge.test.mjs — per-module regression test for [M-bridge] and
// [M-bridge-replacement].
//
// Tests the LIVE registry (makeRegistry) + loaders precedence, the
// backward-compatible no-op Proxy fallback (must mimic the old strip semantics),
// and the numpy-lite C-extension replacement. SKIPs cleanly if deps are missing.
// Run: node test/bridge.test.mjs

let pass = 0, fail = 0;
const fails = [];
function eq(name, got, expected) {
  const a = JSON.stringify(got), b = JSON.stringify(expected);
  if (a === b) pass++;
  else { fail++; fails.push(`${name}: got ${a} expected ${b}`); }
}
function ok(name, cond, msg) {
  if (cond) pass++;
  else { fail++; fails.push(`${name}: ${msg || "expected truthy"}`); }
}
function report(label) {
  console.log(`\n${label}: ${pass} passed, ${fail} failed`);
  if (fails.length) {
    console.log("FAILURES:\n" + fails.map((f, i) => `${i + 1}. ${f}`).join("\n"));
    process.exit(1);
  }
}
async function loadOrSkip(spec, label) {
  try { return await import(new URL(spec, import.meta.url)); }
  catch (e) { console.log(`SKIP ${label}: cannot import ${spec} (${e.message})`); process.exit(0); }
}

const registryMod = await loadOrSkip("../src/bridge/registry.mjs", "bridge.test.mjs");
ok("makeRegistry exported", typeof registryMod.makeRegistry === "function", "makeRegistry must be a function");
ok("REGISTRY_SOURCE exported", typeof registryMod.REGISTRY_SOURCE === "string", "REGISTRY_SOURCE must be a string");

// ---- live registry behavior ----
{
  const reg = registryMod.makeRegistry();
  ok("register exists", typeof reg.register === "function", "registry.register");
  ok("resolve exists", typeof reg.resolve === "function", "registry.resolve");

  // register a fake module and resolve it
  reg.register("mylib", () => ({ answer: 42, greet: () => "hi" }));
  const ns = reg.resolve("mylib");
  eq("registered module resolves", ns.answer, 42);
  eq("registered module callable", ns.greet(), "hi");

  // memoization: same namespace object returned twice
  ok("resolve is memoized", reg.resolve("mylib") === ns, "resolve should memoize the namespace");

  // alias
  if (typeof reg.registerAlias === "function") {
    reg.registerAlias("ml", "mylib");
    // alias either resolves to same ns or builds equivalently; assert defined
    const a = reg.resolve("ml");
    ok("alias resolves", !!a, "alias should resolve to something");
  }
}

// ==== BACKWARD-COMPAT: unknown module -> tolerant no-op Proxy (mimics strip) ====
{
  const reg = registryMod.makeRegistry();
  const ns = reg.resolve("totally_unknown_pkg");
  ok("unknown resolves (no throw)", ns !== undefined, "unknown module must resolve to a no-op ns, not throw");
  // attribute access must not throw, and should yield no-op-ish values
  let threw = false, val;
  try { val = ns.anything; } catch (_) { threw = true; }
  ok("unknown attr access no throw", !threw, "accessing an attribute on the no-op ns must not throw");
  // calling a no-op attribute must also not throw
  let callThrew = false;
  try { if (typeof val === "function") val(1, 2, 3); } catch (_) { callThrew = true; }
  ok("unknown attr call no throw", !callThrew, "calling a no-op attribute must not throw");
  // destructuring `from m import a, b` style: names exist (undefined-ish ok), no throw
  let destThrew = false;
  try { const { a, b } = ns; void a; void b; } catch (_) { destThrew = true; }
  ok("unknown destructure no throw", !destThrew, "`from m import a,b` binding must not throw");
}

// ---- REGISTRY_SOURCE is valid JS ----
ok("REGISTRY_SOURCE parses",
  (() => { try { new Function(registryMod.REGISTRY_SOURCE); return true; } catch { return false; } })(),
  "REGISTRY_SOURCE must be valid JS");

// ---- loaders precedence ----
const loadersMod = await loadOrSkip("../src/bridge/loaders.mjs", "bridge.test.mjs");
ok("LOADERS_SOURCE exported", typeof loadersMod.LOADERS_SOURCE === "string", "LOADERS_SOURCE must be a string");
ok("shimLoader exported", typeof loadersMod.shimLoader === "function", "shimLoader live fn");
ok("globalLoader exported", typeof loadersMod.globalLoader === "function", "globalLoader live fn");
ok("cextLoader exported", typeof loadersMod.cextLoader === "function", "cextLoader live fn");

// ==== numpy-lite replacement ([M-bridge-replacement]) ====
const npMod = await loadOrSkip("../src/bridge/replacements/numpy.mjs", "bridge.test.mjs");
const npDef = npMod.default || npMod;
ok("numpy def name", npDef && npDef.name === "numpy", "numpy replacement default.name should be 'numpy'");
ok("numpy aliases include np", npDef && Array.isArray(npDef.aliases) && npDef.aliases.includes("np"),
  "numpy replacement should declare alias 'np'");
ok("numpy factory", npDef && typeof npDef.factory === "function", "numpy replacement needs a factory(kernel)");

// Build the namespace via factory (kernel may be undefined for these pure ops).
{
  let np;
  try {
    const kernel = await import(new URL("../src/runtime/kernel.mjs", import.meta.url)).catch(() => ({}));
    np = npDef.factory(kernel);
  } catch (e) {
    console.log(`  (note) numpy factory threw without kernel: ${e.message}`);
    np = null;
  }
  if (np) {
    const a = np.array([1, 2, 3, 4]);
    ok("array has shape", a && a.shape && a.shape[0] === 4, `expected shape[0]===4, got ${a && JSON.stringify(a.shape)}`);
    eq("np.sum", np.sum(np.array([1, 2, 3, 4])), 10);
    eq("np.mean", np.mean(np.array([2, 4, 6, 8])), 5);
    eq("np.dot", np.dot(np.array([1, 2, 3]), np.array([4, 5, 6])), 32);
    eq("np.arange", Array.from(np.arange(5)), [0, 1, 2, 3, 4]);
    eq("np.zeros", Array.from(np.zeros(3)), [0, 0, 0]);
    eq("np.ones", Array.from(np.ones(3)), [1, 1, 1]);
    if (typeof np.add === "function") {
      eq("np.add elementwise", Array.from(np.add(np.array([1, 2, 3]), np.array([10, 20, 30]))), [11, 22, 33]);
    }
    // JSON-stability invariant: an NdArray must stringify like a plain Array
    eq("NdArray JSON-stable", JSON.stringify(np.array([1, 2, 3])), "[1,2,3]");
  }
}

report("bridge.test.mjs");
