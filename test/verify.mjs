#!/usr/bin/env node
// Headless verification: serve the project, load index.html, exercise the app, and
// report any console errors / page errors / uncaught exceptions.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const ROOT = process.cwd();
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml" };

const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const fp = normalize(join(ROOT, p));
  if (!fp.startsWith(ROOT) || !existsSync(fp) || statSync(fp).isDirectory()) {
    res.writeHead(404); res.end("not found"); return;
  }
  res.writeHead(200, { "Content-Type": MIME[extname(fp)] || "application/octet-stream" });
  res.end(readFileSync(fp));
});

const port = await new Promise((r) => server.listen(0, () => r(server.address().port)));
const base = `http://localhost:${port}`;

let chromium;
try { ({ chromium } = await import("playwright")); }
catch { console.error("playwright not installed. Run: npx playwright install chromium"); process.exit(3); }

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
const logs = [];
page.on("console", (m) => { logs.push(`[${m.type()}] ${m.text()}`); if (m.type() === "error") errors.push("console.error: " + m.text()); });
page.on("pageerror", (e) => errors.push("pageerror: " + (e && e.message)));
page.on("requestfailed", (r) => { const u = r.url(); if (!u.includes("favicon")) errors.push("requestfailed: " + u + " " + (r.failure() && r.failure().errorText)); });

async function step(name, fn) {
  const before = errors.length;
  try { await fn(); } catch (e) { errors.push(`step '${name}' threw: ${e.message}`); }
  await page.waitForTimeout(250);
  const added = errors.slice(before);
  console.log(`  ${added.length ? "✗" : "✓"} ${name}${added.length ? " — " + added.length + " new error(s)" : ""}`);
}

console.log("Loading " + base + "/index.html ...");
await page.goto(base + "/index.html", { waitUntil: "networkidle" });
await page.waitForTimeout(600);

// 1. did snakescript run? main-content should be populated and globals defined.
await step("snakescript booted (globals defined)", async () => {
  const ok = await page.evaluate(() => typeof window.navigate === "function" && typeof window.App === "object");
  if (!ok) throw new Error("global navigate()/App not defined — snakescript did not execute");
});
await step("landing rendered", async () => {
  const html = await page.evaluate(() => document.getElementById("main-content")?.innerHTML.length || 0);
  if (!html) throw new Error("#main-content empty");
});
await step("navigate('dashboard')", () => page.evaluate(() => window.navigate("dashboard")));
await step("navigate('questions')", () => page.evaluate(() => window.navigate("questions")));
await step("quickPreset('mixed-20') builds a quiz", async () => {
  await page.evaluate(() => window.quickPreset && window.quickPreset("mixed-20"));
  await page.waitForTimeout(500);
  const onQuiz = await page.evaluate(() => window.App.currentPage);
  if (onQuiz !== "quiz") throw new Error("expected to be on quiz page, got " + onQuiz);
});
await step("select a choice + confirm", async () => {
  await page.evaluate(() => window.selectChoice && window.selectChoice(0));
  await page.evaluate(() => window.confirmAnswer && window.confirmAnswer());
});
await step("navigate('performance')", () => page.evaluate(() => window.navigate("performance")));
await step("navigate('osce')", async () => { await page.evaluate(() => window.navigate("osce")); await page.waitForTimeout(400); });
await step("navigate('flashcards-home')", () => page.evaluate(() => window.navigate("flashcards-home")));
await step("navigate('settings')", () => page.evaluate(() => window.navigate("settings")));
await step("back to landing", () => page.evaluate(() => window.navigate("landing")));

await page.screenshot({ path: "verify-screenshot.png", fullPage: false });
await browser.close();
server.close();

console.log(`\n${errors.length === 0 ? "PASS" : "FAIL"}: ${errors.length} error(s)`);
if (errors.length) {
  console.log("\nERRORS:\n" + errors.map((e, i) => `${i + 1}. ${e}`).join("\n"));
  console.log("\nrecent console logs:\n" + logs.slice(-25).join("\n"));
  process.exit(1);
}
console.log("screenshot -> verify-screenshot.png");
