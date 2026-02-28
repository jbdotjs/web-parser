/**
 * benchmark.mjs
 *
 * Compares web-parser (napi-rs / Rust) against the two most performant
 * pure-JavaScript HTML parsers:
 *
 *   • node-html-parser  – popular, fast, CSS-selector support
 *   • htmlparser2       – battle-tested SAX/DOM parser used by cheerio
 *
 * For the HTML → Markdown scenario the JS side uses turndown (the most common
 * JS markdown converter) on top of htmlparser2.
 *
 * Scenarios
 * ─────────
 *  1. Parse – single document
 *  2. querySelector – single CSS selector on a parsed tree
 *  3. querySelectorAll – multi-element CSS selector query
 *  4. Extract all links – href extraction from every <a>
 *  5. Batch parse – 200 documents in one call
 *  6. HTML → Markdown – single document conversion
 *  7. Batch HTML → Markdown – 200 documents
 *
 * Run: node benchmark.mjs
 */

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Load contestants ──────────────────────────────────────────────────────────
const wp = require("./index.js"); // our addon
const nhp = require("node-html-parser"); // node-html-parser
const hp2 = require("htmlparser2"); // htmlparser2
const TurndownService = require("turndown");
const td = new TurndownService();

// ── Load sample HTML ──────────────────────────────────────────────────────────
const SAMPLE_DIR = resolve(__dirname, "sample_files");
const sampleFiles = ["page1.html", "page2.html", "page3.html"];
const sampleHtml = sampleFiles.map((f) =>
  readFileSync(resolve(SAMPLE_DIR, f), "utf8"),
);

// Build a larger ~50 KB document by repeating/expanding the samples
const bigHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="description" content="Large benchmark document">
  <meta name="author" content="Benchmark">
  <title>Large Benchmark Document</title>
</head>
<body>
${Array.from(
  { length: 80 },
  (_, i) => `
  <section id="section-${i}">
    <h2>Section ${i}: Lorem Ipsum</h2>
    <p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor
       incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud
       exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.</p>
    <ul>
      <li><a href="/item/${i}/a" title="Item A ${i}">Item A – entry ${i}</a></li>
      <li><a href="/item/${i}/b">Item B – entry ${i}</a></li>
      <li><a href="/item/${i}/c" rel="nofollow">Item C – entry ${i}</a></li>
    </ul>
    <img src="/images/img-${i}.jpg" alt="Image ${i}" width="400" height="300">
    <h3 id="sub-${i}">Subsection ${i}</h3>
    <p>Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore
       eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident.</p>
    <blockquote><p>Quote number ${i}: sunt in culpa qui officia deserunt mollit anim.</p></blockquote>
  </section>`,
).join("\n")}
</body>
</html>`;

// The primary document used for single-doc benchmarks is the big one
const HTML = bigHtml;

// 200-doc batch: mix of big + sample docs
const BATCH_SIZE = 200;
const batchInputs = Array.from({ length: BATCH_SIZE }, (_, i) =>
  i % 4 === 0 ? bigHtml : sampleHtml[i % 3],
);
const batchPaths = Array.from({ length: BATCH_SIZE }, (_, i) =>
  resolve(SAMPLE_DIR, sampleFiles[i % 3]),
);

// ── Benchmark engine ──────────────────────────────────────────────────────────

const WARMUP = 50;
const ITERS = 500;
const PAD_NAME = 28;
const PAD_OPS = 12;

function bench(label, fn, iters = ITERS, warmup = WARMUP) {
  // warm-up – let V8 JIT and the CPU cache settle
  for (let i = 0; i < warmup; i++) fn();

  const times = new Float64Array(iters);
  for (let i = 0; i < iters; i++) {
    const t0 = process.hrtime.bigint();
    fn();
    times[i] = Number(process.hrtime.bigint() - t0); // nanoseconds
  }

  times.sort();
  const median = times[Math.floor(iters * 0.5)];
  const p95 = times[Math.floor(iters * 0.95)];
  const p99 = times[Math.floor(iters * 0.99)];
  const mean = times.reduce((a, b) => a + b, 0) / iters;
  const opsPerSec = 1e9 / mean;

  return { label, median, p95, p99, mean, opsPerSec };
}

function fmtNs(ns) {
  if (ns >= 1e9) return `${(ns / 1e9).toFixed(2)} s `;
  if (ns >= 1e6) return `${(ns / 1e6).toFixed(2)} ms`;
  if (ns >= 1e3) return `${(ns / 1e3).toFixed(1)} µs`;
  return `${ns.toFixed(0)} ns`;
}

function fmtOps(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} M/s`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} K/s`;
  return `${n.toFixed(0)} /s`;
}

function printResults(results) {
  const winner = results.reduce((a, b) => (a.mean < b.mean ? a : b));

  const header = [
    "Contestant".padEnd(PAD_NAME),
    "ops/sec".padStart(PAD_OPS),
    "median".padStart(10),
    "p95".padStart(10),
    "p99".padStart(10),
    "vs winner".padStart(11),
  ].join("  ");
  console.log("  " + header);
  console.log("  " + "─".repeat(header.length));

  for (const r of results) {
    const isWinner = r === winner;
    const ratio = r.mean / winner.mean;
    const ratioStr = isWinner ? "🏆 winner" : `${ratio.toFixed(2)}×  slower`;
    const row = [
      r.label.padEnd(PAD_NAME),
      fmtOps(r.opsPerSec).padStart(PAD_OPS),
      fmtNs(r.median).padStart(10),
      fmtNs(r.p95).padStart(10),
      fmtNs(r.p99).padStart(10),
      ratioStr.padStart(11),
    ].join("  ");
    console.log("  " + (isWinner ? "\x1b[32m" + row + "\x1b[0m" : row));
  }
  console.log();
}

function section(title) {
  console.log("\n\x1b[1m\x1b[36m" + "═".repeat(70) + "\x1b[0m");
  console.log("\x1b[1m\x1b[36m  " + title + "\x1b[0m");
  console.log("\x1b[1m\x1b[36m" + "═".repeat(70) + "\x1b[0m");
}

// Pre-compute doc sizes
const htmlBytes = Buffer.byteLength(HTML, "utf8");
const batchBytes = batchInputs.reduce(
  (a, s) => a + Buffer.byteLength(s, "utf8"),
  0,
);

console.log("\n\x1b[1mweb-parser  ·  HTML benchmark\x1b[0m");
console.log(
  `Node.js ${process.version}  |  ${require("os").cpus()[0].model.trim()}  |  ${require("os").cpus().length} logical CPUs`,
);
console.log(
  `Single doc: ${(htmlBytes / 1024).toFixed(1)} KB   |   Batch: ${BATCH_SIZE} docs / ${(batchBytes / 1024).toFixed(1)} KB total`,
);

// ── 1. Parse ──────────────────────────────────────────────────────────────────
section("1. Parse — single document");

printResults([
  bench("web-parser (Rust/tl)", () => wp.parse(HTML)),
  bench("node-html-parser", () => nhp.parse(HTML)),
  bench("htmlparser2", () => hp2.parseDocument(HTML)),
]);

// ── 2. querySelector ──────────────────────────────────────────────────────────
section("2. querySelector — first matching element");

const wpDoc = wp.parse(HTML);
const nhpDoc = nhp.parse(HTML);
const hp2Doc = hp2.parseDocument(HTML);

printResults([
  bench("web-parser (Rust/tl)", () => wp.parse(HTML).querySelector("h3")),
  bench("node-html-parser", () => nhp.parse(HTML).querySelector("h3")),
  bench("htmlparser2 + domutils", () =>
    hp2.DomUtils.findOne(
      (n) => n.type === "tag" && n.name === "h3",
      hp2.parseDocument(HTML).children,
      true,
    ),
  ),
]);

// ── 3. querySelectorAll ───────────────────────────────────────────────────────
section("3. querySelectorAll — all matching elements");

printResults([
  bench("web-parser (Rust/tl)", () => wp.parse(HTML).querySelectorAll("h3")),
  bench("node-html-parser", () => nhp.parse(HTML).querySelectorAll("h3")),
  bench("htmlparser2 + domutils", () =>
    hp2.DomUtils.findAll(
      (n) => n.type === "tag" && n.name === "h3",
      hp2.parseDocument(HTML).children,
    ),
  ),
]);

// ── 4. Extract all links ──────────────────────────────────────────────────────
section("4. Extract all link hrefs — a[href]");

printResults([
  bench("web-parser extractLinks()", () => wp.extractLinks(HTML)),
  bench("web-parser .links()", () => wp.parse(HTML).links()),
  bench("node-html-parser", () =>
    nhp
      .parse(HTML)
      .querySelectorAll("a[href]")
      .map((a) => a.getAttribute("href")),
  ),
  bench("htmlparser2 + domutils", () => {
    const dom = hp2.parseDocument(HTML);
    return hp2.DomUtils.findAll(
      (n) => n.type === "tag" && n.name === "a",
      dom.children,
    )
      .map((n) => n.attribs?.href)
      .filter(Boolean);
  }),
]);

// ── 5. Batch parse ────────────────────────────────────────────────────────────
section(
  `5. Batch parse — ${BATCH_SIZE} documents (parallelised where supported)`,
);

// Reduce iterations for batch (each call processes 200 docs)
const BATCH_ITERS = 30;
const BATCH_WARMUP = 5;

printResults([
  bench(
    "web-parser batchParse()",
    () => wp.batchParse(batchInputs),
    BATCH_ITERS,
    BATCH_WARMUP,
  ),
  bench(
    "node-html-parser (serial)",
    () => batchInputs.map((h) => nhp.parse(h)),
    BATCH_ITERS,
    BATCH_WARMUP,
  ),
  bench(
    "htmlparser2 (serial)",
    () => batchInputs.map((h) => hp2.parseDocument(h)),
    BATCH_ITERS,
    BATCH_WARMUP,
  ),
]);

// ── 6. HTML → Markdown ────────────────────────────────────────────────────────
section("6. HTML → Markdown — single document");

printResults([
  bench("web-parser htmlToMarkdown()", () => wp.htmlToMarkdown(HTML)),
  bench("turndown (JS)", () => td.turndown(HTML)),
]);

// ── 7. Batch HTML → Markdown ──────────────────────────────────────────────────
section(
  `7. Batch HTML → Markdown — ${BATCH_SIZE} documents (parallelised where supported)`,
);

printResults([
  bench(
    "web-parser batchHtmlToMarkdown()",
    () => wp.batchHtmlToMarkdown(batchInputs),
    BATCH_ITERS,
    BATCH_WARMUP,
  ),
  bench(
    "turndown serial (JS)",
    () => batchInputs.map((h) => td.turndown(h)),
    BATCH_ITERS,
    BATCH_WARMUP,
  ),
]);

// ── 8. Batch parse files ──────────────────────────────────────────────────────
section(`8. Batch parse files from disk — ${BATCH_SIZE} files (read + parse)`);

printResults([
  bench(
    "web-parser batchParseFiles()",
    () => wp.batchParseFiles(batchPaths),
    BATCH_ITERS,
    BATCH_WARMUP,
  ),
  bench(
    "node-html-parser (serial)",
    () => batchPaths.map((p) => nhp.parse(readFileSync(p, "utf8"))),
    BATCH_ITERS,
    BATCH_WARMUP,
  ),
  bench(
    "htmlparser2 (serial)",
    () => batchPaths.map((p) => hp2.parseDocument(readFileSync(p, "utf8"))),
    BATCH_ITERS,
    BATCH_WARMUP,
  ),
]);

// ── Summary ───────────────────────────────────────────────────────────────────
console.log("\x1b[1m\x1b[32mBenchmark complete.\x1b[0m\n");
