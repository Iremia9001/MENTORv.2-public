/**
 * Text input sanitization utilities
 * Keeps user-friendly Unicode while removing control characters and unsafe markup.
 */

/**
 * Sanitize a display name or free-text label.
 * - Normalizes Unicode (NFKC)
 * - Strips control characters
 * - Removes angle brackets to avoid HTML injection
 * - Collapses excessive whitespace
 */
export function sanitizeName(input: string): string {
  let sanitized = input.normalize("NFKC")

  // Remove control characters
  sanitized = sanitized.replace(/[\u0000-\u001F\u007F]/g, "")

  // Remove angle brackets to prevent HTML-like injection
  sanitized = sanitized.replace(/[<>]/g, "")

  // Collapse multiple whitespace into single space (don't trim — let submission handlers trim)
  sanitized = sanitized.replace(/\s+/g, " ")

  return sanitized
}

/** Max length for search query input (security and perf). */
export const SEARCH_QUERY_MAX_LENGTH = 200

/**
 * Sanitize search query input for client-side filtering.
 * - Normalizes Unicode (NFKC)
 * - Strips control characters
 * - Removes angle brackets (XSS)
 * - Collapses whitespace and trims
 * - Caller should slice to SEARCH_QUERY_MAX_LENGTH when storing.
 */
export function sanitizeSearchQuery(input: string): string {
  let sanitized = input.normalize("NFKC")

  sanitized = sanitized.replace(/[\u0000-\u001F\u007F]/g, "")
  sanitized = sanitized.replace(/[<>]/g, "")
  sanitized = sanitized.replace(/\s+/g, " ").trim()

  return sanitized
}

/**
 * Normalize a string for safe substring matching (no regex from user input).
 * Use for matching item.title against a sanitized search query.
 */
export function normalizeForSearchMatch(value: string): string {
  return value.normalize("NFKC").toLowerCase()
}

/**
 * Sanitize free-text user input while preserving layout.
 * - Normalizes Unicode (NFKC)
 * - Strips control characters
 */
export function sanitizeUserText(input: string): string {
  let sanitized = input.normalize("NFKC")

  sanitized = sanitized.replace(/[\u0000-\u001F\u007F]/g, "")

  return sanitized
}

type SafeUrlOptions = {
  allowRelative?: boolean
  allowMailto?: boolean
}

export function isSafeUrl(href: string, options: SafeUrlOptions = {}): boolean {
  const trimmed = href.trim()
  if (!trimmed) return false

  const lower = trimmed.toLowerCase()
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("vbscript:")) {
    return false
  }

  if (options.allowRelative && (trimmed.startsWith("/") || trimmed.startsWith("#"))) {
    return true
  }

  try {
    const url = new URL(trimmed)
    if (url.protocol === "http:" || url.protocol === "https:") return true
    if (options.allowMailto && url.protocol === "mailto:") return true
    return false
  } catch {
    return false
  }
}

const ALLOWED_HTML_TAGS = new Set([
  "a",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "p",
  "br",
  "div",
  "span",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
])

export function sanitizeHtml(input: string): string {
  if (!input) return ""

  if (typeof window === "undefined" || typeof document === "undefined") {
    return input
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, "")
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(input, "text/html")
  const elements = Array.from(doc.body.querySelectorAll("*"))

  elements.forEach((el) => {
    const tagName = el.tagName.toLowerCase()
    if (!ALLOWED_HTML_TAGS.has(tagName)) {
      const textNode = doc.createTextNode(el.textContent || "")
      el.replaceWith(textNode)
      return
    }

    const attrs = Array.from(el.attributes)
    attrs.forEach((attr) => {
      if (tagName === "a" && (attr.name === "href" || attr.name === "target" || attr.name === "rel")) {
        return
      }
      el.removeAttribute(attr.name)
    })

    if (tagName === "a") {
      const href = el.getAttribute("href") || ""
      if (!isSafeUrl(href, { allowRelative: false, allowMailto: true })) {
        el.removeAttribute("href")
        el.removeAttribute("target")
        el.removeAttribute("rel")
        return
      }

      if (!el.getAttribute("rel")) {
        el.setAttribute("rel", "noopener noreferrer")
      }

      if (!el.getAttribute("target")) {
        el.setAttribute("target", "_blank")
      }
    }
  })

  return doc.body.innerHTML
}
