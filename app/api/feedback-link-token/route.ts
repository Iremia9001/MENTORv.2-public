import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { createFeedbackLinkToken as createFeedbackKey } from "@/lib/auth/firestore"

/**
 * GET /api/feedback-link-token
 * Returns a short-lived token for the feedback form URL.
 * Token is stored in Firestore with user email and ~3 min expiry.
 * Used by sidebar "Notifications (users)" -> Visit Feedback Form.
 */
export async function GET() {
  try {
    const session = await auth()

    if (!session?.user?.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const key = await createFeedbackKey(session.user.email)
    return NextResponse.json({ key })
  } catch (error) {
    console.error("Feedback link token error:", error)
    return NextResponse.json(
      { error: "Failed to create feedback link token" },
      { status: 500 }
    )
  }
}
