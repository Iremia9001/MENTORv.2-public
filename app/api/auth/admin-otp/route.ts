import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getUserByEmail } from "@/lib/auth/firestore"
import { createAdminOTP } from "@/lib/auth/firestore"
import { sendAdminOTPEmail } from "@/lib/auth/email"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { verifyTurnstileToken, isTurnstileSoftFailure } from "@/lib/auth/turnstile"
import { isSuperadminEmail } from "@/lib/auth/superadmin"

/**
 * POST /api/auth/admin-otp
 * Generate and send OTP to admin email
 */
export async function POST(request: NextRequest) {
  try {
    let body: { turnstileToken?: string | null; isResend?: boolean } = {}
    try {
      body = await request.json()
    } catch {
      body = {}
    }

    const isResend = Boolean(body.isResend)
    const rawTurnstileToken = typeof body.turnstileToken === "string" ? body.turnstileToken : ""
    const turnstileToken = rawTurnstileToken && rawTurnstileToken !== "null" && rawTurnstileToken !== "undefined"
      ? rawTurnstileToken
      : ""

    const session = await auth()

    if (!session?.user?.email) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      )
    }

    const userEmail = session.user.email

    // Check if user is admin (or superadmin)
    const user = await getUserByEmail(userEmail)
    const isAdmin = (user && user.role === "admin") || isSuperadminEmail(userEmail)
    if (!isAdmin) {
      return NextResponse.json(
        { error: "Only administrators can request OTP" },
        { status: 403 }
      )
    }

    const rateLimitResult = await checkRateLimit(userEmail, {
      keyPrefix: "admin-otp",
      windowMs: 10 * 60 * 1000,
      maxRequests: 3,
    })

    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        {
          error: "Too many requests. Please try again in 10 minutes.",
          resetTime: rateLimitResult.resetTime.toISOString(),
        },
        { status: 429 }
      )
    }

    const turnstileConfigured = Boolean(process.env.TURNSTILE_SECRET_KEY)
    if (isResend && turnstileConfigured) {
      if (!turnstileToken) {
        return NextResponse.json({ error: "Verification is required." }, { status: 400 })
      }

      const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
        || request.headers.get("x-real-ip")
        || "unknown"

      const verifyResult = await verifyTurnstileToken(
        turnstileToken,
        ipAddress !== "unknown" ? ipAddress : undefined,
      )

      if (!verifyResult.ok && !isTurnstileSoftFailure(verifyResult)) {
        return NextResponse.json({ error: "Verification failed. Please try again." }, { status: 400 })
      }
    }

    // Generate and store OTP
    const otp = await createAdminOTP(userEmail)

    // Send OTP email
    try {
      await sendAdminOTPEmail(userEmail, otp)
    } catch (emailError) {
      console.error("Failed to send OTP email:", emailError)
      return NextResponse.json(
        { error: "Failed to send OTP email. Please try again." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: "OTP has been sent to your email",
    })
  } catch (error) {
    console.error("Error generating admin OTP:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
