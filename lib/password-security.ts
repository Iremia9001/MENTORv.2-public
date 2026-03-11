/**
 * Password security utilities for sanitizing and validating password inputs
 * Implements industry-standard practices for password field security
 */

/**
 * Sanitizes password input by:
 * - Removing emojis and non-ASCII characters (except standard ASCII printable)
 * - Preventing SQL injection patterns while allowing legitimate password characters
 * - Allowing only safe ASCII characters (letters, numbers, and common symbols)
 */
// Optimized: Cache compiled regex patterns for better performance
const SQL_PATTERNS = [
  /\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE|UNION|SCRIPT)\b/gi,
  /--.*$/gm,
  /\/\*[\s\S]*?\*\//g,
  /\bOR\s+\d+\s*=\s*\d+/gi,
  /\bAND\s+\d+\s*=\s*\d+/gi,
  /;\s*(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE)/gi,
]

const NON_ASCII_REGEX = /[^\x20-\x7E]/g

export function sanitizePassword(input: string): string {
  // Fast path: Remove non-ASCII characters first (most common case)
  let sanitized = input.replace(NON_ASCII_REGEX, "")

  // Only check SQL patterns if string is long enough to potentially contain them
  // This avoids expensive regex checks on short passwords
  if (sanitized.length > 3) {
    // Remove SQL injection patterns (case-insensitive) while preserving legitimate password characters
    // Use pre-compiled patterns for better performance
    for (let i = 0; i < SQL_PATTERNS.length; i++) {
      sanitized = sanitized.replace(SQL_PATTERNS[i], "")
    }
  }

  return sanitized
}

/**
 * Validates if password contains only allowed characters
 * Returns true if password is safe, false otherwise
 */
export function isValidPasswordFormat(password: string): boolean {
  // Check if password contains only ASCII printable characters
  const asciiRegex = /^[\x20-\x7E]*$/
  if (!asciiRegex.test(password)) {
    return false
  }

  // Check for SQL injection patterns
  const dangerousPatterns = [
    /\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE|UNION)\b/gi,
    /--|#|\/\*|\*\/|;|\||&|`/g,
  ]

  return !dangerousPatterns.some((pattern) => pattern.test(password))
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

