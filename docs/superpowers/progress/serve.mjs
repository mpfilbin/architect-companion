#!/usr/bin/env node
// Serves the progress page on localhost, rebuilt from parts.json and git on each visit (at most every 10 s).
//   node docs/superpowers/progress/serve.mjs [port]      then open http://localhost:4173
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] ?? 4173);
let cached = null;

function build() {
  if (cached && Date.now() - cached.at < 10_000) return cached.html;
  const dir = mkdtempSync(join(tmpdir(), "migration-progress-"));
  try {
    execFileSync(process.execPath, [join(here, "build.mjs"), dir], { stdio: "pipe" });
    const html = readFileSync(join(dir, "progress.html"), "utf8").replace("</head>", '<meta http-equiv="refresh" content="60">\n</head>');
    cached = { at: Date.now(), html };
    return html;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

createServer((request, response) => {
  if (request.url?.split("?")[0] !== "/") {
    response.writeHead(404).end("Not found");
    return;
  }
  try {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(build());
  } catch (error) {
    response.writeHead(500, { "content-type": "text/plain; charset=utf-8" }).end(`Could not build the page:\n${error instanceof Error ? error.message : error}`);
  }
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}`));
