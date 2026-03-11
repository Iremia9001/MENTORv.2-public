import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient, getUserByEmail } from "@/lib/auth/firestore"
import { sanitizeEmail } from "@/lib/email-security"
import { sendDeletionOtpEmail } from "@/lib/auth/email"

const VERIFICATION_COLLECTION = "verificationTokens"

async function verifyTurnstileToken(token: string): Promise<boolean> {
    const secretKey = process.env.TURNSTILE_SECRET_KEY
    if (!secretKey) {
        if (process.env.NODE_ENV === "development") {
            console.warn("Turnstile secret key missing, bypassing verification in development")
            return true
        }
        return false
    }

    try {
        const formData = new URLSearchParams()
        formData.append("secret", secretKey)
        formData.append("response", token)

        const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
            method: "POST",
            body: formData,
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
            },
        })

        const data = await response.json()
        return data.success
    } catch (error) {
        console.error("Turnstile verification error:", error)
        return false
    }
}

export async function POST(request: NextRequest) {
    try {
        const session = await auth()
        if (!session?.user?.email) {
            return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
        }

        const body = await request.json()
        const { turnstileToken } = body as { turnstileToken?: string }

        const isDevelopment = process.env.NODE_ENV === "development"
        if (!turnstileToken && !isDevelopment) {
            return NextResponse.json({ error: "Turnstile token is required" }, { status: 400 })
        }

        if (turnstileToken && !isDevelopment) {
            const isTurnstileValid = await verifyTurnstileToken(turnstileToken)
            if (!isTurnstileValid) {
                return NextResponse.json({ error: "Invalid Turnstile token" }, { status: 400 })
            }
        }

        const sanitizedEmail = sanitizeEmail(session.user.email)
        const user = await getUserByEmail(sanitizedEmail)

        if (!user) {
            return NextResponse.json({ error: "User not found" }, { status: 404 })
        }

        const db = getFirestoreClient()

        // --- Rate Limiting Logic ---
        const now = new Date()
        const cutoffDate = new Date(now.getTime() - 60 * 60 * 1000) // 1 hour ago

        const tokensSnapshot = await db
            .collection(VERIFICATION_COLLECTION)
            .where("identifier", "==", sanitizedEmail)
            .where("type", "==", "delete-account")
            .get()

        const recentTokens = tokensSnapshot.docs
            .map(doc => doc.data())
            .filter(data => {
                if (!data.createdAt) return false
                const docDate = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt)
                return docDate > cutoffDate
            })
            .sort((a, b) => {
                const dateA = a.createdAt.toDate ? a.createdAt.toDate() : new Date(a.createdAt)
                const dateB = b.createdAt.toDate ? b.createdAt.toDate() : new Date(b.createdAt)
                return dateB.getTime() - dateA.getTime()
            })

        // Limit to 5 requests per hour overall
        if (recentTokens.length >= 5) {
            return NextResponse.json(
                { error: "Too many delete-account OTP requests. Please try again in an hour." },
                { status: 429 }
            )
        }

        // Must wait at least 60 seconds between resends
        if (recentTokens.length > 0) {
            const mostRecentTokenData = recentTokens[0]
            if (mostRecentTokenData && mostRecentTokenData.createdAt) {
                let mostRecentDate: Date
                if (mostRecentTokenData.createdAt.toDate) {
                    mostRecentDate = mostRecentTokenData.createdAt.toDate()
                } else if (typeof mostRecentTokenData.createdAt === "string") {
                    mostRecentDate = new Date(mostRecentTokenData.createdAt)
                } else {
                    mostRecentDate = new Date()
                }

                const waitSeconds = 60
                const elapsedSeconds = (now.getTime() - mostRecentDate.getTime()) / 1000

                if (elapsedSeconds < waitSeconds) {
                    const secondsLeft = Math.ceil(waitSeconds - elapsedSeconds)
                    return NextResponse.json(
                        { error: `Please wait ${secondsLeft} seconds before requesting another code.` },
                        { status: 429 }
                    )
                }
            }
        }

        // --- OTP Generation ---
        const otp = Math.floor(100000 + Math.random() * 900000).toString()
        const expires = new Date(Date.now() + 10 * 60 * 1000) // 10 minutes

        // Store in verified collection
        await db.collection(VERIFICATION_COLLECTION).add({
            identifier: sanitizedEmail,
            token: otp,
            type: "delete-account",
            expires: expires,
            createdAt: now,
        })

        // --- Send Email ---
        await sendDeletionOtpEmail(sanitizedEmail, otp)

        return NextResponse.json({ success: true })
    } catch (error) {
        if (process.env.NODE_ENV === "development") {
            console.error("Error creating deletion OTP:", error)
        }
        return NextResponse.json({ error: "Failed to create deletion OTP" }, { status: 500 })
    }
}
