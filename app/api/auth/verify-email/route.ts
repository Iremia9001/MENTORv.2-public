/**
 * Email verification endpoint
 */

import { NextRequest, NextResponse } from "next/server"
import {
  getVerificationToken,
  deleteVerificationToken,
  getUserByEmail,
  updateUser,
} from "@/lib/auth/firestore"

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const token = searchParams.get("token")
    const email = searchParams.get("email")

    if (!token || !email) {
      return NextResponse.redirect(
        new URL("/?error=Missing verification parameters", request.url)
      )
    }

    // Get and validate token
    const verificationToken = await getVerificationToken(token)

    if (!verificationToken) {
      return NextResponse.redirect(
        new URL("/?error=Invalid verification token", request.url)
      )
    }

    // Check if token is expired
    if (verificationToken.expires < new Date()) {
      await deleteVerificationToken(token)
      return NextResponse.redirect(
        new URL("/?error=Verification token has expired", request.url)
      )
    }

    // Check if token type is correct
    if (verificationToken.type !== "email") {
      return NextResponse.redirect(
        new URL("/?error=Invalid token type", request.url)
      )
    }

    // Check if email matches
    const normalizedEmail = email.toLowerCase().trim()
    if (verificationToken.identifier !== normalizedEmail) {
      return NextResponse.redirect(
        new URL("/?error=Email mismatch", request.url)
      )
    }

    // Get user and update verification status
    const user = await getUserByEmail(normalizedEmail)

    if (!user) {
      return NextResponse.redirect(
        new URL("/?error=User not found", request.url)
      )
    }

    // Update user email verification status
    await updateUser(user.id, { emailVerified: true })

    // Delete used token
    await deleteVerificationToken(token)

    return NextResponse.redirect(
      new URL("/?verified=true", request.url)
    )
  } catch (error) {
    console.error("Email verification error:", error)
    return NextResponse.redirect(
      new URL("/?error=Verification failed", request.url)
    )
  }
}
