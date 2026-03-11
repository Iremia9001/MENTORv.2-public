/**
 * Update user image after signup (before login)
 * This endpoint allows updating a user's image immediately after signup
 */

import { NextRequest, NextResponse } from "next/server"
import { getUserByEmail, updateUser } from "@/lib/auth/firestore"
import { sanitizeEmail } from "@/lib/email-security"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, image } = body

    if (!email) {
      return NextResponse.json(
        { error: "Email is required" },
        { status: 400 }
      )
    }

    if (!image) {
      return NextResponse.json(
        { error: "Image is required" },
        { status: 400 }
      )
    }

    // Sanitize email
    const sanitizedEmail = sanitizeEmail(email)

    // Get user by email
    const user = await getUserByEmail(sanitizedEmail)
    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    // Only allow updating image for users created in the last 5 minutes
    // This prevents unauthorized updates
    const userAge = Date.now() - user.createdAt.getTime()
    const maxAge = 5 * 60 * 1000 // 5 minutes
    if (userAge > maxAge) {
      return NextResponse.json(
        { error: "Image update window has expired. Please update your profile after logging in." },
        { status: 403 }
      )
    }

    // Update user image
    await updateUser(user.id, {
      image: image,
    })

    return NextResponse.json({
      success: true,
      message: "Image updated successfully",
    })
  } catch (error) {
    // Only log generic message in development
    if (process.env.NODE_ENV === "development") {
      console.error("Error updating signup image: Image update failed")
    }
    return NextResponse.json(
      { error: "Failed to update image" },
      { status: 500 }
    )
  }
}
