import { NextRequest, NextResponse } from "next/server"
import { getRateLimitStatus } from "@/lib/auth/rate-limit"
import { getClientIp, getDeviceKey } from "@/lib/auth/client-identity"
import { sanitizeEmail } from "@/lib/email-security"
import { isLoginBlockedByIpOrDevice } from "@/lib/auth/firestore"

export async function POST(request: NextRequest) {
    try {
        const body = await request.json()
        const { email } = body

        if (!email) {
            return NextResponse.json({ error: "Email is required" }, { status: 400 })
        }

        const sanitizedEmail = sanitizeEmail(String(email))
        if (!sanitizedEmail) {
            return NextResponse.json({ error: "Invalid email" }, { status: 400 })
        }

        const ip = getClientIp(request)
        const deviceKey = getDeviceKey(request)

        // 1. Check Lockout (IP/Device)
        const lockoutStatus = await isLoginBlockedByIpOrDevice(ip, deviceKey)

        // 2. Check IP rate limit for OTP resend
        const ipStatus = await getRateLimitStatus(ip, {
            keyPrefix: "login-otp-ip",
            windowMs: 60 * 1000,
            maxRequests: 10,
        })

        // 3. Check Email rate limit for OTP resend
        const emailStatus = await getRateLimitStatus(sanitizedEmail, {
            keyPrefix: "login-otp",
            windowMs: 60 * 1000,
            maxRequests: 3,
        })

        const now = Date.now()

        // Determine the most restrictive reset time for rate limiting
        let rateLimitResetTime: Date | null = null
        if (ipStatus.remaining === 0 && ipStatus.resetTime) {
            rateLimitResetTime = ipStatus.resetTime
        }
        if (emailStatus.remaining === 0 && emailStatus.resetTime) {
            if (!rateLimitResetTime || emailStatus.resetTime > rateLimitResetTime) {
                rateLimitResetTime = emailStatus.resetTime
            }
        }

        return NextResponse.json({
            // Lockout info
            isLocked: lockoutStatus.locked,
            lockedUntil: lockoutStatus.lockedUntil?.toISOString() ?? null,
            failedAttempts: lockoutStatus.failedAttempts,

            // Rate limit info
            isRateLimited: rateLimitResetTime !== null && rateLimitResetTime.getTime() > now,
            resetTime: rateLimitResetTime?.toISOString() ?? null,
            remaining: Math.min(ipStatus.remaining, emailStatus.remaining),
        })
    } catch (error) {
        console.error("Login OTP status error:", error)
        return NextResponse.json({ error: "Unable to check status" }, { status: 500 })
    }
}
