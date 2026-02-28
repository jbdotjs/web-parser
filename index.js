/**
 * web-parser – public JavaScript API layer.
 *
 * Loads the native napi-rs binding and re-exports every symbol with
 * additional ergonomic helpers so callers never need to require the
 * raw .node module directly.
 */

"use strict";

const native = require("./web_parser.node");

// ─── Re-export raw classes & objects ─────────────────────────────────────────

const {
  HtmlDocument,
  parseHtml,
  parseFile,
  batchParse,
  batchParseFiles,
  htmlToMarkdown,
  batchHtmlToMarkdown,
  batchFilesToMarkdown,
  extractTitle,
  extractLinks,
  extractText,
} = native;

// ─── Ergonomic pipeline helpers ───────────────────────────────────────────────

/**
 * Fluent pipeline builder.
 *
 * @example
 * const results = await pipeline(filePaths)
 *   .parseFiles()
 *   .filterErrors()
 *   .toMarkdown()
 *   .run();
 */
class Pipeline {
  #steps = [];
  #input;

  constructor(input) {
    this.#input = input;
  }

  /** Parse each item as an HTML string. */
  parse() {
    this.#steps.push((items) => batchParse(items));
    return this;
  }

  /** Read each item as a file path and parse it. */
  parseFiles() {
    this.#steps.push((items) => batchParseFiles(items));
    return this;
  }

  /**
   * Drop results that contain errors.
   * Must follow a `parse` / `parseFiles` step.
   */
  filterErrors() {
    this.#steps.push((items) => items.filter((r) => r.error == null));
    return this;
  }

  /**
   * Convert the accumulated HTML strings to Markdown.
   * Works on raw string arrays **or** on BatchParseResult arrays.
   */
  toMarkdown() {
    this.#steps.push((items) => {
      if (items.length === 0) return [];
      // If the items are BatchParseResult objects, pull the source html from them.
      // Otherwise treat them as plain HTML strings.
      const first = items[0];
      if (typeof first === "string") {
        return batchHtmlToMarkdown(items);
      }
      return items.map((r) => ({
        ...r,
        markdown: r.document ? htmlToMarkdown(r.document.textContent) : null,
      }));
    });
    return this;
  }

  /** Apply a custom transformation function. */
  map(fn) {
    this.#steps.push((items) => items.map(fn));
    return this;
  }

  /** Execute the pipeline and return the final result. */
  run() {
    let current = this.#input;
    for (const step of this.#steps) {
      current = step(current);
    }
    return current;
  }
}

/**
 * Create a new Pipeline over an array of inputs (strings or file paths).
 *
 * @param {string[]} inputs
 * @returns {Pipeline}
 */
function pipeline(inputs) {
  return new Pipeline(inputs);
}

// ─── Convenience wrappers ─────────────────────────────────────────────────────

/**
 * Parse a single HTML string and return a rich HtmlDocument.
 *
 * @param {string} html
 * @returns {import('./index').HtmlDocument}
 */
function parse(html) {
  return parseHtml(html);
}

/**
 * Parse a file and return a rich HtmlDocument.
 *
 * @param {string} filePath
 * @returns {import('./index').HtmlDocument}
 */
function fromFile(filePath) {
  return parseFile(filePath);
}

/**
 * Convert HTML → Markdown (single string).
 *
 * @param {string} html
 * @returns {string}
 */
function toMarkdown(html) {
  return htmlToMarkdown(html);
}

/**
 * Convert an array of HTML strings → Markdown in parallel.
 *
 * @param {string[]} htmlList
 * @returns {import('./index').BatchMarkdownResult[]}
 */
function batchToMarkdown(htmlList) {
  return batchHtmlToMarkdown(htmlList);
}

/**
 * Read files and convert each to Markdown in parallel.
 *
 * @param {string[]} filePaths
 * @returns {import('./index').BatchMarkdownResult[]}
 */
function batchFilesToMarkdownWrapper(filePaths) {
  return batchFilesToMarkdown(filePaths);
}

// ─── Exports ──────────────────────────────────────────────────────────────────

module.exports = {
  // Classes
  HtmlDocument,

  // Core parse functions
  parse,
  parseHtml,
  fromFile,
  parseFile,

  // Batch parse functions
  batchParse,
  batchParseFiles,

  // Markdown conversion
  toMarkdown,
  htmlToMarkdown,
  batchToMarkdown,
  batchHtmlToMarkdown,
  batchFilesToMarkdown: batchFilesToMarkdownWrapper,
  batchFilesToMarkdownRaw: batchFilesToMarkdown,

  // Quick helpers
  extractTitle,
  extractLinks,
  extractText,

  // Pipeline builder
  pipeline,
  Pipeline,
};
