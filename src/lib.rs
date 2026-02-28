#![deny(clippy::all)]

use napi::bindgen_prelude::*;
use napi_derive::napi;
use rayon::prelude::*;
use std::collections::HashMap;

// ─── Data objects ─────────────────────────────────────────────────────────────

#[napi(object)]
#[derive(Clone)]
pub struct Element {
    pub tag_name: String,
    pub text_content: String,
    pub inner_html: String,
    pub outer_html: String,
    pub attributes: HashMap<String, String>,
}

#[napi(object)]
#[derive(Clone)]
pub struct LinkInfo {
    pub href: String,
    pub text: String,
    pub title: Option<String>,
    pub rel: Option<String>,
}

#[napi(object)]
#[derive(Clone)]
pub struct ImageInfo {
    pub src: String,
    pub alt: Option<String>,
    pub title: Option<String>,
    pub width: Option<String>,
    pub height: Option<String>,
}

#[napi(object)]
#[derive(Clone)]
pub struct HeadingInfo {
    pub level: u32,
    pub text: String,
    pub id: Option<String>,
}

#[napi(object)]
#[derive(Clone)]
pub struct MetaInfo {
    pub name: Option<String>,
    pub property: Option<String>,
    pub content: Option<String>,
    pub charset: Option<String>,
    pub http_equiv: Option<String>,
}

#[napi(object)]
#[derive(Clone)]
pub struct DocumentStats {
    pub tag_count: u32,
    pub link_count: u32,
    pub image_count: u32,
    pub heading_count: u32,
    pub word_count: u32,
    pub char_count: u32,
}

#[napi(object)]
#[derive(Clone)]
pub struct HtmlDocumentData {
    pub title: Option<String>,
    pub links: Vec<LinkInfo>,
    pub images: Vec<ImageInfo>,
    pub headings: Vec<HeadingInfo>,
    pub meta: Vec<MetaInfo>,
    pub text_content: String,
    pub stats: DocumentStats,
}

#[napi(object)]
#[derive(Clone)]
pub struct BatchParseResult {
    pub index: u32,
    pub document: Option<HtmlDocumentData>,
    pub error: Option<String>,
}

#[napi(object)]
#[derive(Clone)]
pub struct BatchMarkdownResult {
    pub index: u32,
    pub markdown: Option<String>,
    pub error: Option<String>,
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/// Collect all attributes from a tl HTMLTag into an owned HashMap.
/// tl's Attributes::iter() yields (Cow<str>, Option<Cow<str>>).
fn collect_attrs(tag: &tl::HTMLTag) -> HashMap<String, String> {
    tag.attributes()
        .iter()
        .map(|(k, v)| (k.into_owned(), v.map(|x| x.into_owned()).unwrap_or_default()))
        .collect()
}

/// Get the value of a named attribute.
/// Using &'static str satisfies the Bytes<'a> Into bound for any document lifetime.
fn attr_s(tag: &tl::HTMLTag, name: &'static str) -> Option<String> {
    tag.attributes()
        .get(name)
        .flatten()
        .map(|v| v.as_utf8_str().into_owned())
}

/// Convert a NodeHandle to an owned Element.
/// Correct API: NodeHandle::get(parser) — not VDom::get_node().
fn node_to_element(handle: tl::NodeHandle, parser: &tl::Parser) -> Option<Element> {
    let node = handle.get(parser)?;
    let tag = node.as_tag()?;
    Some(Element {
        tag_name: tag.name().as_utf8_str().into_owned(),
        text_content: tag.inner_text(parser).into_owned(),
        inner_html: tag.inner_html(parser),
        outer_html: tag.outer_html(parser),
        attributes: collect_attrs(tag),
    })
}

/// Parse HTML and produce a full HtmlDocumentData snapshot.
fn extract_document_data(html: &str) -> Result<HtmlDocumentData> {
    let vdom = tl::parse(html, tl::ParserOptions::default())
        .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
    let parser = vdom.parser();

    let title = vdom
        .query_selector("title")
        .and_then(|mut it| it.next())
        .and_then(|h| h.get(parser))
        .and_then(|n| n.as_tag())
        .map(|t| t.inner_text(parser).into_owned())
        .filter(|s| !s.trim().is_empty());

    let links: Vec<LinkInfo> = vdom
        .query_selector("a[href]")
        .map(|it| {
            it.filter_map(|h| {
                let tag = h.get(parser)?.as_tag()?;
                Some(LinkInfo {
                    href: attr_s(tag, "href").unwrap_or_default(),
                    text: tag.inner_text(parser).into_owned(),
                    title: attr_s(tag, "title"),
                    rel: attr_s(tag, "rel"),
                })
            })
            .collect()
        })
        .unwrap_or_default();

    let images: Vec<ImageInfo> = vdom
        .query_selector("img")
        .map(|it| {
            it.filter_map(|h| {
                let tag = h.get(parser)?.as_tag()?;
                Some(ImageInfo {
                    src: attr_s(tag, "src").unwrap_or_default(),
                    alt: attr_s(tag, "alt"),
                    title: attr_s(tag, "title"),
                    width: attr_s(tag, "width"),
                    height: attr_s(tag, "height"),
                })
            })
            .collect()
        })
        .unwrap_or_default();

    let mut headings: Vec<HeadingInfo> = Vec::new();
    for level in 1u32..=6 {
        let sel = format!("h{}", level);
        if let Some(it) = vdom.query_selector(&sel) {
            for h in it {
                if let Some(tag) = h.get(parser).and_then(|n| n.as_tag()) {
                    headings.push(HeadingInfo {
                        level,
                        text: tag.inner_text(parser).into_owned(),
                        id: attr_s(tag, "id"),
                    });
                }
            }
        }
    }

    let meta: Vec<MetaInfo> = vdom
        .query_selector("meta")
        .map(|it| {
            it.filter_map(|h| {
                let tag = h.get(parser)?.as_tag()?;
                Some(MetaInfo {
                    name: attr_s(tag, "name"),
                    property: attr_s(tag, "property"),
                    content: attr_s(tag, "content"),
                    charset: attr_s(tag, "charset"),
                    http_equiv: attr_s(tag, "http-equiv"),
                })
            })
            .collect()
        })
        .unwrap_or_default();

    let text_content = vdom
        .query_selector("body")
        .and_then(|mut it| it.next())
        .and_then(|h| h.get(parser))
        .and_then(|n| n.as_tag())
        .map(|t| t.inner_text(parser).into_owned())
        .unwrap_or_else(|| {
            vdom.nodes()
                .iter()
                .filter_map(|n| n.as_tag())
                .map(|t| t.inner_text(parser).into_owned())
                .collect::<Vec<_>>()
                .join(" ")
        });

    let word_count = text_content.split_whitespace().count() as u32;
    let char_count = text_content.len() as u32;
    let tag_count = vdom.nodes().iter().filter(|n| n.as_tag().is_some()).count() as u32;

    Ok(HtmlDocumentData {
        title,
        stats: DocumentStats {
            tag_count,
            link_count: links.len() as u32,
            image_count: images.len() as u32,
            heading_count: headings.len() as u32,
            word_count,
            char_count,
        },
        links,
        images,
        headings,
        meta,
        text_content,
    })
}

// ─── HtmlDocument class ───────────────────────────────────────────────────────

/// A parsed HTML document. Construct via `parseHtml()`, `parse()`, or `fromFile()`.
#[napi]
pub struct HtmlDocument {
    html: String,
}

#[napi]
impl HtmlDocument {
    #[napi(constructor)]
    pub fn new(html: String) -> Self {
        Self { html }
    }

    /// Return the raw HTML source.
    #[napi]
    pub fn source(&self) -> String {
        self.html.clone()
    }

    /// Return the document <title> content, if present.
    #[napi]
    pub fn title(&self) -> Result<Option<String>> {
        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();
        Ok(vdom
            .query_selector("title")
            .and_then(|mut it| it.next())
            .and_then(|h| h.get(parser))
            .and_then(|n| n.as_tag())
            .map(|t| t.inner_text(parser).into_owned())
            .filter(|s| !s.trim().is_empty()))
    }

    /// Return the first element matching the given CSS selector.
    #[napi]
    pub fn query_selector(&self, selector: String) -> Result<Option<Element>> {
        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();
        Ok(vdom
            .query_selector(&selector)
            .and_then(|mut it| it.next())
            .and_then(|h| node_to_element(h, parser)))
    }

    /// Return all elements matching the given CSS selector.
    #[napi]
    pub fn query_selector_all(&self, selector: String) -> Result<Vec<Element>> {
        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();
        Ok(vdom
            .query_selector(&selector)
            .map(|it| it.filter_map(|h| node_to_element(h, parser)).collect())
            .unwrap_or_default())
    }

    /// Return the plain-text body content.
    #[napi]
    pub fn text_content(&self) -> Result<String> {
        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();
        Ok(vdom
            .query_selector("body")
            .and_then(|mut it| it.next())
            .and_then(|h| h.get(parser))
            .and_then(|n| n.as_tag())
            .map(|t| t.inner_text(parser).into_owned())
            .unwrap_or_else(|| {
                vdom.nodes()
                    .iter()
                    .filter_map(|n| n.as_tag())
                    .map(|t| t.inner_text(parser).into_owned())
                    .collect::<Vec<_>>()
                    .join(" ")
            }))
    }

    /// Return all <a href> links.
    #[napi]
    pub fn links(&self) -> Result<Vec<LinkInfo>> {
        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();
        Ok(vdom
            .query_selector("a[href]")
            .map(|it| {
                it.filter_map(|h| {
                    let tag = h.get(parser)?.as_tag()?;
                    Some(LinkInfo {
                        href: attr_s(tag, "href").unwrap_or_default(),
                        text: tag.inner_text(parser).into_owned(),
                        title: attr_s(tag, "title"),
                        rel: attr_s(tag, "rel"),
                    })
                })
                .collect()
            })
            .unwrap_or_default())
    }

    /// Return all <img> images.
    #[napi]
    pub fn images(&self) -> Result<Vec<ImageInfo>> {
        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();
        Ok(vdom
            .query_selector("img")
            .map(|it| {
                it.filter_map(|h| {
                    let tag = h.get(parser)?.as_tag()?;
                    Some(ImageInfo {
                        src: attr_s(tag, "src").unwrap_or_default(),
                        alt: attr_s(tag, "alt"),
                        title: attr_s(tag, "title"),
                        width: attr_s(tag, "width"),
                        height: attr_s(tag, "height"),
                    })
                })
                .collect()
            })
            .unwrap_or_default())
    }

    /// Return all headings h1-h6 in document order.
    #[napi]
    pub fn headings(&self) -> Result<Vec<HeadingInfo>> {
        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();
        let mut headings: Vec<HeadingInfo> = Vec::new();
        for level in 1u32..=6 {
            let sel = format!("h{}", level);
            if let Some(it) = vdom.query_selector(&sel) {
                for h in it {
                    if let Some(tag) = h.get(parser).and_then(|n| n.as_tag()) {
                        headings.push(HeadingInfo {
                            level,
                            text: tag.inner_text(parser).into_owned(),
                            id: attr_s(tag, "id"),
                        });
                    }
                }
            }
        }
        Ok(headings)
    }

    /// Return all <meta> tags.
    #[napi]
    pub fn meta(&self) -> Result<Vec<MetaInfo>> {
        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();
        Ok(vdom
            .query_selector("meta")
            .map(|it| {
                it.filter_map(|h| {
                    let tag = h.get(parser)?.as_tag()?;
                    Some(MetaInfo {
                        name: attr_s(tag, "name"),
                        property: attr_s(tag, "property"),
                        content: attr_s(tag, "content"),
                        charset: attr_s(tag, "charset"),
                        http_equiv: attr_s(tag, "http-equiv"),
                    })
                })
                .collect()
            })
            .unwrap_or_default())
    }

    /// Return document statistics.
    #[napi]
    pub fn stats(&self) -> Result<DocumentStats> {
        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();
        let text_content = vdom
            .query_selector("body")
            .and_then(|mut it| it.next())
            .and_then(|h| h.get(parser))
            .and_then(|n| n.as_tag())
            .map(|t| t.inner_text(parser).into_owned())
            .unwrap_or_default();
        let link_count = vdom
            .query_selector("a[href]")
            .map(|it| it.count())
            .unwrap_or(0) as u32;
        let image_count = vdom
            .query_selector("img")
            .map(|it| it.count())
            .unwrap_or(0) as u32;
        let heading_count: u32 = (1..=6u32)
            .map(|l| {
                vdom.query_selector(&format!("h{}", l))
                    .map(|it| it.count() as u32)
                    .unwrap_or(0)
            })
            .sum();
        Ok(DocumentStats {
            tag_count: vdom.nodes().iter().filter(|n| n.as_tag().is_some()).count() as u32,
            link_count,
            image_count,
            heading_count,
            word_count: text_content.split_whitespace().count() as u32,
            char_count: text_content.len() as u32,
        })
    }

    /// Convert the document HTML to Markdown.
    #[napi]
    pub fn to_markdown(&self) -> Result<String> {
        htmd::convert(&self.html)
            .map_err(|e| Error::from_reason(format!("Markdown conversion error: {}", e)))
    }

    /// Convert to Markdown, skipping the listed tags (comma-separated, e.g. "script,style,nav").
    #[napi]
    pub fn to_markdown_with_options(&self, skip_tags: String) -> Result<String> {
        let tags_to_skip: Vec<String> = skip_tags
            .split(',')
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .collect();

        let vdom = tl::parse(&self.html, tl::ParserOptions::default())
            .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
        let parser = vdom.parser();

        let cleaned: String = vdom
            .nodes()
            .iter()
            .filter_map(|node| {
                if let Some(tag) = node.as_tag() {
                    let name = tag.name().as_utf8_str().to_lowercase();
                    if tags_to_skip.contains(&name) {
                        return None;
                    }
                    Some(tag.outer_html(parser))
                } else if let Some(raw) = node.as_raw() {
                    Some(raw.as_utf8_str().into_owned())
                } else {
                    None
                }
            })
            .collect();

        htmd::convert(&cleaned)
            .map_err(|e| Error::from_reason(format!("Markdown conversion error: {}", e)))
    }

    /// Return all elements with the given tag name.
    #[napi]
    pub fn get_by_tag(&self, tag_name: String) -> Result<Vec<Element>> {
        self.query_selector_all(tag_name)
    }

    /// Return a full serialisable snapshot.
    #[napi]
    pub fn snapshot(&self) -> Result<HtmlDocumentData> {
        extract_document_data(&self.html)
    }
}

// ─── Free functions ───────────────────────────────────────────────────────────

/// Parse an HTML string into an HtmlDocument.
#[napi]
pub fn parse_html(html: String) -> HtmlDocument {
    HtmlDocument::new(html)
}

/// Read a file and parse it as HTML.
#[napi]
pub fn parse_file(path: String) -> Result<HtmlDocument> {
    let html = std::fs::read_to_string(&path)
        .map_err(|e| Error::from_reason(format!("File read error for '{}': {}", path, e)))?;
    Ok(HtmlDocument::new(html))
}

/// Parse an array of HTML strings in parallel.
#[napi]
pub fn batch_parse(html_list: Vec<String>) -> Vec<BatchParseResult> {
    html_list
        .par_iter()
        .enumerate()
        .map(|(i, html)| match extract_document_data(html) {
            Ok(doc) => BatchParseResult {
                index: i as u32,
                document: Some(doc),
                error: None,
            },
            Err(e) => BatchParseResult {
                index: i as u32,
                document: None,
                error: Some(e.to_string()),
            },
        })
        .collect()
}

/// Read and parse file paths in parallel.
#[napi]
pub fn batch_parse_files(paths: Vec<String>) -> Vec<BatchParseResult> {
    paths
        .par_iter()
        .enumerate()
        .map(|(i, path)| {
            let html = match std::fs::read_to_string(path) {
                Ok(s) => s,
                Err(e) => {
                    return BatchParseResult {
                        index: i as u32,
                        document: None,
                        error: Some(format!("File read error for '{}': {}", path, e)),
                    }
                }
            };
            match extract_document_data(&html) {
                Ok(doc) => BatchParseResult {
                    index: i as u32,
                    document: Some(doc),
                    error: None,
                },
                Err(e) => BatchParseResult {
                    index: i as u32,
                    document: None,
                    error: Some(e.to_string()),
                },
            }
        })
        .collect()
}

/// Convert a single HTML string to Markdown.
#[napi]
pub fn html_to_markdown(html: String) -> Result<String> {
    htmd::convert(&html)
        .map_err(|e| Error::from_reason(format!("Markdown conversion error: {}", e)))
}

/// Convert HTML strings to Markdown in parallel.
#[napi]
pub fn batch_html_to_markdown(html_list: Vec<String>) -> Vec<BatchMarkdownResult> {
    html_list
        .par_iter()
        .enumerate()
        .map(|(i, html)| match htmd::convert(html) {
            Ok(md) => BatchMarkdownResult {
                index: i as u32,
                markdown: Some(md),
                error: None,
            },
            Err(e) => BatchMarkdownResult {
                index: i as u32,
                markdown: None,
                error: Some(e.to_string()),
            },
        })
        .collect()
}

/// Read file paths and convert each to Markdown in parallel.
#[napi]
pub fn batch_files_to_markdown(paths: Vec<String>) -> Vec<BatchMarkdownResult> {
    paths
        .par_iter()
        .enumerate()
        .map(|(i, path)| {
            let html = match std::fs::read_to_string(path) {
                Ok(s) => s,
                Err(e) => {
                    return BatchMarkdownResult {
                        index: i as u32,
                        markdown: None,
                        error: Some(format!("File read error for '{}': {}", path, e)),
                    }
                }
            };
            match htmd::convert(&html) {
                Ok(md) => BatchMarkdownResult {
                    index: i as u32,
                    markdown: Some(md),
                    error: None,
                },
                Err(e) => BatchMarkdownResult {
                    index: i as u32,
                    markdown: None,
                    error: Some(e.to_string()),
                },
            }
        })
        .collect()
}

/// Extract just the <title> from an HTML string.
#[napi]
pub fn extract_title(html: String) -> Result<Option<String>> {
    let vdom = tl::parse(&html, tl::ParserOptions::default())
        .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
    let parser = vdom.parser();
    Ok(vdom
        .query_selector("title")
        .and_then(|mut it| it.next())
        .and_then(|h| h.get(parser))
        .and_then(|n| n.as_tag())
        .map(|t| t.inner_text(parser).into_owned())
        .filter(|s| !s.trim().is_empty()))
}

/// Extract all href values from <a> tags.
#[napi]
pub fn extract_links(html: String) -> Result<Vec<String>> {
    let vdom = tl::parse(&html, tl::ParserOptions::default())
        .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
    let parser = vdom.parser();
    Ok(vdom
        .query_selector("a[href]")
        .map(|it| {
            it.filter_map(|h| {
                let tag = h.get(parser)?.as_tag()?;
                attr_s(tag, "href")
            })
            .collect()
        })
        .unwrap_or_default())
}

/// Extract the text of the first element matching a CSS selector.
#[napi]
pub fn extract_text(html: String, selector: String) -> Result<Option<String>> {
    let vdom = tl::parse(&html, tl::ParserOptions::default())
        .map_err(|e| Error::from_reason(format!("Parse error: {}", e)))?;
    let parser = vdom.parser();
    Ok(vdom
        .query_selector(&selector)
        .and_then(|mut it| it.next())
        .and_then(|h| h.get(parser))
        .and_then(|n| n.as_tag())
        .map(|t| t.inner_text(parser).into_owned()))
}
