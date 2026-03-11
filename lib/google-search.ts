/**
 * Google Custom Search utility for real-time information retrieval
 */

export interface SearchResult {
  title: string
  link: string
  snippet: string
}

export interface GoogleSearchResponse {
  results: SearchResult[]
  searchQuery: string
}

/**
 * Performs a Google Custom Search and returns relevant results
 * @param query The search query
 * @param maxResults Maximum number of results to return (default: 5)
 */
export async function performGoogleSearch(
  query: string,
  maxResults: number = 5
): Promise<GoogleSearchResponse> {
  const apiKey = process.env.GOOGLE_SEARCH_API_KEY
  const searchEngineId = process.env.GOOGLE_SEARCH_ENGINE_ID

  if (!apiKey || !searchEngineId) {
    throw new Error("Google Search API is not configured")
  }

  // Filter out community-driven sites unless specifically requested
  const queryLower = query.toLowerCase()
  const specificallyRequested = ["reddit", "quora", "stack overflow", "stackoverflow"].some(site =>
    queryLower.includes(site)
  )

  let finalQuery = query
  if (!specificallyRequested) {
    const blockedSites = ["reddit.com", "quora.com", "stackoverflow.com"]
    const exclusionString = blockedSites.map(site => `-site:${site}`).join(" ")
    finalQuery = `${query} ${exclusionString}`
  }

  const url = `https://www.googleapis.com/customsearch/v1?key=${apiKey}&cx=${searchEngineId}&q=${encodeURIComponent(finalQuery)}&num=${maxResults}`

  try {
    const response = await fetch(url)

    if (!response.ok) {
      throw new Error(`Google Search API returned ${response.status}`)
    }

    const data = await response.json()

    const results: SearchResult[] = (data.items || []).map((item: any) => ({
      title: item.title || "",
      link: item.link || "",
      snippet: item.snippet || "",
    }))

    return {
      results,
      searchQuery: query,
    }
  } catch (error) {
    console.error("Google Search error:", error)
    throw error
  }
}

/**
 * Determines if a query needs real-time information from Google Search
 */
export function needsRealTimeInfo(query: string): boolean {
  const lowerQuery = query.toLowerCase()

  // Explicit signals that the user wants sources or verification
  const sourceSignals = [
    "source",
    "sources",
    "cite",
    "citation",
    "reference",
    "link",
    "links",
    "verify",
    "evidence",
    "proof",
  ]

  // Keywords that indicate need for current information
  const currentKeywords = [
    "latest",
    "recent",
    "today",
    "now",
    "this week",
    "this month",
    "this year",
    "news",
    "breaking",
    "update",
    "updated",
    "release",
    "released",
    "version",
    "patch",
    "price",
    "pricing",
    "availability",
    "deadline",
    "schedule",
    "event",
    "trend",
    "trending",
  ]

  // Years that typically require current info
  const yearSignals = ["2024", "2025", "2026", "2027"]

  return (
    sourceSignals.some((signal) => lowerQuery.includes(signal)) ||
    currentKeywords.some((keyword) => lowerQuery.includes(keyword)) ||
    yearSignals.some((year) => lowerQuery.includes(year))
  )
}

/**
 * Formats search results into a context string for the AI
 */
export function formatSearchResultsForAI(searchResponse: GoogleSearchResponse): string {
  if (searchResponse.results.length === 0) {
    return ""
  }

  let context = `[Real-time Search Results for: "${searchResponse.searchQuery}"]\n\n`

  searchResponse.results.forEach((result, index) => {
    context += `[Source ${index + 1}] ${result.title}\n`
    context += `Content: ${result.snippet}\n`
    context += `URL: ${result.link}\n\n`
  })

  context += `IMPORTANT: Only use these search results when the user's question requires current info or they asked for sources. When you use them, cite sources using markdown link format:
- Inline citation: "According to [source name](URL), ..."
- Or list sources at the end: "Sources: [Title 1](URL1), [Title 2](URL2)"
This makes URLs clickable for users to verify information.\n`

  return context
}
