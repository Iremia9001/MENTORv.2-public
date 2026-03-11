/**
 * Resend verification email endpoint
 */

import { NextRequest, NextResponse } from "next/server"
import { createVerificationToken, getUserByEmail } from "@/lib/auth/firestore"
import { generateVerificationToken, sendVerificationEmail } from "@/lib/auth/email"
import { sanitizeEmail } from "@/lib/email-security"
import { verifyTurnstileToken, isTurnstileSoftFailure } from "@/lib/auth/turnstile"

// Simple in-memory rate limiting (in production, use Redis or similar)
const rateLimitMap = new Map<string, { count: number; resetTime: number }>()

const RATE_LIMIT_WINDOW = 60 * 1000 // 1 minute
const MAX_REQUESTS = 3 // Max 3 requests per minute

function checkRateLimit(email: string): boolean {
  const now = Date.now()
  const record = rateLimitMap.get(email)

  if (!record || now > record.resetTime) {
    rateLimitMap.set(email, {
      count: 1,
      resetTime: now + RATE_LIMIT_WINDOW,
    })
    return true
  }

  if (record.count >= MAX_REQUESTS) {
    return false
  }

  record.count++
  return true
}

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
      return NextResponse.json(
        { error: "Verification is required." },
        { status: 400 }
      )
    }

    // Sanitize email
    const sanitizedEmail = sanitizeEmail(email)

    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 
                     request.headers.get('x-real-ip') || 
                     'unknown'

    if (turnstileConfigured) {
      const verifyResult = await verifyTurnstileToken(
        String(turnstileToken),
        ipAddress !== "unknown" ? ipAddress : undefined,
      )

      if (!verifyResult.ok && !isTurnstileSoftFailure(verifyResult)) {
        return NextResponse.json(
          { error: "Verification failed. Please try again." },
          { status: 400 }
        )
      }
    }

    // Rate limiting
    if (!checkRateLimit(sanitizedEmail)) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      )
    }

    // Check if user exists
    const user = await getUserByEmail(sanitizedEmail)

    if (!user) {
      // Don't reveal if user exists for security
      return NextResponse.json({
        message: "If an account exists with this email, a verification email has been sent.",
      })
    }

    // Check if already verified
    if (user.emailVerified) {
      return NextResponse.json({
        message: "Email is already verified.",
      })
    }

    // Generate new verification token
    const token = generateVerificationToken()
    const expires = new Date()
    expires.setHours(expires.getHours() + 24) // 24 hours

    // Save token
    await createVerificationToken({
      identifier: sanitizedEmail,
      token,
      expires,
      type: "email",
    })

    // Send verification email
    await sendVerificationEmail(sanitizedEmail, token)

    return NextResponse.json({
      message: "Verification email sent successfully.",
    })
  } catch (error) {
    console.error("Resend verification error:", error)
    return NextResponse.json(
      { error: "Failed to send verification email" },
      { status: 500 }
    )
  }
}

