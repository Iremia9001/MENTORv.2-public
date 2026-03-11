import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getUserById, getUserByEmail, updateUser, createActivityLog } from "@/lib/auth/firestore"
import { getFirestoreClient } from "@/lib/auth/firestore"
import { sendAdminRemovalEmail } from "@/lib/auth/email"
import { isSuperadminEmail } from "@/lib/auth/superadmin"

/**
 * DELETE /api/admin/admins/[id]
 * Remove admin role from a user (set role to "user")
 * Requires admin authentication
 * Prevents self-removal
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

    const currentUserEmail = session.user.email
    const targetUserId = id

    // Prevent self-removal
    // Check by email (since user documents use email as ID)
    if (currentUserEmail && targetUserId.toLowerCase() === currentUserEmail.toLowerCase()) {
      return NextResponse.json(
        { error: "You cannot remove your own admin role." },
        { status: 400 }
      )
    }

    // Get the target user
    let targetUser = await getUserByEmail(targetUserId)
    if (!targetUser) {
      targetUser = await getUserById(targetUserId)
    }

    if (!targetUser) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      )
    }

    // Prevent removing admin role if it's the current user
    if (targetUser.email.toLowerCase() === currentUserEmail?.toLowerCase()) {
      return NextResponse.json(
        { error: "You cannot remove your own admin role." },
        { status: 400 }
      )
    }

    // Check if user is already not an admin
    if (targetUser.role !== "admin") {
      return NextResponse.json(
        { error: "User is not an admin" },
        { status: 400 }
      )
    }

    // Block deletion of superadmin
    if (isSuperadminEmail(targetUser.email)) {
      return NextResponse.json(
        { error: "This account cannot be modified." },
        { status: 403 }
      )
    }

    // Last-admin protection: prevent removal if it would leave zero admins
    const db = getFirestoreClient()
    const adminSnapshot = await db
      .collection("users")
      .where("role", "==", "admin")
      .get()
    const adminCount = adminSnapshot.docs.length
    if (adminCount <= 1) {
      return NextResponse.json(
        { error: "Cannot remove the last administrator. At least one admin must remain." },
        { status: 400 }
      )
    }

    // Get reason from request body
    const body = await request.json().catch(() => ({}))
    const reason = body.reason || "No reason provided"

    // Update user role to "user" (NOT deleting the account)
    await updateUser(targetUser.id, {
      role: "user",
    })

    // Log activity: Admin removed
    const adminEmail = session.user.email || "unknown"
    const adminName = (session.user as any)?.name || null
    await createActivityLog({
      type: "admin_removed",
      description: `Admin role removed from ${targetUser.email}. Reason: ${reason}`,
      userId: targetUser.id,
      userEmail: targetUser.email,
      performedBy: adminEmail,
      performedByName: adminName,
      metadata: {
        reason: reason,
      },
    })

    // Send email notification to the user
    try {
      await sendAdminRemovalEmail(
        targetUser.email,
        reason,
        adminName || adminEmail
      )
    } catch (emailError) {
      console.error("Failed to send admin removal email:", emailError)
      // Don't fail the request if email fails, but log it
    }

    return NextResponse.json({
      success: true,
      message: `Admin role removed from ${targetUser.email}. Account remains active.`,
    })
  } catch (error) {
    console.error("Error removing admin role:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

