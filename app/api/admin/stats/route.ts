import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient, getActivityLogs } from "@/lib/auth/firestore"

/**
 * GET /api/admin/stats
 * Fetch dashboard statistics (admin-only)
 */
export async function GET() {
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

    const db = getFirestoreClient()
    
    // Get all users
    const usersSnapshot = await db.collection("users").get()
    const totalUsers = usersSnapshot.size

    // Count users by verification status
    // Pending: emailVerified === false AND verificationRejected === false
    // Approved: emailVerified === true
    // Rejected: verificationRejected === true
    let verifiedAccounts = 0
    let pendingVerifications = 0

    usersSnapshot.forEach((doc) => {
      const data = doc.data()
      const emailVerified = data.emailVerified === true
      const verificationRejected = data.verificationRejected === true
      
      if (emailVerified) {
        verifiedAccounts++
      } else if (!verificationRejected) {
        // Pending: not verified AND not rejected
        pendingVerifications++
      }
      // Rejected accounts are excluded from pending count
    })

    // Count rejected accounts from activity logs
    // Get all verification_rejected activities (without limit to get all)
    let rejectedAccounts = 0
    try {
      const rejectedLogs = await getActivityLogs({
        type: "verification_rejected",
      })

      // Count unique users who were rejected
      const rejectedUserEmails = new Set<string>()
      rejectedLogs.forEach((log) => {
        if (log.userEmail) {
          rejectedUserEmails.add(log.userEmail.toLowerCase())
        }
      })
      rejectedAccounts = rejectedUserEmails.size
    } catch (error) {
      // Silently fail - set to 0
      rejectedAccounts = 0
    }

    // Calculate user growth by month (cumulative)
    const now = new Date()
    const chartData: { month: string; users: number }[] = []
    
    // Get last 6 months
    for (let i = 5; i >= 0; i--) {
      const targetDate = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const monthKey = targetDate.toLocaleDateString("en-US", { month: "short" })
      
      // Count all users created up to and including this month
      let userCount = 0
      usersSnapshot.forEach((doc) => {
        const data = doc.data()
        const createdAt = data.createdAt?.toDate?.() || data.createdAt
        if (createdAt) {
          const userDate = createdAt instanceof Date ? createdAt : new Date(createdAt)
          // Check if user was created before or during this month
          if (userDate <= new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0)) {
            userCount++
          }
        }
      })
      
      chartData.push({
        month: monthKey,
        users: userCount,
      })
    }

    return NextResponse.json({
      totalUsers,
      pendingVerifications,
      verifiedAccounts,
      rejectedAccounts,
      chartData,
    })
  } catch (error) {
    // Log only in development
    if (process.env.NODE_ENV === "development") {
      console.error("Error fetching dashboard stats:", error)
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    )
  }
}

