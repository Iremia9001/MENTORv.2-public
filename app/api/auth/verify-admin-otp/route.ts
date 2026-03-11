import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import {
  getUserByEmail,
  verifyAdminOTP,
  getOtpLockoutStatus,
  recordFailedOtpAttempt,
  clearOtpLockout,
} from "@/lib/auth/firestore"
import { resetRateLimit } from "@/lib/auth/rate-limit"
import { isSuperadminEmail } from "@/lib/auth/superadmin"

/**
 * POST /api/auth/verify-admin-otp
 * Verify admin OTP
 */
export async function POST(request: NextRequest) {
  try {
    const session = await auth()

    if (!session?.user?.email) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      )
    }

    const userEmail = session.user.email

    // Check if user is admin (or superadmin)
    const user = await getUserByEmail(userEmail)
    const isAdmin = (user && user.role === "admin") || isSuperadminEmail(userEmail)
    if (!isAdmin) {
      return NextResponse.json(
        { error: "Only administrators can verify OTP" },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { otp } = body

    if (!otp || typeof otp !== "string") {
      return NextResponse.json(
        { error: "OTP is required" },
        { status: 400 }
      )
    }

    const lockoutStatus = await getOtpLockoutStatus(userEmail, "admin")
    if (lockoutStatus.locked) {
      return NextResponse.json(
        {
          error: "Too many attempts. Please try again later.",
          lockedUntil: lockoutStatus.lockedUntil,
          attemptsRemaining: lockoutStatus.attemptsRemaining,
        },
        { status: 429 }
      )
    }

    // Verify OTP
    const isValid = await verifyAdminOTP(userEmail, otp)

    if (!isValid) {
      const failedStatus = await recordFailedOtpAttempt(userEmail, "admin")
      return NextResponse.json(
        {
          error: "Invalid or expired OTP",
          lockedUntil: failedStatus.lockedUntil,
          attemptsRemaining: failedStatus.attemptsRemaining,
        },
        { status: failedStatus.locked ? 429 : 400 }
      )
    }

    await clearOtpLockout(userEmail, "admin")

    await resetRateLimit(userEmail, "admin-otp").catch(() => { })

    // OTP verified successfully
    // Note: Session update is handled on the client side after this response
    return NextResponse.json({
      success: true,
      message: "OTP verified successfully",
    })
  } catch (error) {
    console.error("Error verifying admin OTP:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
