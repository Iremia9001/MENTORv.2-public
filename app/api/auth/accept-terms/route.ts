import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { updateUser, createActivityLog } from "@/lib/auth/firestore"

export async function POST(request: NextRequest) {
    try {
        const session = await auth()

        if (!session || !session.user || !session.user.id) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            )
        }

        const userId = session.user.id
        const userEmail = session.user.email

        // Update the user document to indicate they accepted the ToS
        await updateUser(userId, {
            tosAccepted: true,
            tosAcceptedAt: new Date().toISOString(),
        })

        // Log the action
        await createActivityLog({
            type: "user_activated", // Nearest standard activity type, or we could add "tos_accepted"
            description: `Terms of Service accepted by user: ${userEmail}`,
            userId,
            userEmail,
            performedBy: userEmail || "unknown",
            performedByName: session.user.name || null,
            metadata: { action: "tos_accepted" },
        }).catch(() => {
            // Silently fail - logging shouldn't break the actual acceptance
        })

        return NextResponse.json({ success: true, message: "Terms accepted successfully." })
    } catch (error) {
        if (process.env.NODE_ENV === "development") {
            console.error("Failed to accept terms:", error)
        }
        return NextResponse.json(
            { error: "Failed to save preferences" },
            { status: 500 }
        )
    }
}
