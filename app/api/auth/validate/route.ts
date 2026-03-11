import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"

/**
 * Internal endpoint used by middleware to verify session validity
 * without triggering a full Auth.js flow.
 */
export async function GET() {
    try {
        const session = await auth()

        if (!session) {
            return NextResponse.json({ authenticated: false }, { status: 401 })
        }

        return NextResponse.json({
            authenticated: true,
            user: {
                email: session.user?.email,
                role: (session.user as any)?.role
            }
        }, { status: 200 })
    } catch (error) {
        console.error("[auth][validate] error:", error)
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 })
    }
}
