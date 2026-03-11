// Blocked keywords for explicit/adult content filtering (pre-normalized)
const BLOCKED_KEYWORDS = [
  "porn", "xxx", "nsfw", "adult", "sex", "sexual", "nude", "naked",
  "erotic", "erotica", "hentai", "18+", "adult content", "explicit",
  "violence", "gore", "illegal", "drugs", "weapons",
  "hate", "racist", "discrimination",
].map(k => k.toLowerCase())

// Blocked domains for explicit/adult websites (pre-normalized)
const BLOCKED_DOMAINS = [
  "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "redtube.com",
  "youporn.com", "spankbang.com", "hclips.com", "beeg.com", "rule34.xxx",
  "rule34.paheal.net", "nhentai.net", "hanime.tv", "hentaihaven.xxx",
  "onlyfans.com", "fansly.com", "manyvids.com", "chaturbate.com",
  "myfreecams.com", "camsoda.com", "livejasmin.com", "brazzers.com",
  "bangbros.com", "adultfriendfinder.com", "ashleymadison.com",
].map(d => d.toLowerCase())

// Community domains that are allowed but badged in Default mode, excluded in Academic mode
export const COMMUNITY_DOMAINS = [
  "reddit.com", "quora.com", "stackoverflow.com", "stackexchange.com"
].map(d => d.toLowerCase())

// Shadow results for blocked queries to keep users in the learning flow
export const SHADOW_ACADEMIC_RESULTS = [
  {
    title: "Introduction to Academic Research - Harvard Library",
    url: "https://library.harvard.edu/how-to/introduction-to-research",
    description: "Learn the fundamentals of academic research, sourcing peer-reviewed data, and critical thinking.",
    type: "Guide",
    icon: "BookOpen"
  },
  {
    title: "Critical Media Literacy - Stanford Encyclopedia",
    url: "https://plato.stanford.edu/entries/ethics-it-privacy/",
    description: "Deep dive into informational ethics and digital literacy.",
    type: "Document",
    icon: "FileText"
  }
]

/**
 * Checks if a search query contains blocked keywords or domains
 * @param query - The search query to check
 * @returns true if query contains blocked keywords, false otherwise
 */
export function containsBlockedKeywords(query: string): boolean {
  const normalizedQuery = query.toLowerCase().trim()

  // Check keywords
  if (BLOCKED_KEYWORDS.some(keyword => normalizedQuery.includes(keyword))) {
    return true
  }

  // Check domains
  return BLOCKED_DOMAINS.some(domain => normalizedQuery.includes(domain))
}

/**
 * Filters search results to remove any that contain blocked keywords or domains
 * @param results - Array of search results
 * @returns Filtered array without blocked content
 */
export function filterBlockedResults(results: any[]): any[] {
  if (!results.length) return results

  return results.filter((result) => {
    const title = (result.title || "").toLowerCase()
    const description = (result.description || "").toLowerCase()
    const url = (result.url || "").toLowerCase()
    const combined = `${title} ${description} ${url}`

    // Check for blocked keywords in combined text
    if (BLOCKED_KEYWORDS.some(keyword => combined.includes(keyword))) {
      return false
    }

    // Check for blocked domains
    try {
      const hostname = new URL(result.url || "").hostname.toLowerCase()
      if (BLOCKED_DOMAINS.some(domain => hostname === domain || hostname.endsWith(`.${domain}`))) {
        return false
      }
    } catch {
      // Invalid URL - keep result
    }

    return true
  })
}

