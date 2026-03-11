/**
 * Password reset request endpoint
 * Security: Always returns generic success message to prevent email enumeration
 * Only generates and sends OTP if email exists in database
 */

import { NextRequest, NextResponse } from "next/server"
import {
  getUserByEmail,
  createForgotPasswordOTP,
  isSuspiciousForgotPasswordRequest,
} from "@/lib/auth/firestore"
import { sendForgotPasswordOTPEmail } from "@/lib/auth/email"
import { sanitizeEmail } from "@/lib/email-security"
import { getApproximateLocation, parseUserAgent } from "@/lib/utils"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { verifyTurnstileToken, isTurnstileSoftFailure } from "@/lib/auth/turnstile"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, turnstileToken } = body

    if (!email) {
      return NextResponse.json(
        { error: "Email is required" },
        { status: 400 }
      )
    }

    const turnstileConfigured = Boolean(process.env.TURNSTILE_SECRET_KEY)
    if (turnstileConfigured && !turnstileToken) {
      return NextResponse.json({ error: "Verification is required." }, { status: 400 })
    }

    const sanitizedEmail = sanitizeEmail(email)

    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 
                     request.headers.get('x-real-ip') || 
                     'unknown'
    const userAgent = request.headers.get('user-agent') || 'unknown'

    const ipRateLimit = await checkRateLimit(ipAddress, {
      keyPrefix: "forgot-password-ip",
      windowMs: 60 * 1000,
      maxRequests: 15,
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
      keyPrefix: "forgot-password",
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

    const user = await getUserByEmail(sanitizedEmail)

    if (user) {
      const otp = await createForgotPasswordOTP(sanitizedEmail)

      const isSuspicious = await isSuspiciousForgotPasswordRequest(sanitizedEmail, ipAddress, userAgent)

      const location = await getApproximateLocation(ipAddress)
      const deviceInfo = parseUserAgent(userAgent)
      const timestamp = new Date()

      await sendForgotPasswordOTPEmail(sanitizedEmail, otp, {
        isSuspicious,
        location,
        deviceInfo,
        timestamp,
      })
    }

    return NextResponse.json({
      message: "If an account exists with this email, a verification code has been sent.",
    })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Forgot password error:", error)
    }
    return NextResponse.json(
      { error: "Failed to process password reset request" },
      { status: 500 }
    )
  }
}
