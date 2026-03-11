import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"

export async function POST(request: Request) {
    try {
        const session = await auth()

        if (!session?.user?.id) {
            return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
        }

        const { ids } = await request.json()
        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            return NextResponse.json({ error: "Missing or invalid summary IDs" }, { status: 400 })
        }

        const db = getFirestoreClient()
        const batch = db.batch()

        // Firestore allows max 500 operations per batch
        const limitedIds = ids.slice(0, 500)

        for (const id of limitedIds) {
            const docRef = db.collection("summaries").doc(id)
            batch.delete(docRef)
        }

        await batch.commit()

        return NextResponse.json({ success: true, count: limitedIds.length })
    } catch (error) {
        console.error("Error bulk deleting summaries:", error)
        return NextResponse.json({ error: "Failed to delete summaries" }, { status: 500 })
    }
}
