import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getUserByEmail, getUserById } from "@/lib/auth/firestore"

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
    const userId = session.user.id

    // Get user from database by email
    const userByEmail = userEmail ? await getUserByEmail(userEmail) : null
    
    // Get user from database by ID
    const userById = userId ? await getUserById(userId) : null

    return NextResponse.json({
      session: {
        email: session.user.email,
        id: session.user.id,
        name: session.user.name,
        role: (session.user as any).role,
        roleType: typeof (session.user as any).role,
      },
      database: {
        byEmail: userByEmail
          ? {
              id: userByEmail.id,
              email: userByEmail.email,
              role: userByEmail.role,
              roleType: typeof userByEmail.role,
              hasRoleField: "role" in userByEmail,
            }
          : null,
        byId: userById
          ? {
              id: userById.id,
              email: userById.email,
              role: userById.role,
              roleType: typeof userById.role,
              hasRoleField: "role" in userById,
            }
          : null,
      },
      checks: {
        sessionHasAdmin: (session.user as any).role === "admin",
        dbByEmailHasAdmin: userByEmail?.role === "admin",
        dbByIdHasAdmin: userById?.role === "admin",
        rolesMatch: (session.user as any).role === userByEmail?.role || (session.user as any).role === userById?.role,
      },
      message: "Role debug information",
    })
  } catch (error) {
    console.error("Error in debug-role:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

