import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getActivityLogs } from "@/lib/auth/firestore"

/**
 * GET /api/admin/activity-logs
 * Fetch activity logs (admin-only)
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

    const { searchParams } = new URL(request.url)
    const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!) : 50
    const type = searchParams.get("type") as any
    const userId = searchParams.get("userId") || undefined

    const logs = await getActivityLogs({
      limit,
      type,
      userId,
    })

    return NextResponse.json({
      logs: logs.map((log) => ({
        ...log,
        createdAt: log.createdAt.toISOString(),
      })),
    })
  } catch (error) {
    console.error("Error fetching activity logs:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    )
  }
}

