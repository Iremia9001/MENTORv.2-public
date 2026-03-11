/**
 * Email/Username security utilities for sanitizing and validating email/username inputs
 * Implements industry-standard practices for email/username field security
 */

/**
 * Sanitizes email/username input by:
 * - Removing emojis and non-ASCII characters (except standard ASCII printable)
 * - Removing spaces
 * - Preventing SQL injection patterns
 * - Allowing only safe ASCII characters for email/username
 */
export function sanitizeEmail(input: string): string {
  // Remove spaces first
  let sanitized = input.replace(/\s/g, "")

  // Remove emojis and non-ASCII characters
  // Allow ASCII printable characters (33-126) excluding space (32)
  // This includes:
  // - Letters (A-Z, a-z)
  // - Numbers (0-9)
  // - Common symbols (!"#$%&'()*+,-./:;<=>?@[\]^_`{|}~)
  // This excludes control characters, spaces, extended ASCII, and Unicode emojis
  sanitized = sanitized.replace(/[^\x21-\x7E]/g, "")

  // Remove SQL injection patterns (case-insensitive) while preserving legitimate email characters
  // Target complete SQL keywords and injection patterns, not individual characters
  const sqlPatterns = [
    /\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE|UNION|SCRIPT)\b/gi, // SQL keywords
    /--.*$/gm, // SQL single-line comments
    /\/\*[\s\S]*?\*\//g, // SQL multi-line comments (using [\s\S] instead of . with s flag)
    /\bOR\s+\d+\s*=\s*\d+/gi, // OR 1=1 pattern
    /\bAND\s+\d+\s*=\s*\d+/gi, // AND 1=1 pattern
    /;\s*(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE)/gi, // SQL statements after semicolon
  ]

  sqlPatterns.forEach((pattern) => {
    sanitized = sanitized.replace(pattern, "")
  })

  return sanitized
}

/**
 * Validates if email/username contains only allowed characters
 * Returns true if email/username is safe, false otherwise
 */
export function isValidEmailFormat(email: string): boolean {
  // Check if email contains spaces
  if (/\s/.test(email)) {
    return false
  }

  // Check if email contains only ASCII printable characters (excluding space)
  const asciiRegex = /^[\x21-\x7E]*$/
  if (!asciiRegex.test(email)) {
    return false
  }

  // Check for SQL injection patterns
  const dangerousPatterns = [
    /\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE|UNION)\b/gi,
    /--|#|\/\*|\*\/|;|\||&|`/g,
  ]

  return !dangerousPatterns.some((pattern) => pattern.test(email))
}

/**
 * Checks if a string contains emojis
 */
export function containsEmoji(text: string): boolean {
  // Emoji regex pattern - matches most Unicode emoji ranges
  const emojiRegex =
    /[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{1F600}-\u{1F64F}]|[\u{1F680}-\u{1F6FF}]|[\u{1F1E0}-\u{1F1FF}]|[\u{1F900}-\u{1F9FF}]|[\u{1FA00}-\u{1FA6F}]|[\u{1FA70}-\u{1FAFF}]/gu
  return emojiRegex.test(text)
}

