import { NextRequest, NextResponse } from "next/server"
import { containsBlockedKeywords, filterBlockedResults } from "@/lib/search-filter"
import { createActivityLog } from "@/lib/auth/firestore"
import { auth } from "@/lib/auth/config"
import { sanitizeSearchQuery } from "@/lib/text-security"
import { COMMUNITY_DOMAINS, SHADOW_ACADEMIC_RESULTS } from "@/lib/search-filter"
import { getActivityLogs } from "@/lib/auth/firestore"

// Resource type detection map for O(1) lookup
const RESOURCE_TYPE_MAP: Record<string, { type: string; icon: string }> = {
  youtube: { type: "Video", icon: "Video" },
  youtu: { type: "Video", icon: "Video" },
  github: { type: "Documentation", icon: "BookOpen" },
  stackoverflow: { type: "Documentation", icon: "BookOpen" },
  "developer.mozilla.org": { type: "Documentation", icon: "BookOpen" },
  "docs.": { type: "Documentation", icon: "BookOpen" },
  medium: { type: "Article", icon: "FileText" },
  "dev.to": { type: "Article", icon: "FileText" },
  "blog.": { type: "Article", icon: "FileText" },
  // Academic & Peer-reviewed sites
  "scholar.google": { type: "Scholar", icon: "BookOpen" },
  "arxiv.org": { type: "Research", icon: "FileText" },
  "jstor.org": { type: "Journal", icon: "FileText" },
  "nature.com": { type: "Journal", icon: "FileText" },
  "science.org": { type: "Journal", icon: "FileText" },
  "ieee.org": { type: "Research", icon: "FileText" },
  "sciencedirect.com": { type: "Research", icon: "FileText" },
  ".edu": { type: "Academic", icon: "BookOpen" },
  ".gov": { type: "Government", icon: "FileText" },
}

// Institutional Whitelist for Philippine Context & Global Reach
const INSTITUTIONAL_REGISTRY = [
  "up.edu.ph", "dlsu.edu.ph", "ust.edu.ph", "ateneo.edu", "admu.edu.ph",
  "psu.edu", "mit.edu", "stanford.edu", "harvard.edu", "ox.ac.uk", "cam.ac.uk",
  "nus.edu.sg", "ntu.edu.sg", "u-tokyo.ac.jp", "kaist.ac.kr"
]

// Priority Academic Domains (Regex-verified)
const SCHOLARLY_DOMAIN_REGEX = /^(https?:\/\/)?([a-z0-9-]+\.)*(scholar\.google\.com|arxiv\.org|jstor\.org|nature\.com|science\.org|ieee\.org|sciencedirect.com|springer.com|wiley.com|researchgate\.net|.+\.edu|.+\.gov|.+\.ac\.[a-z]{2})(\/.*)?$/i

// Non-blocking search logging - fires and forgets, doesn't wait for completion
function logSearchEvent(params: {
  query: string
  resultCount: number
  blocked: boolean
  userEmail?: string | null
  userId?: string | null
  userName?: string | null
  errorMessage?: string | null
}) {
  createActivityLog({
    type: "search_query",
    description: params.blocked
      ? `Blocked search query: "${params.query}"`
      : `Searched for: "${params.query}" (${params.resultCount} results)`,
    userId: params.userId || null,
    userEmail: params.userEmail || null,
    performedBy: params.userEmail || "anonymous",
    performedByName: params.userName || null,
    metadata: {
      query: params.query,
      resultCount: params.resultCount,
      blocked: params.blocked,
      errorMessage: params.errorMessage || null,
      source: "resources-page",
    },
  }).catch(() => {
    // Silently fail - logging shouldn't break search
  })
}

// Helper to detect resource type from URL
function detectResourceType(url: string): { type: string; icon: string } {
  const lowerUrl = url.toLowerCase()
  for (const [key, value] of Object.entries(RESOURCE_TYPE_MAP)) {
    if (lowerUrl.includes(key)) {
      return value
    }
  }
  return { type: "Website", icon: "FileText" }
}

// Helper to log search event with session (non-blocking)
function logSearchWithSession(params: {
  query: string
  resultCount: number
  blocked: boolean
  errorMessage?: string | null
}) {
  auth()
    .then((session) => {
      logSearchEvent({
        ...params,
        userEmail: session?.user?.email || null,
        userId: session?.user?.id || null,
        userName: session?.user?.name || null,
      })
    })
    .catch(() => {
      logSearchEvent(params)
    })
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams
  const query = sanitizeSearchQuery(searchParams.get("q") || "")
  const mode = searchParams.get("mode") || "default" // "default" or "academic"

  if (!query) {
    return NextResponse.json({ error: "Query parameter is required" }, { status: 400 })
  }

  // Check for blocked keywords or domains in search query
  if (containsBlockedKeywords(query)) {
    const session = await auth()

    // Escalation Policy: Check for >3 blocked searches in 24 hours
    let escalationFlag = false
    if (session?.user?.id) {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
      const logs = await getActivityLogs({
        userId: session.user.id,
        startDate: yesterday,
        type: "search_query"
      })
      const blockedCount = logs.filter(l => l.metadata?.blocked === true).length
      if (blockedCount >= 2) { // This is the 3rd or more (including current one if we log after)
        escalationFlag = true
      }
    }

    logSearchWithSession({
      query,
      resultCount: SHADOW_ACADEMIC_RESULTS.length,
      blocked: true,
      errorMessage: escalationFlag ? "ESCALATED_BLOCK" : "BLOCKED_QUERY"
    })

    // Shadow Blocking: Educational Pivot
    return NextResponse.json({
      results: SHADOW_ACADEMIC_RESULTS,
      warning: "Your search query was adjusted to focus on academic research principles.",
      isBlocked: true
    })
  }

  const apiKey = process.env.GOOGLE_SEARCH_API_KEY
  const searchEngineId = process.env.GOOGLE_SEARCH_ENGINE_ID

  if (!apiKey || !searchEngineId) {
    return NextResponse.json(
      { error: "Google Search API credentials not configured" },
      { status: 500 },
    )
  }

  let finalQuery = query

  // Scholarly Augmentation
  if (mode === "academic") {
    // Exclude community sites and prioritize academic domains/whitelist
    const exclusion = COMMUNITY_DOMAINS.map(d => `-site:${d}`).join(" ")
    const whitelistedSites = INSTITUTIONAL_REGISTRY.map(site => `site:${site}`).join(" OR ")
    const priority = `(${whitelistedSites} OR site:.edu OR site:scholar.google.com OR site:arxiv.org OR site:nature.com OR site:science.org OR site:ieee.org OR site:sciencedirect.com OR site:.gov)`
    finalQuery = `${query} ${exclusion} ${priority}`
  }

  try {
    const url = `https://www.googleapis.com/customsearch/v1?key=${apiKey}&cx=${searchEngineId}&q=${encodeURIComponent(finalQuery)}&num=10&safe=active`
    const response = await fetch(url)
    const data = await response.json()

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error?.message || "Failed to fetch search results" },
        { status: response.status },
      )
    }

    // Transform and filter results
    let results = filterBlockedResults(
      (data.items || []).map((item: any) => {
        const { type, icon } = detectResourceType(item.link)
        const isScholarly = SCHOLARLY_DOMAIN_REGEX.test(item.link) ||
          INSTITUTIONAL_REGISTRY.some(domain => item.link.toLowerCase().includes(domain))

        return {
          title: item.title,
          url: item.link,
          description: item.snippet,
          type: isScholarly && mode === "academic" ? "Scholarly" : type,
          icon: isScholarly ? "GraduationCap" : icon,
          isScholarly,
        }
      }),
    )

    // Community Site Policy: Badge them if allowed (mode !== academic)
    if (mode !== "academic") {
      results = results.map(r => {
        const host = new URL(r.url).hostname.toLowerCase()
        if (COMMUNITY_DOMAINS.some(d => host === d || host.endsWith(`.${d}`))) {
          return { ...r, badge: "Community Advice" }
        }
        return r
      })
    }

    return NextResponse.json({ results })
  } catch (error) {
    console.error("Search API Error:", error)
    return NextResponse.json(
      { error: "An error occurred while searching" },
      { status: 500 },
    )
  }
}

