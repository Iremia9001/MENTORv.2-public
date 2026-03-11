/**
 * Update user's student ID image (for logged-in users)
 * This endpoint allows updating a user's student ID image after login
 */

import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getUserByEmail, updateUser } from "@/lib/auth/firestore"

export async function POST(request: NextRequest) {
  try {
    const session = await auth()

    if (!session?.user?.email) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    const body = await request.json()
    const { image } = body

    if (!image) {
      return NextResponse.json(
        { error: "Image is required" },
        { status: 400 }
      )
    }

    // Get user by email
    const user = await getUserByEmail(session.user.email.toLowerCase())
    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    // Update user's student ID image (image field stores student ID)
    await updateUser(user.id, {
      image: image,
      verificationRejected: false,
      verificationRejectionReason: null,
    })

    return NextResponse.json({
      success: true,
      message: "Student ID updated successfully",
    })
  } catch (error) {
    console.error("Error updating student ID:", error)
    return NextResponse.json(
      { error: "Failed to update student ID" },
      { status: 500 }
    )
  }
}
