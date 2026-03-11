import { NextRequest, NextResponse } from "next/server"
import {
  getLoginOTP,
  verifyLoginOTP,
  createLoginTrustedDevice,
  getOtpLockoutStatus,
  recordFailedOtpAttempt,
  clearOtpLockout,
} from "@/lib/auth/firestore"
import { sanitizeEmail } from "@/lib/email-security"
import { checkRateLimit, resetRateLimit } from "@/lib/auth/rate-limit"
import { getClientIp } from "@/lib/auth/client-identity"
import { randomBytes } from "crypto"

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
      keyPrefix: "verify-login-otp",
      windowMs: 60 * 1000,
      maxRequests: 10,
    })

    if (!rateLimitResult.allowed) {
      return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 })
    }

    const lockoutStatus = await getOtpLockoutStatus(sanitizedEmail, "login")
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

    const existingOtp = await getLoginOTP(sanitizedEmail)
    if (!existingOtp) {
      return NextResponse.json({ error: "Invalid or expired verification code" }, { status: 400 })
    }

    const verification = await verifyLoginOTP(sanitizedEmail, sanitizedOtp)

    if (!verification.valid) {
      const failedStatus = await recordFailedOtpAttempt(sanitizedEmail, "login")
      return NextResponse.json(
        {
          error: "Invalid or expired verification code",
          lockedUntil: failedStatus.lockedUntil,
          attemptsRemaining: failedStatus.attemptsRemaining,
        },
        { status: failedStatus.locked ? 429 : 400 }
      )
    }

    await clearOtpLockout(sanitizedEmail, "login")

    const ip = getClientIp(request)
    await Promise.all([
      resetRateLimit(sanitizedEmail, "login-otp"),
      resetRateLimit(ip, "login-otp-ip"),
    ]).catch(() => {})

    const token = randomBytes(32).toString("hex")
    const userAgent = request.headers.get("user-agent") || ""
    const expiresAt = await createLoginTrustedDevice(sanitizedEmail, token, userAgent)

    const response = NextResponse.json({ success: true })
    response.cookies.set({
      name: "mentor_login_trust",
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    })
    return response
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Verify login OTP error:", error)
    }
    return NextResponse.json({ error: "Failed to verify code" }, { status: 500 })
  }
}
