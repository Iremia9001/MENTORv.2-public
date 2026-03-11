import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Formats a date string in a hydration-safe way.
 * Uses a consistent locale format to prevent server/client mismatches.
 * Format: HH:MM AM/PM MM/DD/YYYY
 * @param dateString - ISO date string or Date object
 * @param options - Intl.DateTimeFormatOptions
 * @returns Formatted date string
 */
export function formatDate(
  dateString: string | Date,
  options?: Intl.DateTimeFormatOptions
): string {
  const date = typeof dateString === 'string' ? new Date(dateString) : dateString

  // Format: HH:MM AM/PM MM/DD/YYYY
  const time = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })
  const dateStr = date.toLocaleDateString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric'
  })

  return `${time} ${dateStr}`
}

/**
 * Get approximate location from IP address
 * Uses ipapi.co for geolocation (free tier)
 * Returns city, region, country if available
 */
export async function getApproximateLocation(ip: string): Promise<string> {
  try {
    // Skip for localhost/private IPs
    if (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.')) {
      return 'Local Network'
    }

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 5000) // 5 second timeout

    const response = await fetch(`http://ipapi.co/${ip}/json/`, {
      signal: controller.signal,
    })

    clearTimeout(timeoutId)

    if (!response.ok) {
      return 'Unknown Location'
    }

    const data = await response.json()

    if (data.error) {
      return 'Unknown Location'
    }

    const location = [data.city, data.region, data.country_name]
      .filter(Boolean)
      .join(', ')

    return location || 'Unknown Location'
  } catch (error) {
    // Silently fail and return unknown location
    return 'Unknown Location'
  }
}

/**
 * Parse user agent string to get device/browser info
 */
export function parseUserAgent(userAgent: string): { browser: string; os: string; device: string } {
  const ua = userAgent.toLowerCase()

  // Browser detection
  let browser = 'Unknown'
  if (ua.includes('chrome') && !ua.includes('edg')) browser = 'Chrome'
  else if (ua.includes('firefox')) browser = 'Firefox'
  else if (ua.includes('safari') && !ua.includes('chrome')) browser = 'Safari'
  else if (ua.includes('edg')) browser = 'Edge'
  else if (ua.includes('opera')) browser = 'Opera'

  // OS detection
  let os = 'Unknown'
  if (ua.includes('windows')) os = 'Windows'
  else if (ua.includes('macintosh') || ua.includes('mac os x')) os = 'macOS'
  else if (ua.includes('linux')) os = 'Linux'
  else if (ua.includes('android')) os = 'Android'
  else if (ua.includes('iphone') || ua.includes('ipad')) os = 'iOS'

  // Device type
  let device = 'Desktop'
  if (ua.includes('mobile')) device = 'Mobile'
  else if (ua.includes('tablet')) device = 'Tablet'

  return { browser, os, device }
}

export function decodeHtmlEntities(value: string): string {
  if (!value) return ""

  if (typeof document === "undefined") {
    return value
  }

  const textarea = document.createElement("textarea")
  textarea.innerHTML = value
  return textarea.value
}
/**
 * Extracts plain text from Tiptap JSON content
 * Handles both JSON and plain text formats
 * @param content - Note content (JSON string or plain text)
 * @returns Plain text content without formatting
 */
export function extractPlainTextFromContent(content?: string): string {
  if (!content || content.trim() === "") {
    return "(No content)"
  }

  // Try to parse as JSON (Tiptap format)
  try {
    const parsed = JSON.parse(content)

    // Check if it's valid Tiptap JSON
    if (parsed && typeof parsed === "object" && parsed.type) {
      return extractTextFromTiptapJSON(parsed)
    }
  } catch {
    // Not JSON, treat as plain text
  }

  // Return as plain text
  return content.trim()
}

/**
 * Helper function to recursively extract text from Tiptap JSON structure
 */
function extractTextFromTiptapJSON(json: any): string {
  if (!json) return ""

  const extractText = (node: any): string => {
    // If it's a text node, return the text
    if (node.type === "text") {
      return node.text || ""
    }

    // If node has content array, recursively extract from children
    if (node.content && Array.isArray(node.content)) {
      const text = node.content.map(extractText).join("")
      // Add line breaks for block elements
      if (node.type === "paragraph" || node.type === "heading" || node.type === "listItem") {
        return text + "\n"
      }
      return text
    }

    return ""
  }

  // Handle different root structures
  if (json.content && Array.isArray(json.content)) {
    return json.content.map(extractText).join("").trim()
  }

  return ""
}

/**
 * Calculates string similarity using Sorensen-Dice Coefficient
 * Returns a score between 0 and 1
 */
export function calculateSimilarity(str1: string, str2: string): number {
  const s1 = (str1 || "").toLowerCase().replace(/\s/g, "")
  const s2 = (str2 || "").toLowerCase().replace(/\s/g, "")

  if (s1 === s2) return 1
  if (s1.length < 2 || s2.length < 2) {
    return s1 === s2 ? 1 : 0
  }

  const bigrams1 = new Set<string>()
  for (let i = 0; i < s1.length - 1; i++) {
    bigrams1.add(s1.substring(i, i + 2))
  }

  const bigrams2 = new Set<string>()
  for (let i = 0; i < s2.length - 1; i++) {
    bigrams2.add(s2.substring(i, i + 2))
  }

  let intersection = 0
  for (const bigram of bigrams1) {
    if (bigrams2.has(bigram)) {
      intersection++
    }
  }

  return (2 * intersection) / (bigrams1.size + bigrams2.size)
}

/**
 * Validates identification answers with fuzzy matching (80% threshold)
 * and substring support for longer answers.
 */
export function isIdentificationCorrect(
  userAnswer: string,
  correctAnswer: string,
  similarityThreshold: number = 0.8,
  lenienceThreshold: number = 0.35
): boolean {
  if (!userAnswer || !correctAnswer) return false

  const u = userAnswer.trim().toLowerCase()
  const c = correctAnswer.trim().toLowerCase()

  // 1. Precise match
  if (u === c) return true

  // 2. Fuzzy match (Sorensen-Dice)
  const similarity = calculateSimilarity(u, c)
  if (similarity >= similarityThreshold) return true

  // 3. Substring check (for partial answers)
  // Only apply for answers longer than 3 characters to avoid false hits
  if (c.length >= 4 && u.length >= 4) {
    if (c.includes(u) || u.includes(c)) {
      // Ensure the shorter string makes up at least the lenienceThreshold percentage of the longer string
      const shorter = Math.min(u.length, c.length)
      const longer = Math.max(u.length, c.length)
      if (shorter / longer >= lenienceThreshold) return true
    }
  }

  return false
}