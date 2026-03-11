import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getUserById, getUserByEmail, updateUser, createActivityLog } from "@/lib/auth/firestore"
import { sendVerificationApprovalEmail, sendVerificationRejectionEmail } from "@/lib/auth/email"

/**
 * PATCH /api/admin/verification/[id]
 * Approve or reject a verification request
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

    let body
    try {
      body = await request.json()
    } catch (parseError) {
      return NextResponse.json(
        { error: "Invalid request body. Expected JSON." },
        { status: 400 }
      )
    }

    const { action, reason } = body // "approve" or "reject", and optional reason for rejection

    if (action !== "approve" && action !== "reject") {
      return NextResponse.json(
        { error: "Action must be 'approve' or 'reject'" },
        { status: 400 }
      )
    }

    // Require reason for rejection
    if (action === "reject" && !reason) {
      return NextResponse.json(
        { error: "Reason is required when rejecting verification" },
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

    // Update user emailVerified status based on action
    if (action === "approve") {
      await updateUser(targetUser.id, {
        emailVerified: true,
        verificationRejected: false,
      })
    } else {
      await updateUser(targetUser.id, {
        emailVerified: false,
        verificationRejected: true,
        verificationRejectionReason: reason,
      })
    }

    // Send email notification
    try {
      if (action === "approve") {
        await sendVerificationApprovalEmail(targetUser.email, targetUser.name)
      } else {
        await sendVerificationRejectionEmail(targetUser.email, reason, targetUser.name)
      }
    } catch (emailError) {
      console.error("Failed to send verification email:", emailError)
      // Don't fail the request if email fails, but log it
    }

    // Log activity: Verification approved/rejected
    const adminEmail = session.user.email || "unknown"
    const adminName = (session.user as any)?.name || null
    await createActivityLog({
      type: action === "approve" ? "verification_approved" : "verification_rejected",
      description: `Account verification ${action === "approve" ? "approved" : "rejected"} for ${targetUser.email}${action === "reject" ? ` (Reason: ${reason})` : ""}`,
      userId: targetUser.id,
      userEmail: targetUser.email,
      performedBy: adminEmail,
      performedByName: adminName,
    })

    return NextResponse.json({
      success: true,
      message: `Account verification ${action === "approve" ? "approved" : "rejected"} for ${targetUser.email}. Email notification sent.`,
    })
  } catch (error) {
    console.error("Error processing verification:", error)
    const errorMessage = error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    )
  }
}

