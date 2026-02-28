// ─── Data objects ──────────────────────────────────────────────────────────────

/** A single parsed HTML element returned from queries. */
export interface Element {
  tagName: string;
  textContent: string;
  innerHTML: string;
  outerHTML: string;
  attributes: Record<string, string>;
}

/** A hyperlink found in the document. */
export interface LinkInfo {
  href: string;
  text: string;
  title: string | null;
  rel: string | null;
}

/** An image found in the document. */
export interface ImageInfo {
  src: string;
  alt: string | null;
  title: string | null;
  width: string | null;
  height: string | null;
}

/** A heading (h1–h6) found in the document. */
export interface HeadingInfo {
  level: number;
  text: string;
  id: string | null;
}

/** A `<meta>` tag found in the document. */
export interface MetaInfo {
  name: string | null;
  property: string | null;
  content: string | null;
  charset: string | null;
  httpEquiv: string | null;
}

/** Summary statistics for a document. */
export interface DocumentStats {
  tagCount: number;
  linkCount: number;
  imageCount: number;
  headingCount: number;
  wordCount: number;
  charCount: number;
}

/** Serialisable snapshot of a parsed document (used in batch results). */
export interface HtmlDocumentData {
  title: string | null;
  links: LinkInfo[];
  images: ImageInfo[];
  headings: HeadingInfo[];
  meta: MetaInfo[];
  textContent: string;
  stats: DocumentStats;
}

/** Result entry from `batchParse` / `batchParseFiles`. */
export interface BatchParseResult {
  index: number;
  document: HtmlDocumentData | null;
  error: string | null;
}

/** Result entry from `batchHtmlToMarkdown` / `batchFilesToMarkdown`. */
export interface BatchMarkdownResult {
  index: number;
  markdown: string | null;
  error: string | null;
}

// ─── HtmlDocument class ───────────────────────────────────────────────────────

/** A parsed HTML document. Constructed via `parse()`, `parseHtml()`, or `fromFile()`. */
export declare class HtmlDocument {
  constructor(html: string);

  /** Return the raw HTML source. */
  source(): string;

  /** Return the document `<title>`, if present. */
  title(): string | null;

  /** Return the first element matching the given CSS selector. */
  querySelector(selector: string): Element | null;

  /** Return all elements matching the given CSS selector. */
  querySelectorAll(selector: string): Element[];

  /** Return the plain-text content of the document body. */
  textContent(): string;

  /** Return all hyperlinks. */
  links(): LinkInfo[];

  /** Return all images. */
  images(): ImageInfo[];

  /** Return all headings (h1–h6) in document order. */
  headings(): HeadingInfo[];

  /** Return all `<meta>` tags. */
  meta(): MetaInfo[];

  /** Return document statistics. */
  stats(): DocumentStats;

  /** Convert this document's HTML to Markdown. */
  toMarkdown(): string;

  /**
   * Convert to Markdown while skipping certain tags.
   * @param skipTags  Comma-separated tag names to omit, e.g. `"script,style"`.
   */
  toMarkdownWithOptions(skipTags: string): string;

  /** Return all elements with the given tag name. */
  getByTag(tagName: string): Element[];

  /** Return a serialisable snapshot of this document. */
  snapshot(): HtmlDocumentData;
}

// ─── Free functions ───────────────────────────────────────────────────────────

/** Parse an HTML string into an `HtmlDocument`. */
export declare function parse(html: string): HtmlDocument;
/** Parse an HTML string into an `HtmlDocument` (alias). */
export declare function parseHtml(html: string): HtmlDocument;
/** Read a file from disk and parse it as an `HtmlDocument`. */
export declare function fromFile(filePath: string): HtmlDocument;
/** Read a file from disk and parse it as an `HtmlDocument` (alias). */
export declare function parseFile(filePath: string): HtmlDocument;

/** Parse an array of HTML strings in parallel. */
export declare function batchParse(htmlList: string[]): BatchParseResult[];
/** Read and parse an array of file paths in parallel. */
export declare function batchParseFiles(paths: string[]): BatchParseResult[];

/** Convert a single HTML string to Markdown. */
export declare function toMarkdown(html: string): string;
/** Convert a single HTML string to Markdown (alias). */
export declare function htmlToMarkdown(html: string): string;
/** Convert an array of HTML strings to Markdown in parallel. */
export declare function batchToMarkdown(
  htmlList: string[],
): BatchMarkdownResult[];
/** Convert an array of HTML strings to Markdown in parallel (alias). */
export declare function batchHtmlToMarkdown(
  htmlList: string[],
): BatchMarkdownResult[];
/** Read file paths and convert each to Markdown in parallel. */
export declare function batchFilesToMarkdown(
  paths: string[],
): BatchMarkdownResult[];

/** Extract the `<title>` from an HTML string without a full parse. */
export declare function extractTitle(html: string): string | null;
/** Extract all `href` values from `<a>` tags. */
export declare function extractLinks(html: string): string[];
/** Extract the text of the first element matching a CSS selector. */
export declare function extractText(
  html: string,
  selector: string,
): string | null;

// ─── Pipeline ─────────────────────────────────────────────────────────────────

/** Fluent pipeline for chaining parse, transform, and conversion steps. */
export declare class Pipeline {
  constructor(inputs: string[]);
  /** Parse each item as an HTML string. */
  parse(): this;
  /** Treat each item as a file path and parse it. */
  parseFiles(): this;
  /** Drop results that contain errors. */
  filterErrors(): this;
  /** Convert to Markdown. */
  toMarkdown(): this;
  /** Apply a custom transformation. */
  map<T>(fn: (item: unknown) => T): Pipeline;
  /** Execute the pipeline and return the result. */
  run(): unknown;
}

/**
 * Create a fluent pipeline over an array of inputs.
 *
 * @example
 * const results = pipeline(filePaths).parseFiles().filterErrors().run();
 */
export declare function pipeline(inputs: string[]): Pipeline;
