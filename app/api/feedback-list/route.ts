import { NextRequest, NextResponse } from "next/server"
import { getFeedbackForUser } from "@/lib/auth/firestore"
import { auth } from "@/lib/auth/config"

/**
 * GET /api/feedback-list
 * Returns a list of feedback submitted by the current user (most recent first).
 */
export async function GET(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }
    const feedback = await getFeedbackForUser(session.user.email)
    return NextResponse.json({ feedback })
  } catch (error) {
    console.error("Feedback list error:", error)
    return NextResponse.json({ error: "Failed to fetch feedback" }, { status: 500 })
  }
}
