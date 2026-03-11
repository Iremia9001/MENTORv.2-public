import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getAccountsByUserId, getUserByEmail, updateUser } from "@/lib/auth/firestore"

/**
 * GET /api/admin/profile
 * Get current user's profile data
 */
export async function GET() {
  try {
    const session = await auth()

    if (!session?.user) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    const userEmail = session.user.email
    if (!userEmail) {
      return NextResponse.json(
        { error: "User email not found" },
        { status: 400 }
      )
    }

    const user = await getUserByEmail(userEmail.toLowerCase())
    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    const accounts = await getAccountsByUserId(user.id)
    const providers = accounts.map((account) => account.provider).filter(Boolean)

    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name || null,
      image: user.image || null, // Student ID image
      profile: user.profile || null, // Profile picture
      role: user.role || "user",
      emailVerified: user.emailVerified ?? false,
      studentIdStatus: user.image ? "uploaded" : "not_uploaded", // Student ID upload status
      hasPassword: !!user.passwordHash,
      providers,
      otpEnabled: user.otpEnabled ?? false,
      trashAutoDeleteEnabled: user.trashAutoDeleteEnabled ?? true,
      trashAutoDeleteDays: typeof user.trashAutoDeleteDays === "number" ? user.trashAutoDeleteDays : 30,
      trashDeletionMode: user.trashDeletionMode ?? (user.trashAutoDeleteEnabled === false ? "manual" : "timed"),
      quizSimilarityThreshold: typeof user.quizSimilarityThreshold === "number" ? user.quizSimilarityThreshold : 0.8,
      quizLenienceThreshold: typeof user.quizLenienceThreshold === "number" ? user.quizLenienceThreshold : 0.35,
      verificationRejected: user.verificationRejected ?? false,
      verificationRejectionReason: user.verificationRejectionReason || null,
      customCategories: Array.isArray(user.customCategories) ? user.customCategories : [],
    })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Error fetching profile:", error)
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/admin/profile
 * Update current user's profile
 */
export async function PATCH(request: Request) {
  try {
    const session = await auth()

    if (!session?.user) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    const userEmail = session.user.email
    if (!userEmail) {
      return NextResponse.json(
        { error: "User email not found" },
        { status: 400 }
      )
    }

    const body = await request.json()
    const {
      name,
      email: newEmail,
      trashAutoDeleteEnabled,
      trashAutoDeleteDays,
      trashDeletionMode,
      quizSimilarityThreshold,
      quizLenienceThreshold,
      customCategories
    } = body

    const user = await getUserByEmail(userEmail.toLowerCase())
    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    // Prepare update data
    const updateData: any = {}
    if (name !== undefined) {
      updateData.name = name || null
    }

    if (trashAutoDeleteEnabled !== undefined) {
      updateData.trashAutoDeleteEnabled = Boolean(trashAutoDeleteEnabled)
    }

    if (trashDeletionMode !== undefined) {
      if (!["timed", "manual", "immediate"].includes(trashDeletionMode)) {
        return NextResponse.json(
          { error: "Invalid trash deletion mode" },
          { status: 400 }
        )
      }
      updateData.trashDeletionMode = trashDeletionMode
      if (trashDeletionMode === "timed") {
        updateData.trashAutoDeleteEnabled = true
      } else {
        updateData.trashAutoDeleteEnabled = false
      }
    }

    if (trashAutoDeleteDays !== undefined && (updateData.trashDeletionMode ?? trashDeletionMode ?? "timed") === "timed") {
      const parsedDays = Number(trashAutoDeleteDays)
      if (![1, 7, 30].includes(parsedDays)) {
        return NextResponse.json(
          { error: "Invalid trash auto-delete duration" },
          { status: 400 }
        )
      }
      updateData.trashAutoDeleteDays = parsedDays
    }

    if (quizSimilarityThreshold !== undefined) {
      updateData.quizSimilarityThreshold = Number(quizSimilarityThreshold)
    }

    if (quizLenienceThreshold !== undefined) {
      updateData.quizLenienceThreshold = Number(quizLenienceThreshold)
    }

    if (customCategories !== undefined) {
      updateData.customCategories = Array.isArray(customCategories) ? customCategories.slice(0, 20) : []
    }

    // Note: Email changes would require additional verification, so we'll skip that for now
    // if (newEmail && newEmail !== userEmail) {
    //   updateData.email = newEmail.toLowerCase()
    // }

    // Update user
    await updateUser(user.id, updateData)

    return NextResponse.json({
      success: true,
      message: "Profile updated successfully",
    })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Error updating profile:", error)
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

