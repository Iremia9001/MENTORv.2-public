/**
 * Signup OTP request endpoint
 */

import { NextRequest, NextResponse } from "next/server"
import { getUserByEmail, createSignupOTP } from "@/lib/auth/firestore"
import { sanitizeEmail } from "@/lib/email-security"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { verifyTurnstileToken, isTurnstileSoftFailure } from "@/lib/auth/turnstile"
import { sendSignupOTPEmail } from "@/lib/auth/email"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, turnstileToken } = body

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 })
    }

    const turnstileConfigured = Boolean(process.env.TURNSTILE_SECRET_KEY)
    if (turnstileConfigured && !turnstileToken) {
      return NextResponse.json({ error: "Verification is required." }, { status: 400 })
    }

    const sanitizedEmail = sanitizeEmail(email)
    if (!sanitizedEmail) {
      return NextResponse.json({ error: "Invalid email" }, { status: 400 })
    }

    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || request.headers.get("x-real-ip")
      || "unknown"

    const ipRateLimit = await checkRateLimit(ipAddress, {
      keyPrefix: "signup-otp-ip",
      windowMs: 60 * 1000,
      maxRequests: 10,
    })

    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        {
          error: "Too many requests. Please try again later.",
          resetTime: ipRateLimit.resetTime.toISOString(),
        },
        { status: 429 }
      )
    }

    const rateLimitResult = await checkRateLimit(sanitizedEmail, {
      keyPrefix: "signup-otp",
      windowMs: 60 * 1000,
      maxRequests: 3,
    })

    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        {
          error: "Too many requests. Please try again later.",
          resetTime: rateLimitResult.resetTime.toISOString(),
        },
        { status: 429 }
      )
    }

    if (turnstileConfigured) {
      const verifyResult = await verifyTurnstileToken(
        String(turnstileToken),
        ipAddress !== "unknown" ? ipAddress : undefined,
      )

      if (!verifyResult.ok && !isTurnstileSoftFailure(verifyResult)) {
        return NextResponse.json({ error: "Verification failed. Please try again." }, { status: 400 })
      }
    }

    const existingUser = await getUserByEmail(sanitizedEmail)
    if (existingUser) {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 })
    }

    const otp = await createSignupOTP(sanitizedEmail)
    await sendSignupOTPEmail(sanitizedEmail, otp)

    return NextResponse.json({ message: "Verification code sent." })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Signup OTP error:", error)
    }
    return NextResponse.json({ error: "Failed to send verification code" }, { status: 500 })
  }
}
