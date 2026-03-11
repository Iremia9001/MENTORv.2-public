/**
 * Verify forgot password OTP endpoint
 * Security: Generic error messages to prevent information leakage
 * Returns password state check after successful OTP verification
 */

import { NextRequest, NextResponse } from "next/server"
import {
  getUserByEmail,
  verifyForgotPasswordOTP,
  getForgotPasswordOTP,
  getAccountsByUserId,
  getOtpLockoutStatus,
  recordFailedOtpAttempt,
  clearOtpLockout,
} from "@/lib/auth/firestore"
import { sanitizeEmail } from "@/lib/email-security"
import { sendSecurityAlertEmail } from "@/lib/auth/email"
import { getApproximateLocation, parseUserAgent } from "@/lib/utils"
import { checkRateLimit, resetRateLimit } from "@/lib/auth/rate-limit"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, otp } = body

    if (!email || !otp) {
      return NextResponse.json(
        { error: "Email and OTP are required" },
        { status: 400 }
      )
    }

    // Sanitize inputs
    const sanitizedEmail = sanitizeEmail(email)
    const sanitizedOTP = String(otp).trim()

    // Distributed rate limiting (10 requests per minute per email for OTP verification)
    // This is lenient to allow users to try their code, but prevents brute force
    const rateLimitResult = await checkRateLimit(sanitizedEmail, {
      keyPrefix: "verify-forgot-otp",
      windowMs: 60 * 1000,
      maxRequests: 10,
    })

    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again later." },
        { status: 429 }
      )
    }

    const lockoutStatus = await getOtpLockoutStatus(sanitizedEmail, "forgot-password")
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

    // Get request metadata for security logging
    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 
                     request.headers.get('x-real-ip') || 
                     'unknown'
    const userAgent = request.headers.get('user-agent') || 'unknown'

    // Security: Check if OTP exists for this email first
    // If no OTP exists, always return generic failure (don't reveal email existence)
    const existingOTP = await getForgotPasswordOTP(sanitizedEmail)
    if (!existingOTP) {
      // Generic error - don't reveal whether email exists or OTP is invalid
      return NextResponse.json(
        { error: "Invalid or expired verification code" },
        { status: 400 }
      )
    }

    // Verify OTP (includes expiration and single-use check)
    const verification = await verifyForgotPasswordOTP(sanitizedEmail, sanitizedOTP)

    if (!verification.valid) {
      const failedStatus = await recordFailedOtpAttempt(sanitizedEmail, "forgot-password")

      // Check if this is a suspicious activity (multiple failures)
      if (failedStatus.attemptsRemaining <= 2) { // Send alert on 3rd+ failure
        try {
          const location = await getApproximateLocation(ipAddress)
          const deviceInfo = parseUserAgent(userAgent)
          const timestamp = new Date()
          
          await sendSecurityAlertEmail(
            sanitizedEmail,
            location,
            deviceInfo,
            timestamp,
            `Multiple failed password reset verification attempts (${5 - failedStatus.attemptsRemaining} total failures)`
          )
        } catch (alertError) {
          // Don't fail the request if alert sending fails
          if (process.env.NODE_ENV === "development") {
            console.error("Failed to send security alert:", alertError)
          }
        }
      }

      // Generic error message - don't reveal specific failure reasons
      return NextResponse.json(
        {
          error: "Invalid or expired verification code",
          lockedUntil: failedStatus.lockedUntil,
          attemptsRemaining: failedStatus.attemptsRemaining,
        },
        { status: failedStatus.locked ? 429 : 400 }
      )
    }

    await clearOtpLockout(sanitizedEmail, "forgot-password")

    await Promise.all([
      resetRateLimit(sanitizedEmail, "forgot-password"),
      resetRateLimit(ipAddress, "forgot-password-ip"),
    ]).catch(() => {})

    // OTP verified successfully - check password state
    const user = await getUserByEmail(sanitizedEmail)
    if (!user) {
      // This should not happen if OTP was valid, but handle gracefully
      return NextResponse.json(
        { error: "Invalid or expired verification code" },
        { status: 400 }
      )
    }

    // Return password state information
    const hasPassword = !!user.passwordHash
    const accounts = await getAccountsByUserId(user.id)
    const hasGoogleProvider = accounts.some((account) => account.provider === "google")

    return NextResponse.json({
      success: true,
      hasPassword,
      hasGoogleProvider,
      message: hasPassword
        ? "Verification successful. Continue to reset your password."
        : "Verification successful. Continue to create your password.",
    })
  } catch (error) {
    // Log error only in development
    if (process.env.NODE_ENV === "development") {
      console.error("OTP verification error:", error)
    }
    return NextResponse.json(
      { error: "Failed to verify code" },
      { status: 500 }
    )
  }
}
