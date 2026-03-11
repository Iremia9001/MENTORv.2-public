import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { 
  getFirestoreClient, 
  getUserByEmail, 
  updateUser, 
  createUser,
  createActivityLog,
  updateAdminInvitation,
  getAllAdminInvitations
} from "@/lib/auth/firestore"

/**
 * Generate name from email (e.g., "john.doe@example.com" -> "John Doe")
 */
function generateNameFromEmail(email: string): string {
  const localPart = email.split("@")[0]
  const nameParts = localPart.split(/[._-]/)
  const capitalized = nameParts.map(
    (part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
  )
  return capitalized.join(" ") || email.split("@")[0]
}

/**
 * Generate avatar URL using UI Avatars service
 */
function generateAvatarUrl(email: string, name: string): string {
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=667eea&color=fff&size=128&bold=true`
}

/**
 * PATCH /api/admin/invitations/[id]
 * Approve or reject an admin invitation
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
    const { action } = body // "approve" or "reject"

    if (!action || (action !== "approve" && action !== "reject")) {
      return NextResponse.json(
        { error: "Action must be 'approve' or 'reject'" },
        { status: 400 }
      )
    }

    // Get the invitation
    const db = getFirestoreClient()
    const invitationRef = db.collection("adminInvitations").doc(id)
    const invitationDoc = await invitationRef.get()

    if (!invitationDoc.exists) {
      return NextResponse.json(
        { error: "Invitation not found" },
        { status: 404 }
      )
    }

    const invitationData = invitationDoc.data()!

    // Only allow approving/rejecting invitations that are in "accepted" status
    if (invitationData.status !== "accepted") {
      return NextResponse.json(
        { error: `Cannot ${action} invitation with status: ${invitationData.status}` },
        { status: 400 }
      )
    }

    const adminEmail = session.user.email || "unknown"
    const adminName = (session.user as any)?.name || null
    const invitationEmail = invitationData.email

    if (action === "approve") {
      // Get or create the user
      let user = await getUserByEmail(invitationEmail)

      // Generate name and image from email
      const generatedName = generateNameFromEmail(invitationEmail)
      const generatedImage = generateAvatarUrl(invitationEmail, generatedName)

      if (!user) {
        // Create a new user as admin
        user = await createUser({
          email: invitationEmail,
          name: generatedName,
          image: generatedImage,
          role: "admin",
          emailVerified: true,
        })
      } else {
        // Update existing user to admin (preserve existing name/image if they exist)
        await updateUser(user.id, {
          role: "admin",
          emailVerified: true,
          name: user.name || generatedName,
          image: user.image || generatedImage,
        })
      }

      // Update invitation status to approved
      await updateAdminInvitation(id, {
        status: "approved",
        approvedAt: new Date(),
        approvedBy: adminEmail,
        approvedByName: adminName,
      })

      // Log activity: Admin approved
      await createActivityLog({
        type: "admin_added",
        description: `Admin access approved for ${invitationEmail}`,
        userId: user.id,
        userEmail: invitationEmail,
        performedBy: adminEmail,
        performedByName: adminName,
      })

      return NextResponse.json({
        success: true,
        message: `Admin access approved for ${invitationEmail}`,
      })
    } else {
      // Reject the invitation
      await updateAdminInvitation(id, {
        status: "rejected",
        approvedAt: new Date(),
        approvedBy: adminEmail,
        approvedByName: adminName,
      })

      // Log activity: Admin rejected
      await createActivityLog({
        type: "admin_removed",
        description: `Admin invitation rejected for ${invitationEmail}`,
        userEmail: invitationEmail,
        performedBy: adminEmail,
        performedByName: adminName,
      })

      return NextResponse.json({
        success: true,
        message: `Admin invitation rejected for ${invitationEmail}`,
      })
    }
  } catch (error) {
    console.error("Error processing invitation:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
