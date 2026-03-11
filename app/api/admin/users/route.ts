import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"

/**
 * GET /api/admin/users
 * Fetch users from Firestore (admin-only)
 * Query params: limit (default: 1000)
 */
export async function GET(request: Request) {
  try {
    const session = await auth()

    if (!session?.user) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 },
      )
    }

    const userRole = (session.user as any)?.role
    if (userRole !== "admin") {
      return NextResponse.json(
        { error: "Unauthorized. Admin access required." },
        { status: 403 },
      )
    }

    // Parse limit from query params (default 1000 for capstone scope)
    const { searchParams } = new URL(request.url)
    const limitParam = searchParams.get("limit")
    const limit = limitParam ? Math.min(Number.parseInt(limitParam, 10), 1000) : 1000

    const db = getFirestoreClient()
    let query = db.collection("users").orderBy("createdAt", "desc")
    
    // Apply limit to query for efficiency
    if (limit < 1000) {
      query = query.limit(limit)
    }
    
    const snapshot = await query.get()

    const users = snapshot.docs.map((doc) => {
      const data = doc.data()
      return {
        id: doc.id,
        email: data.email,
        name: data.name || null,
        image: data.image || null, // Student ID image
        profile: data.profile || null, // Profile picture
        role: data.role || "user",
        emailVerified: data.emailVerified ?? false,
        verificationRejected: data.verificationRejected ?? false,
        createdAt: data.createdAt?.toDate?.()?.toISOString() || data.createdAt || null,
        updatedAt: data.updatedAt?.toDate?.()?.toISOString() || data.updatedAt || null,
      }
    })

    // Already sorted by createdAt desc from query, but ensure consistency
    if (limit >= 1000) {
      users.sort((a, b) => {
        const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0
        const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0
        return dateB - dateA
      })
    }

    return NextResponse.json({ users })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Error fetching users:", error)
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    )
  }
}



