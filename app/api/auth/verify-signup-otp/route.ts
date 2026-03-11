/**
 * Verify signup OTP endpoint
 */

import { NextRequest, NextResponse } from "next/server"
import {
  getSignupOTP,
  verifySignupOTP,
  getOtpLockoutStatus,
  recordFailedOtpAttempt,
  clearOtpLockout,
} from "@/lib/auth/firestore"
import { sanitizeEmail } from "@/lib/email-security"
import { checkRateLimit, resetRateLimit } from "@/lib/auth/rate-limit"
import { getClientIp } from "@/lib/auth/client-identity"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, otp } = body

    if (!email || !otp) {
      return NextResponse.json({ error: "Email and OTP are required" }, { status: 400 })
    }

    const sanitizedEmail = sanitizeEmail(email)
    const sanitizedOtp = String(otp).trim()

    const rateLimitResult = await checkRateLimit(sanitizedEmail, {
      keyPrefix: "verify-signup-otp",
      windowMs: 60 * 1000,
      maxRequests: 10,
    })

    if (!rateLimitResult.allowed) {
      return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 })
    }

    const lockoutStatus = await getOtpLockoutStatus(sanitizedEmail, "signup")
    if (lockoutStatus.locked) {
      return NextResponse.json(
        {
          error: "Too many attempts. Please try again later.",
          lockedUntil: lockoutStatus.lockedUntil,
          attemptsRemaining: lockoutStatus.attemptsRemaining,
        },
        { status: 429 }
      )
    }

    const existingOtp = await getSignupOTP(sanitizedEmail)
    if (!existingOtp) {
      return NextResponse.json({ error: "Invalid or expired verification code" }, { status: 400 })
    }

    const verification = await verifySignupOTP(sanitizedEmail, sanitizedOtp)

    if (!verification.valid) {
      const failedStatus = await recordFailedOtpAttempt(sanitizedEmail, "signup")
      return NextResponse.json(
        {
          error: "Invalid or expired verification code",
          lockedUntil: failedStatus.lockedUntil,
          attemptsRemaining: failedStatus.attemptsRemaining,
        },
        { status: failedStatus.locked ? 429 : 400 }
      )
    }

    await clearOtpLockout(sanitizedEmail, "signup")

    const ip = getClientIp(request)
    await Promise.all([
      resetRateLimit(sanitizedEmail, "signup-otp"),
      resetRateLimit(ip, "signup-otp-ip"),
    ]).catch(() => {})

    return NextResponse.json({ success: true })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Verify signup OTP error:", error)
    }
    return NextResponse.json({ error: "Failed to verify code" }, { status: 500 })
  }
}
