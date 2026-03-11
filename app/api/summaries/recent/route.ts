import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"

export async function GET() {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const db = getFirestoreClient()

    // Fetch all notes to check if they exist
    const notesSnapshot = await db
      .collection("notes")
      .where("userId", "==", session.user.id)
      .get()

    const existingNoteIds = new Set(
      notesSnapshot.docs.map((doc) => doc.data().id)
    )

    const snapshot = await db
      .collection("summaries")
      .where("userId", "==", session.user.id)
      .get()

    const summaries = snapshot.docs
      .map((doc) => {
        const data = doc.data()
        const noteDoc = notesSnapshot.docs.find(d => d.data().id === data.noteId)
        const noteData = noteDoc?.data()

        return {
          id: doc.id,
          noteId: data.noteId,
          noteTitle: noteData?.title || "Untitled Note",
          noteCategory: noteData?.category || "Uncategorized",
          noteCategories: noteData?.categories || [],
          summary: data.summary,
          style: data.style,
          lengthLabel: data.lengthLabel,
          createdAt: data.createdAt?.toDate()?.toISOString() || new Date().toISOString(),
        }
      })
      .filter((summary) => existingNoteIds.has(summary.noteId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5)

    return NextResponse.json({ summaries })
  } catch (error) {
    console.error("Error fetching recent summaries:", error)
    return NextResponse.json(
      { error: "Failed to fetch summaries" },
      { status: 500 },
    )
  }
}
