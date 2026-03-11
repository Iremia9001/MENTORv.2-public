import { NextRequest, NextResponse } from "next/server"
import { getUserByEmail } from "@/lib/auth/firestore"
import { sanitizeEmail } from "@/lib/email-security"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { verifyTurnstileToken, isTurnstileSoftFailure } from "@/lib/auth/turnstile"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, turnstileToken, honeypot } = body

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 })
    }

    const turnstileConfigured = Boolean(process.env.TURNSTILE_SECRET_KEY)
    if (turnstileConfigured && !turnstileToken) {
      return NextResponse.json(
        { error: "Verification is required." },
        { status: 400 },
      )
    }

    const sanitizedEmail = sanitizeEmail(email)
    if (!sanitizedEmail) {
      return NextResponse.json({ error: "Invalid email" }, { status: 400 })
    }

    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || request.headers.get("x-real-ip")
      || "unknown"
    const userAgent = request.headers.get("user-agent") || ""

    const ipRateLimit = await checkRateLimit(ipAddress, {
      keyPrefix: "check-email-ip",
      windowMs: 60 * 1000,
      maxRequests: 20,
    })

    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 },
      )
    }

    const rateLimitResult = await checkRateLimit(sanitizedEmail, {
      keyPrefix: "check-email",
      windowMs: 60 * 1000,
      maxRequests: 5,
    })

    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 },
      )
    }

    const honeypotHit = typeof honeypot === "string" && honeypot.trim().length > 0
    let riskScore = 0
    if (ipAddress === "unknown") riskScore += 1
    if (!userAgent) riskScore += 1
    if (honeypotHit) riskScore += 2

    if (turnstileConfigured) {
      const verifyResult = await verifyTurnstileToken(
        String(turnstileToken),
        ipAddress !== "unknown" ? ipAddress : undefined,
      )

      if (!verifyResult.ok && !isTurnstileSoftFailure(verifyResult)) {
        return NextResponse.json(
          { error: "Verification failed. Please try again." },
          { status: 400 },
        )
      }
    }

    const baseDelay = 350
    const jitter = Math.floor(Math.random() * 350)
    const riskDelay = riskScore >= 2 ? 600 : 0
    await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter + riskDelay))

    if (honeypotHit) {
      return NextResponse.json({ exists: false })
    }

    const existingUser = await getUserByEmail(sanitizedEmail)

    return NextResponse.json({ exists: !!existingUser })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Check email error:", error)
    }
    return NextResponse.json(
      { error: "Failed to check email" },
      { status: 500 },
    )
  }
}
