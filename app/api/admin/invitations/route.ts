import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getAllAdminInvitations } from "@/lib/auth/firestore"

/**
 * GET /api/admin/invitations
 * Fetch all admin invitations
 * Requires admin authentication
 */
export async function GET() {
  try {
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

    // Get all admin invitations
    const invitations = await getAllAdminInvitations()

    // Serialize dates to ISO strings for JSON response
    const serializedInvitations = invitations.map((inv) => ({
      ...inv,
      expiresAt: inv.expiresAt.toISOString(),
      respondedAt: inv.respondedAt?.toISOString() || null,
      approvedAt: inv.approvedAt?.toISOString() || null,
      createdAt: inv.createdAt.toISOString(),
      updatedAt: inv.updatedAt.toISOString(),
    }))

    return NextResponse.json({ invitations: serializedInvitations })
  } catch (error) {
    console.error("Error fetching admin invitations:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
