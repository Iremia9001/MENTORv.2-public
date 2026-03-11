import { NextResponse } from "next/server"

const CACHE_TTL_MS = 5 * 60 * 1000

type LinkPreview = {
  url: string
  title?: string
  description?: string
  favicon?: string
}

type CachedEntry = {
  data: LinkPreview
  expiresAt: number
}

const previewCache = new Map<string, CachedEntry>()

const stripTags = (value: string) => value.replace(/<[^>]*>/g, "").trim()

const decodeHtmlEntities = (value: string) => {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, code) =>
      String.fromCharCode(parseInt(code, 16)),
    )
}

const extractMetaContent = (html: string, key: string, attr: "name" | "property") => {
  const pattern = new RegExp(
    `<meta[^>]+${attr}=["']${key}["'][^>]*content=["']([^"']*)["'][^>]*>`,
    "i",
  )
  const match = html.match(pattern)
  return match ? decodeHtmlEntities(stripTags(match[1])) : ""
}

const extractTitle = (html: string) => {
  const ogTitle = extractMetaContent(html, "og:title", "property")
  if (ogTitle) return ogTitle
  const match = html.match(/<title[^>]*>([^<]*)<\/title>/i)
  return match ? decodeHtmlEntities(stripTags(match[1])) : ""
}

const extractDescription = (html: string) => {
  const ogDescription = extractMetaContent(html, "og:description", "property")
  if (ogDescription) return ogDescription
  return extractMetaContent(html, "description", "name")
}

const extractFavicon = (html: string, baseUrl: URL) => {
  const linkMatch = html.match(
    /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*>/i,
  )

  if (!linkMatch) {
    return new URL("/favicon.ico", baseUrl).toString()
  }

  const hrefMatch = linkMatch[0].match(/href=["']([^"']+)["']/i)
  if (!hrefMatch) {
    return new URL("/favicon.ico", baseUrl).toString()
  }

  try {
    return new URL(hrefMatch[1], baseUrl).toString()
  } catch {
    return new URL("/favicon.ico", baseUrl).toString()
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const rawUrl = searchParams.get("url")?.trim()

  if (!rawUrl) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 })
  }

  let targetUrl: URL
  try {
    targetUrl = new URL(rawUrl)
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 })
  }

  if (!/^https?:$/.test(targetUrl.protocol)) {
    return NextResponse.json({ error: "Unsupported protocol" }, { status: 400 })
  }

  const cacheKey = targetUrl.toString()
  const cached = previewCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.data)
  }

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 5000)

    const response = await fetch(cacheKey, {
      signal: controller.signal,
      headers: {
        "User-Agent": "MENTOR-LinkPreview/1.0",
        "Accept": "text/html,application/xhtml+xml",
      },
    })

    clearTimeout(timeout)

    if (!response.ok) {
      return NextResponse.json({ error: "Failed to fetch" }, { status: 502 })
    }

    const contentType = response.headers.get("content-type") || ""
    if (!contentType.includes("text/html")) {
      return NextResponse.json({ error: "Unsupported content type" }, { status: 415 })
    }

    const html = (await response.text()).slice(0, 500_000)

    const preview: LinkPreview = {
      url: cacheKey,
      title: extractTitle(html),
      description: extractDescription(html),
      favicon: extractFavicon(html, targetUrl),
    }

    previewCache.set(cacheKey, {
      data: preview,
      expiresAt: Date.now() + CACHE_TTL_MS,
    })

    return NextResponse.json(preview)
  } catch (error) {
    return NextResponse.json({ error: "Preview unavailable" }, { status: 502 })
  }
}
