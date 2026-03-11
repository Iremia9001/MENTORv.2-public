import { NextRequest, NextResponse } from "next/server"
import { createHash } from "crypto"
import { comparePassword } from "@/lib/auth/password"
import { sanitizeEmail } from "@/lib/email-security"
import { sanitizePassword } from "@/lib/password-security"
import {
  clearFailedLoginAttemptsByIpAndDevice,
  createLoginOTP,
  getUserByEmail,
  isTrustedLoginDevice,
  isLoginBlockedByIpOrDevice,
  recordFailedLoginAttemptByIpAndDevice,
} from "@/lib/auth/firestore"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { verifyTurnstileToken, isTurnstileSoftFailure } from "@/lib/auth/turnstile"
import { sendLoginOTPEmail } from "@/lib/auth/email"
import { isSuperadminEmail, validateSuperadminCredentials } from "@/lib/auth/superadmin"

export async function POST(request: NextRequest) {
  try {
    const MAX_ATTEMPTS = 6
    const body = await request.json()
    const { email, password, turnstileToken, isResend } = body

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 })
    }

    const sanitizedEmail = sanitizeEmail(String(email))
    const sanitizedPassword = sanitizePassword(String(password))

    if (!sanitizedEmail || !sanitizedPassword) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 })
    }

    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || request.headers.get("x-real-ip")
      || "unknown"
    const userAgent = request.headers.get("user-agent") || "unknown"
    const deviceKey = createHash("sha256").update(`${ipAddress}|${userAgent}`).digest("hex")

    // Check for superadmin FIRST (env-based failsafe account)
    // Superadmin bypasses rate limiting and lockout — it's an emergency access mechanism
    if (isSuperadminEmail(sanitizedEmail)) {
      const isSuperadmin = await validateSuperadminCredentials(sanitizedEmail, sanitizedPassword)
      if (isSuperadmin) {
        await clearFailedLoginAttemptsByIpAndDevice(ipAddress, deviceKey)
        return NextResponse.json({ otpRequired: false })
      }
      // Wrong password for superadmin email — fall through to regular auth with rate limiting
    }

    const ipThrottle = await checkRateLimit(ipAddress, {
      keyPrefix: "login-attempt-ip",
      windowMs: 10 * 60 * 1000,
      maxRequests: 30,
    })

    if (!ipThrottle.allowed) {
      return NextResponse.json(
        {
          error: "Too many attempts. Please try again later.",
          resetTime: ipThrottle.resetTime.toISOString(),
        },
        { status: 429 }
      )
    }

    const deviceThrottle = await checkRateLimit(deviceKey, {
      keyPrefix: "login-attempt-device",
      windowMs: 10 * 60 * 1000,
      maxRequests: 15,
    })

    if (!deviceThrottle.allowed) {
      return NextResponse.json(
        {
          error: "Too many attempts. Please try again later.",
          resetTime: deviceThrottle.resetTime.toISOString(),
        },
        { status: 429 }
      )
    }

    const lockoutStatus = await isLoginBlockedByIpOrDevice(ipAddress, deviceKey)
    if (lockoutStatus.locked) {
      const lockedUntil = lockoutStatus.lockedUntil
      const lockoutSeconds = lockedUntil
        ? Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 1000))
        : 0
      return NextResponse.json(
        {
          error: "Too many failed attempts. Please try again later.",
          lockoutSeconds,
          lockedUntil: lockedUntil?.toISOString() ?? null,
          failedAttempts: lockoutStatus.failedAttempts,
        },
        { status: 423 }
      )
    }

    const rawTurnstileToken = typeof turnstileToken === "string" ? turnstileToken : ""
    const safeTurnstileToken = rawTurnstileToken && rawTurnstileToken !== "null" && rawTurnstileToken !== "undefined"
      ? rawTurnstileToken
      : ""

    const needsTurnstile = Boolean(isResend) || lockoutStatus.failedAttempts > 0

    const turnstileConfigured = Boolean(process.env.TURNSTILE_SECRET_KEY)
    if (needsTurnstile && turnstileConfigured) {
      if (!safeTurnstileToken) {
        return NextResponse.json({ error: "Verification is required." }, { status: 400 })
      }

      const verifyResult = await verifyTurnstileToken(safeTurnstileToken)
      if (!verifyResult.ok && !isTurnstileSoftFailure(verifyResult)) {
        return NextResponse.json({ error: "Verification failed. Please try again." }, { status: 400 })
      }
    }

    const user = await getUserByEmail(sanitizedEmail)
    if (!user || !user.passwordHash) {
      const failedAttempt = await recordFailedLoginAttemptByIpAndDevice(ipAddress, deviceKey)
      if (failedAttempt.isNowLocked) {
        const lockoutSeconds = failedAttempt.lockedUntil
          ? Math.max(1, Math.ceil((failedAttempt.lockedUntil.getTime() - Date.now()) / 1000))
          : 0
        return NextResponse.json(
          {
            error: "Too many failed attempts. Please try again later.",
            lockoutSeconds,
            lockedUntil: failedAttempt.lockedUntil?.toISOString() ?? null,
            failedAttempts: failedAttempt.failedAttempts,
          },
          { status: 423 }
        )
      }
      return NextResponse.json(
        {
          error: "Invalid credentials",
          attemptsRemaining: Math.max(0, MAX_ATTEMPTS - failedAttempt.failedAttempts),
          failedAttempts: failedAttempt.failedAttempts,
        },
        { status: 401 }
      )
    }

    const isValidPassword = await comparePassword(sanitizedPassword, user.passwordHash)
    if (!isValidPassword) {
      const failedAttempt = await recordFailedLoginAttemptByIpAndDevice(ipAddress, deviceKey)
      if (failedAttempt.isNowLocked) {
        const lockoutSeconds = failedAttempt.lockedUntil
          ? Math.max(1, Math.ceil((failedAttempt.lockedUntil.getTime() - Date.now()) / 1000))
          : 0
        return NextResponse.json(
          {
            error: "Too many failed attempts. Please try again later.",
            lockoutSeconds,
            lockedUntil: failedAttempt.lockedUntil?.toISOString() ?? null,
            failedAttempts: failedAttempt.failedAttempts,
          },
          { status: 423 }
        )
      }
      return NextResponse.json(
        {
          error: "Invalid credentials",
          attemptsRemaining: Math.max(0, MAX_ATTEMPTS - failedAttempt.failedAttempts),
          failedAttempts: failedAttempt.failedAttempts,
        },
        { status: 401 }
      )
    }

    await clearFailedLoginAttemptsByIpAndDevice(ipAddress, deviceKey)

    if (!user.otpEnabled) {
      return NextResponse.json({ otpRequired: false })
    }

    const trustToken = request.cookies.get("mentor_login_trust")?.value || ""
    if (trustToken) {
      const trusted = await isTrustedLoginDevice(sanitizedEmail, trustToken, userAgent)
      if (trusted) {
        return NextResponse.json({ otpRequired: false, trustedDevice: true })
      }
    }

    const ipRateLimit = await checkRateLimit(ipAddress, {
      keyPrefix: "login-otp-ip",
      windowMs: 60 * 1000,
      maxRequests: 10,
    })

    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        {
          error: "Too many requests. Please try again later.",
          resetTime: ipRateLimit.resetTime.toISOString(),
        },
        { status: 429 }
      )
    }

    const rateLimitResult = await checkRateLimit(sanitizedEmail, {
      keyPrefix: "login-otp",
      windowMs: 60 * 1000,
      maxRequests: 3,
    })

    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        {
          error: "Too many requests. Please try again later.",
          resetTime: rateLimitResult.resetTime.toISOString(),
        },
        { status: 429 }
      )
    }

    const otp = await createLoginOTP(sanitizedEmail)
    await sendLoginOTPEmail(sanitizedEmail, otp)

    return NextResponse.json({ otpRequired: true })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Login OTP error:", error)
    }
    return NextResponse.json({ error: "Failed to send verification code" }, { status: 500 })
  }
}
