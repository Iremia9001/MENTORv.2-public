import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient, getUserByEmail, createUser, updateUser, createActivityLog, createAdminInvitation } from "@/lib/auth/firestore"
import { sendAdminInvitationEmail, generateVerificationToken } from "@/lib/auth/email"
import { createVerificationToken } from "@/lib/auth/firestore"

/**
 * GET /api/admin/admins
 * Fetch all users with role "admin" from Firestore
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

    // Query Firestore for users with role "admin"
    const db = getFirestoreClient()
    const snapshot = await db
      .collection("users")
      .where("role", "==", "admin")
      .get()

    // Map documents to admin user objects
    const admins = snapshot.docs.map((doc) => {
      const data = doc.data()
      return {
        id: doc.id,
        email: data.email,
        name: data.name || null,
        emailVerified: data.emailVerified || false,
        createdAt: data.createdAt?.toDate?.()?.toISOString() || data.createdAt || null,
        updatedAt: data.updatedAt?.toDate?.()?.toISOString() || data.updatedAt || null,
      }
    })

    // Sort by creation date (newest first)
    admins.sort((a, b) => {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0
      return dateB - dateA
    })

    return NextResponse.json({ admins })
  } catch (error) {
    console.error("Error fetching admin users:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

/**
 * POST /api/admin/admins
 * Add admin role to a user (create or promote) and return the updated admin
 * Requires admin authentication
 */
export async function POST(request: Request) {
  try {
    const session = await auth()

    // Check authentication
    if (!session?.user) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 },
      )
    }

    // Check if user is admin
    const userRole = (session.user as any)?.role
    if (userRole !== "admin") {
      return NextResponse.json(
        { error: "Unauthorized. Admin access required." },
        { status: 403 },
      )
    }

    const body = await request.json()
    const emailRaw = body?.email

    if (!emailRaw || typeof emailRaw !== "string") {
      return NextResponse.json(
        { error: "Email is required" },
        { status: 400 },
      )
    }

    const email = emailRaw.toLowerCase().trim()

    // Prevent promoting yourself via this endpoint (not necessary but safer)
    if (session.user.email?.toLowerCase() === email) {
      // Already an admin if you can hit this endpoint
      return NextResponse.json(
        { error: "You are already an administrator." },
        { status: 400 },
      )
    }

    // Check if user already exists
    let user = await getUserByEmail(email)

    if (user && user.role === "admin") {
      return NextResponse.json(
        { error: "User is already an administrator" },
        { status: 400 },
      )
    }

    // Generate invitation token
    const invitationToken = generateVerificationToken()
    const expiresAt = new Date()
    expiresAt.setDate(expiresAt.getDate() + 7) // Token expires in 7 days

    // Store invitation token in Firestore
    await createVerificationToken({
      identifier: email,
      token: invitationToken,
      expires: expiresAt,
      type: "admin-invitation",
    })

    // Create or update user (but don't set role to admin yet - they need to confirm)
    if (!user) {
      // Create a new user (without admin role yet)
      user = await createUser({
        email,
        role: "user", // Will be updated when they confirm and get approved
        emailVerified: false,
      })
    }

    // Create admin invitation record
    const adminEmail = session.user.email || "unknown"
    const adminName = (session.user as any)?.name || null
    await createAdminInvitation({
      email,
      invitationToken,
      expiresAt,
      invitedBy: adminEmail,
      invitedByName: adminName,
    })

    // Send invitation email
    try {
      await sendAdminInvitationEmail(email, invitationToken)
    } catch (emailError) {
      console.error("Failed to send admin invitation email:", emailError)
      // Don't fail the request if email fails, but log it
    }

    // Log activity: Admin added
    await createActivityLog({
      type: "admin_added",
      description: `Admin invitation sent to ${email}`,
      userId: user.id,
      userEmail: email,
      performedBy: adminEmail,
      performedByName: adminName,
      metadata: {
        invitationToken: invitationToken,
      },
    })

    // Return success (user will be promoted to admin when they confirm via email)
    return NextResponse.json(
      {
        success: true,
        message: `Admin invitation sent to ${email}. They must confirm via the email link to receive admin privileges.`,
        admin: {
          id: user.id,
          email: user.email,
          name: user.name || null,
          emailVerified: user.emailVerified ?? false,
          createdAt: user.createdAt.toISOString?.() || user.createdAt,
          updatedAt: user.updatedAt.toISOString?.() || user.updatedAt,
        },
      },
      { status: 200 },
    )
  } catch (error) {
    console.error("Error adding admin:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    )
  }
}

