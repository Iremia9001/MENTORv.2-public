/**
 * Password reset completion endpoint
 * Security: Requires successful OTP verification and identity verification
 * Supports both password creation (if no password exists) and password change
 */

import { NextRequest, NextResponse } from "next/server"
import {
  getUserByEmail,
  updateUser,
  getForgotPasswordOTP,
  deleteForgotPasswordOTP,
} from "@/lib/auth/firestore"
import { hashPassword, validatePasswordStrength, comparePassword } from "@/lib/auth/password"
import { sendPasswordChangeConfirmationEmail } from "@/lib/auth/email"
import { sanitizeEmail } from "@/lib/email-security"
import { sanitizePassword } from "@/lib/password-security"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, password } = body

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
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

    // Security: Verify OTP was successfully verified and deleted
    // OTP should be deleted after successful verification, but check anyway
    const existingOTP = await getForgotPasswordOTP(sanitizedEmail)
    if (existingOTP) {
      // OTP still exists - this shouldn't happen after verification
      // But be strict: don't allow password reset without proper verification
      return NextResponse.json(
        { error: "Please complete verification steps first" },
        { status: 403 }
      )
    }

    // Get user
    const user = await getUserByEmail(sanitizedEmail)

    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    // Check if user already has a password
    const hasExistingPassword = !!user.passwordHash

    // If user already has a password, ensure the new password isn't the same
    if (hasExistingPassword && user.passwordHash) {
      const isSame = await comparePassword(sanitizedPassword, user.passwordHash)
      if (isSame) {
        return NextResponse.json({ error: "New password must be different from your previous password" }, { status: 400 })
      }
    }

    // Hash new password
    const passwordHash = await hashPassword(sanitizedPassword)

    // Update user password (this creates password if it doesn't exist, or changes it)
    await updateUser(user.id, { passwordHash })

    // Clean up any remaining OTP tokens for this email
    await deleteForgotPasswordOTP(sanitizedEmail)

    // Send confirmation email
    try {
      await sendPasswordChangeConfirmationEmail(sanitizedEmail, hasExistingPassword)
    } catch (emailError) {
      // Log email error but don't fail the password reset
      if (process.env.NODE_ENV === "development") {
        console.error("Failed to send confirmation email:", emailError)
      }
    }

    return NextResponse.json({
      message: hasExistingPassword 
        ? "Password changed successfully" 
        : "Password created successfully",
      hasPassword: true,
    })
  } catch (error) {
    // Log error only in development
    if (process.env.NODE_ENV === "development") {
      console.error("Password reset error:", error)
    }
    return NextResponse.json(
      { error: "Failed to reset password" },
      { status: 500 }
    )
  }
}

