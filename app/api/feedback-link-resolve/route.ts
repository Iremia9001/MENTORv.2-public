import { NextRequest, NextResponse } from "next/server"
import { getEmailForFeedbackToken } from "@/lib/auth/firestore"

/**
 * API contract (for feedback project / docs):
 *
 * MENTOR must expose:
 *   GET /api/feedback-link-resolve?token=...
 *
 * Success (200): JSON body
 *   { "email": "user@example.com" }
 *
 * Error: 400 (missing token), 404 (invalid or expired token), or 500.
 * CORS is enabled for the feedback form origin so client-side fetch works.
 */

/** Allowed origin for CORS (feedback form app). */
const FEEDBACK_ORIGIN = process.env.FEEDBACK_APP_ORIGIN ?? "https://feedback-mentor-rsin.vercel.app"

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": FEEDBACK_ORIGIN,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  }
}

/**
 * OPTIONS: handle CORS preflight so the feedback form can call this API from the browser.
 */
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(),
  })
}

/**
 * GET /api/feedback-link-resolve?token=xxx
 * Resolves a feedback link token to the associated email.
 * Returns JSON like { "email": "user@example.com" } for valid tokens.
 * 400 if token missing, 404 if invalid/expired (~3 min), 500 on error.
 */
export async function GET(request: NextRequest) {
  const withCors = (res: NextResponse) => {
    Object.entries(corsHeaders()).forEach(([k, v]) => res.headers.set(k, v))
    return res
  }

  try {
    const token = request.nextUrl.searchParams.get("token")
    if (!token) {
      return withCors(NextResponse.json({ error: "Token required" }, { status: 400 }))
    }

    const email = await getEmailForFeedbackToken(token)
    if (!email) {
      return withCors(
        NextResponse.json({ error: "Invalid or expired token" }, { status: 404 })
      )
    }

    return withCors(NextResponse.json({ email }))
  } catch (error) {
    console.error("Feedback link resolve error:", error)
    return withCors(
      NextResponse.json(
        { error: "Failed to resolve token" },
        { status: 500 }
      )
    )
  }
}
