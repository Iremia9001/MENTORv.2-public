import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"
import { FieldValue } from "firebase-admin/firestore"

export async function POST(request: NextRequest) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
        }

        const { noteId, url } = await request.json()

        if (!noteId || !url) {
            return NextResponse.json({ error: "Note ID and URL are required" }, { status: 400 })
        }

        const db = getFirestoreClient()

        // Find the note
        const noteSnapshot = await db.collection("notes")
            .where("userId", "==", session.user.id)
            .where("id", "==", Number(noteId))
            .limit(1)
            .get()

        if (noteSnapshot.empty) {
            return NextResponse.json({ error: "Note not found" }, { status: 404 })
        }

        const noteDoc = noteSnapshot.docs[0]
        const data = noteDoc.data()
        const currentReferences = data.references || []

        // Remove the reference with the matching URL
        const newReferences = currentReferences.filter((ref: any) => ref.url !== url)

        if (newReferences.length === currentReferences.length) {
            return NextResponse.json({ message: "Resource was not linked to this note" })
        }

        await noteDoc.ref.update({
            references: newReferences
        })

        return NextResponse.json({ success: true, message: "Resource unlinked successfully" })
    } catch (error) {
        console.error("Unlink Resource Error:", error)
        return NextResponse.json({ error: "Failed to unlink resource" }, { status: 500 })
    }
}
