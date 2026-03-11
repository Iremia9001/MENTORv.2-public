import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getRateLimitStatus } from "@/lib/auth/rate-limit"
import { getClientIp, getDeviceKey } from "@/lib/auth/client-identity"
import { isLoginBlockedByIpOrDevice } from "@/lib/auth/firestore"

export async function GET(request: NextRequest) {
    try {
        const session = await auth()

        if (!session?.user?.email) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
        }

        const email = session.user.email
        const ip = getClientIp(request)
        const deviceKey = getDeviceKey(request)

        // 1. Check Lockout (IP/Device)
        const lockoutStatus = await isLoginBlockedByIpOrDevice(ip, deviceKey)

        // 2. Check rate limit status for admin-otp
        const status = await getRateLimitStatus(email, {
            keyPrefix: "admin-otp",
            windowMs: 10 * 60 * 1000,
            maxRequests: 3,
        })

        const now = Date.now()
        const isRateLimited = status.remaining === 0 && status.resetTime !== null && status.resetTime.getTime() > now

        return NextResponse.json({
            // Lockout info
            isLocked: lockoutStatus.locked,
            lockedUntil: lockoutStatus.lockedUntil?.toISOString() ?? null,
            failedAttempts: lockoutStatus.failedAttempts,

            // Rate limit info
            isRateLimited,
            resetTime: status.resetTime?.toISOString() ?? null,
            remaining: status.remaining,
        })
    } catch (error) {
        console.error("Admin OTP status error:", error)
        return NextResponse.json({ error: "Unable to check status" }, { status: 500 })
    }
}
