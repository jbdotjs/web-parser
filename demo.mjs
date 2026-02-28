/**
 * demo.mjs – Node.js demo script for the web-parser native add-on.
 *
 * Run (after building the native module):
 *   node demo.mjs
 */

import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));

// Load the package from the project root.
const wp = require("./index.js");

const SAMPLE_DIR = resolve(__dirname, "sample_files");
const files = ["page1.html", "page2.html", "page3.html"].map((f) =>
  resolve(SAMPLE_DIR, f),
);

// ─── Utility ─────────────────────────────────────────────────────────────────

function section(title) {
  console.log("\n" + "═".repeat(60));
  console.log(`  ${title}`);
  console.log("═".repeat(60));
}

function sub(label) {
  console.log(`\n▶ ${label}`);
}

// ─── 1. Single-file parsing ───────────────────────────────────────────────────

section("1. Single-File Parsing");

for (const filePath of files) {
  const doc = wp.fromFile(filePath);
  const stats = doc.stats();
  const title = doc.title();

  console.log(`\nFile : ${filePath.split("/").pop()}`);
  console.log(`Title: ${title ?? "(none)"}`);
  console.log(
    `Stats: ${stats.tagCount} tags | ${stats.wordCount} words | ` +
      `${stats.linkCount} links | ${stats.imageCount} images | ${stats.headingCount} headings`,
  );
}

// ─── 2. CSS Selector queries ──────────────────────────────────────────────────

section("2. CSS Selector Queries on page3.html");

const page3 = wp.fromFile(files[2]);

sub('querySelector("h1")');
const h1 = page3.querySelector("h1");
console.log(`  tag: <${h1?.tagName}> | text: "${h1?.textContent.trim()}"`);

sub('querySelectorAll("article h3")');
const productTitles = page3.querySelectorAll("article h3");
productTitles.forEach((el) =>
  console.log(`  <${el.tagName}> → "${el.textContent.trim()}"`),
);

sub('querySelectorAll("img")');
const images = page3.querySelectorAll("img");
images.forEach((el) => {
  const alt = el.attributes.alt ?? "(no alt)";
  const src = el.attributes.src;
  console.log(`  src="${src}" alt="${alt}"`);
});

// ─── 3. Rich document info ────────────────────────────────────────────────────

section("3. Rich Document Info on page2.html");

const page2 = wp.fromFile(files[1]);

sub("Links");
page2
  .links()
  .forEach((l) => console.log(`  ${l.href.padEnd(55)} "${l.text.trim()}"`));

sub("Headings (with ID)");
page2
  .headings()
  .forEach((h) =>
    console.log(`  h${h.level} [id=${h.id ?? "none"}] → "${h.text.trim()}"`),
  );

sub("Meta tags");
page2.meta().forEach((m) => {
  if (m.name) console.log(`  name="${m.name}" content="${m.content}"`);
  if (m.charset) console.log(`  charset="${m.charset}"`);
});

// ─── 4. Batch parsing ────────────────────────────────────────────────────────

section("4. Batch Parsing (all three files in parallel)");

const batchResults = wp.batchParseFiles(files);
batchResults.forEach((r) => {
  const filename = files[r.index].split("/").pop();
  if (r.error) {
    console.log(`  [${filename}] ERROR: ${r.error}`);
  } else {
    const { stats, title, links, headings } = r.document;
    console.log(
      `  [${filename}] title="${title ?? "(none)"}" ` +
        `words=${stats.wordCount} links=${links.length} headings=${headings.length}`,
    );
  }
});

// ─── 5. Quick helper functions ────────────────────────────────────────────────

section("5. Quick Helper Functions");

const page1Html = readFileSync(files[0], "utf8");

sub("extractTitle");
console.log(" ", wp.extractTitle(page1Html));

sub("extractLinks");
const hrefs = wp.extractLinks(page1Html);
console.log("  Found", hrefs.length, "hrefs:", hrefs.slice(0, 4).join(", "));

sub('extractText("h2")  — first match');
console.log(" ", wp.extractText(page1Html, "h2"));

// ─── 6. HTML → Markdown (single) ─────────────────────────────────────────────

section("6. HTML → Markdown — page1.html (first 600 chars)");

const md1 = wp.fromFile(files[0]).toMarkdown();
console.log(md1.slice(0, 600));

// ─── 7. HTML → Markdown with skip_tags ───────────────────────────────────────

section("7. toMarkdownWithOptions — skipping <nav> and <footer>");

const docForOpts = wp.fromFile(files[0]);
const mdClean = docForOpts.toMarkdownWithOptions("nav,footer,style");
console.log(mdClean.slice(0, 600));

// ─── 8. Batch HTML → Markdown ────────────────────────────────────────────────

section("8. Batch HTML → Markdown (all three files in parallel)");

const mdResults = wp.batchFilesToMarkdown(files);
mdResults.forEach((r) => {
  const filename = files[r.index].split("/").pop();
  if (r.error) {
    console.log(`  [${filename}] ERROR: ${r.error}`);
  } else {
    const preview = r.markdown.slice(0, 80).replace(/\n/g, " ").trim();
    console.log(`  [${filename}] (${r.markdown.length} chars) "${preview}…"`);
  }
});

// ─── 9. Inline batch HTML strings ────────────────────────────────────────────

section("9. Inline Batch HTML-to-Markdown on synthetic strings");

const snippets = [
  "<h1>Hello World</h1><p>First snippet.</p>",
  "<h2>Second</h2><ul><li>Alpha</li><li>Beta</li></ul>",
  '<p>Just a <strong>bold</strong> paragraph with a <a href="/x">link</a>.</p>',
];
const inlineResults = wp.batchHtmlToMarkdown(snippets);
inlineResults.forEach((r) => {
  console.log(`  [${r.index}] ${r.markdown?.trim()}`);
});

// ─── 10. Pipeline builder ─────────────────────────────────────────────────────

section("10. Pipeline Builder");

sub("pipeline(files).parseFiles().filterErrors().run()");
const pipeResult = wp.pipeline(files).parseFiles().filterErrors().run();
pipeResult.forEach((r) => {
  const name = files[r.index].split("/").pop();
  console.log(
    `  [${name}] tags=${r.document.stats.tagCount} words=${r.document.stats.wordCount}`,
  );
});

// ─── 11. Document snapshot ────────────────────────────────────────────────────

section("11. Document Snapshot (page3.html) — product links only");

const snap = wp.fromFile(files[2]).snapshot();
console.log(`Title   : ${snap.title}`);
console.log(`Words   : ${snap.stats.wordCount}`);
console.log("Product links:");
snap.links
  .filter((l) => l.href.startsWith("/products"))
  .forEach((l) => console.log(`  ${l.href}  →  "${l.text.trim()}"`));

console.log("\nAll done. ✓");
