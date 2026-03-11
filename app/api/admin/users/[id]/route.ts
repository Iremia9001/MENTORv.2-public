import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { 
  getUserById, 
  getUserByEmail, 
  updateUser, 
  createActivityLog,
  getFirestoreClient
} from "@/lib/auth/firestore"
import { sendAccountDeletedEmail } from "@/lib/auth/email"

const NOTES_COLLECTION = "notes"
const SUMMARIES_COLLECTION = "summaries"
const ACCOUNTS_COLLECTION = "accounts"
const CHAT_SESSIONS_COLLECTION = "chatSessions"
const VERIFICATION_COLLECTION = "verificationTokens"
const ACCOUNT_LOCKOUT_COLLECTION = "accountLockouts"
const QUIZZES_COLLECTION = "quizzes"

async function deleteByQuery(
  collectionName: string,
  field: string,
  value: string,
  batchSize = 300,
): Promise<number> {
  const db = getFirestoreClient()
  let deletedCount = 0

  while (true) {
    const snapshot = await db.collection(collectionName).where(field, "==", value).limit(batchSize).get()
    if (snapshot.empty) break

    const batch = db.batch()
    snapshot.docs.forEach((doc) => {
      batch.delete(doc.ref)
    })
    await batch.commit()
    deletedCount += snapshot.size

    if (snapshot.size < batchSize) break
  }

  return deletedCount
}

/**
 * PATCH /api/admin/users/[id]
 * Activate or deactivate a user account
 * Requires admin authentication
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Await params before using
    const { id } = await params
    
    const session = await auth()
    
    // Check authentication
    if (!session?.user) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    // Check if user is admin
    const userRole = (session.user as any)?.role
    if (userRole !== "admin") {
      return NextResponse.json(
        { error: "Unauthorized. Admin access required." },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { active } = body

    if (typeof active !== "boolean") {
      return NextResponse.json(
        { error: "Active status (true/false) is required" },
        { status: 400 }
      )
    }

    // Get the target user
    let targetUser = await getUserByEmail(id)
    if (!targetUser) {
      targetUser = await getUserById(id)
    }

    if (!targetUser) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    // Update user emailVerified status (used as active/inactive)
    await updateUser(targetUser.id, {
      emailVerified: active,
    })

    // Log activity: User activated/deactivated
    const adminEmail = session.user.email || "unknown"
    const adminName = (session.user as any)?.name || null
    await createActivityLog({
      type: active ? "user_activated" : "user_deactivated",
      description: `User account ${active ? "activated" : "deactivated"} for ${targetUser.email}`,
      userId: targetUser.id,
      userEmail: targetUser.email,
      performedBy: adminEmail,
      performedByName: adminName,
    })

    return NextResponse.json({
      success: true,
      message: `User account ${active ? "activated" : "deactivated"} for ${targetUser.email}.`,
    })
  } catch (error) {
    console.error("Error updating user status:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/admin/users/[id]
 * Permanently delete a user account and all associated data
 * Requires admin authentication
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Await params before using
    const { id } = await params
    
    const session = await auth()
    
    // Check authentication
    if (!session?.user) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    // Check if user is admin
    const userRole = (session.user as any)?.role
    if (userRole !== "admin") {
      return NextResponse.json(
        { error: "Unauthorized. Admin access required." },
        { status: 403 }
      )
    }

    // Get the target user
    let targetUser = await getUserByEmail(id)
    if (!targetUser) {
      targetUser = await getUserById(id)
    }

    if (!targetUser) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    const db = getFirestoreClient()
    const adminEmail = session.user.email || "unknown"
    const adminName = (session.user as any)?.name || null

    // Delete all user-related data in parallel
    await Promise.all([
      deleteByQuery(NOTES_COLLECTION, "userId", targetUser.id),
      deleteByQuery(SUMMARIES_COLLECTION, "userId", targetUser.id),
      deleteByQuery(QUIZZES_COLLECTION, "userId", targetUser.id),
      deleteByQuery(ACCOUNTS_COLLECTION, "userId", targetUser.id),
      deleteByQuery(CHAT_SESSIONS_COLLECTION, "userId", targetUser.id),
      deleteByQuery(VERIFICATION_COLLECTION, "identifier", targetUser.email),
    ])

    // Delete account lockout records
    await db.collection(ACCOUNT_LOCKOUT_COLLECTION).doc(`account-lockout-${targetUser.email}`).delete().catch(() => {
      // ignore if missing
    })

    // Delete the user account
    await db.collection("users").doc(targetUser.id).delete()

    // Log activity: User deleted
    await createActivityLog({
      type: "user_deleted",
      description: `User account permanently deleted for ${targetUser.email}`,
      userId: targetUser.id,
      userEmail: targetUser.email,
      performedBy: adminEmail,
      performedByName: adminName,
      metadata: { action: "admin_delete_user" },
    })

    // Send account deletion email to user
    try {
      await sendAccountDeletedEmail(targetUser.email, adminName)
    } catch (emailError) {
      console.error("Failed to send account deletion email:", emailError)
      // Non-blocking - don't fail the deletion if email fails
    }

    return NextResponse.json({
      success: true,
      message: `User account permanently deleted for ${targetUser.email}. Deletion notification email has been sent.`,
    })
  } catch (error) {
    console.error("Error deleting user:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

