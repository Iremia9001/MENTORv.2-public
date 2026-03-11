/**
 * User registration endpoint
 */

import { NextRequest, NextResponse } from "next/server"
import { getUserByEmail, createUser, createActivityLog, getVerifiedSignupOTP, deleteSignupOTPs } from "@/lib/auth/firestore"
import { hashPassword, validatePasswordStrength } from "@/lib/auth/password"
import { sanitizeEmail } from "@/lib/email-security"
import { sanitizePassword } from "@/lib/password-security"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, password, signupOtp, tosAccepted } = body

    if (!email || !password || !signupOtp || !tosAccepted) {
      return NextResponse.json(
        { error: "Email, password, verification code, and Terms of Service agreement are required" },
        { status: 400 }
      )
    }

    // Sanitize inputs
    const sanitizedEmail = sanitizeEmail(email)
    const sanitizedPassword = sanitizePassword(password)

    // Validate password strength
    const passwordValidation = validatePasswordStrength(sanitizedPassword)
    if (!passwordValidation.valid) {
      return NextResponse.json(
        { error: passwordValidation.errors[0] },
        { status: 400 }
      )
    }

    // Require verified signup OTP
    const verifiedOtp = await getVerifiedSignupOTP(sanitizedEmail, String(signupOtp).trim())
    if (!verifiedOtp) {
      return NextResponse.json(
        { error: "Invalid or expired verification code" },
        { status: 400 }
      )
    }

    // Check if user already exists
    const existingUser = await getUserByEmail(sanitizedEmail)
    if (existingUser) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 }
      )
    }

    // Hash password
    const passwordHash = await hashPassword(sanitizedPassword)

    // Create user (email verification handled by admin verification system)
    const user = await createUser({
      email: sanitizedEmail,
      passwordHash,
      emailVerified: false, // Will be verified by admin through verification page
      tosAccepted: true,    // Confirmed during signup form
      tosAcceptedAt: new Date().toISOString()
    })

    await deleteSignupOTPs(sanitizedEmail)

    // Log account creation
    await createActivityLog({
      type: "user_created",
      description: `Account created via email registration: ${sanitizedEmail}`,
      userId: user.id,
      userEmail: sanitizedEmail,
      performedBy: sanitizedEmail,
      performedByName: null,
      metadata: {
        registrationMethod: "email",
        emailVerified: false,
      },
    }).catch(() => {
      // Silently fail - logging shouldn't break signup
    })

    return NextResponse.json({
      message: "Account created successfully.",
      userId: user.id,
    })
  } catch (error) {
    // Only log generic message in development
    if (process.env.NODE_ENV === "development") {
      console.error("Signup error: Account creation failed")
    }
    return NextResponse.json(
      { error: "Failed to create account" },
      { status: 500 }
    )
  }
}

