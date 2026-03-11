import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"

/**
 * GET /api/ai/quizzes/list
 * Returns all AI-generated quizzes for the current user (from quizzes collection).
 * Used to merge with custom quizzes in the Created tab.
 */
export async function GET() {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const db = getFirestoreClient()

    const notesSnapshot = await db
      .collection("notes")
      .where("userId", "==", session.user.id)
      .get()

    const existingNoteIds = new Set<string>()
    notesSnapshot.docs.forEach((doc) => {
      const data = doc.data()
      if (data.deleted) return
      if (data.id != null) {
        existingNoteIds.add(String(data.id))
      }
    })

    const snapshot = await db
      .collection("quizzes")
      .where("userId", "==", session.user.id)
      .get()

    const quizzes = snapshot.docs
      .map((doc) => {
        const data = doc.data()
        const noteId = data.noteId != null ? String(data.noteId) : ""
        return {
          id: doc.id,
          noteId,
          title: data.title ?? null,
          quizType: data.quizType || "multiple-choice",
          quizTypes: data.quizTypes || [data.quizType || "multiple-choice"],
          numQuestions: data.numQuestions ?? 0,
          difficulty: (data.difficulty as "easy" | "medium" | "hard") || "medium",
          createdAt: data.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
          source: "ai" as const,
        }
      })
      .filter((q) => q.noteId && existingNoteIds.has(q.noteId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    return NextResponse.json({ quizzes })
  } catch (error) {
    console.error("[GET /api/ai/quizzes/list]", error)
    return NextResponse.json({ error: "Failed to fetch quizzes" }, { status: 500 })
  }
}
