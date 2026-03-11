import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"

export async function POST(request: NextRequest) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
        }

        const { noteId, resource } = await request.json()

        if (!noteId || !resource || !resource.url) {
            return NextResponse.json({ error: "Note ID and Resource data are required" }, { status: 400 })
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
        const currentReferences = noteDoc.data().references || []

        // Check if already linked
        if (currentReferences.some((ref: any) => ref.url === resource.url)) {
            return NextResponse.json({ message: "Resource already linked to this note" })
        }

        // Append reference
        await noteDoc.ref.update({
            references: [...currentReferences, {
                title: resource.title,
                url: resource.url,
                icon: resource.icon || "FileText"
            }]
        })

        return NextResponse.json({ message: "Linked to note successfully" })
    } catch (error) {
        console.error("Link Resource Error:", error)
        return NextResponse.json({ error: "Failed to link resource" }, { status: 500 })
    }
}
