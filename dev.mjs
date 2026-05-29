#!/usr/bin/env node
// snakescript dev server: static files + live-reload. Edit any .py / .html / .js / .json /
// .css and the browser reloads automatically (re-transpiling your Python on each load).
//   node dev.mjs            -> http://localhost:8000
//   node dev.mjs 5500       -> custom port
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync, watch } from "node:fs";
import { extname, join, normalize } from "node:path";

const ROOT = process.cwd();
const PORT = Number(process.argv[2]) || 8000;
const MIME = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".py": "text/plain",
};

// SSE clients to notify on change
const clients = new Set();

const LIVE_RELOAD_SNIPPET = `
<script>
/* snakescript dev live-reload */
(function () {
  function connect() {
    var es = new EventSource("/__livereload");
    es.onmessage = function (e) { if (e.data === "reload") location.reload(); };
    es.onerror = function () { es.close(); setTimeout(connect, 1000); };
  }
  connect();
})();
</script>
`;

const server = createServer((req, res) => {
  const url = req.url.split("?")[0];

  if (url === "/__livereload") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write("retry: 1000\n\n");
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }

  let p = decodeURIComponent(url);
  if (p === "/") p = "/index.html";
  const fp = normalize(join(ROOT, p));
  if (!fp.startsWith(ROOT) || !existsSync(fp) || statSync(fp).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404 not found: " + p);
    return;
  }
  const ext = extname(fp);
  const type = MIME[ext] || "application/octet-stream";
  // no-cache so edits always show
  const headers = { "Content-Type": type, "Cache-Control": "no-store" };

  if (ext === ".html") {
    let html = readFileSync(fp, "utf8");
    // inject live-reload client before </body> (or append)
    if (html.includes("</body>")) html = html.replace("</body>", LIVE_RELOAD_SNIPPET + "</body>");
    else html += LIVE_RELOAD_SNIPPET;
    res.writeHead(200, headers);
    res.end(html);
  } else {
    res.writeHead(200, headers);
    res.end(readFileSync(fp));
  }
});

// debounce-broadcast on file changes
let timer = null;
function triggerReload(file) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    process.stdout.write(`  ↻ ${file} changed — reloading ${clients.size} client(s)\n`);
    for (const res of clients) { try { res.write("data: reload\n\n"); } catch (_) {} }
  }, 80);
}

const WATCH_EXT = new Set([".py", ".html", ".js", ".mjs", ".json", ".css"]);
try {
  watch(ROOT, { recursive: true }, (_evt, filename) => {
    if (!filename) return;
    const f = String(filename);
    if (f.includes("node_modules") || f.includes(".git/") || f.startsWith(".git")) return;
    if (f.endsWith("index.html") && f !== "index.html") { /* allow */ }
    if (!WATCH_EXT.has(extname(f))) return;
    triggerReload(f);
  });
} catch (e) {
  console.error("file watching unavailable:", e.message);
}

server.listen(PORT, () => {
  console.log(`snakescript dev server  →  http://localhost:${PORT}/`);
  console.log(`watching ${ROOT} for *.py / *.html / *.js / *.json / *.css — edit & save to reload`);
});
