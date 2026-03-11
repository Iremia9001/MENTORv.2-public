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

    // Fetch quiz results for each quiz
    const quizResults = await db
      .collection("quizResults")
      .where("userId", "==", session.user.id)
      .get()

    // Map quiz results by quizId
    const resultsMap = new Map()
    quizResults.docs.forEach((doc) => {
      const data = doc.data()
      const quizId = data.quizId
      const existing = resultsMap.get(quizId)

      // Keep the most recent result for each quiz
      if (!existing || data.createdAt?.toDate() > existing.createdAt) {
        resultsMap.set(quizId, {
          resultId: doc.id,
          score: data.score,
          correctAnswers: data.correctAnswers,
          incorrectAnswers: data.incorrectAnswers,
          totalQuestions: data.totalQuestions,
          difficulty: data.difficulty,
          createdAt: data.createdAt?.toDate(),
        })
      }
    })

    const quizzes = snapshot.docs
      .map((doc) => {
        const data = doc.data()
        const result = resultsMap.get(doc.id)
        const noteId = data.noteId != null ? String(data.noteId) : ""
        const noteDoc = notesSnapshot.docs.find(d => String(d.data().id) === noteId)
        const noteData = noteDoc?.data()

        return {
          id: doc.id,
          noteId,
          noteTitle: noteData?.title || result?.noteTitle || "Untitled Note",
          noteCategory: noteData?.category || (result?.noteCategories && result.noteCategories[0]) || "Uncategorized",
          noteCategories: noteData?.categories || result?.noteCategories || [],
          quizType: data.quizType,
          quizTypes: data.quizTypes || [data.quizType],
          numQuestions: data.numQuestions,
          difficulty: data.difficulty || result?.difficulty || "medium",
          score: result?.score,
          correctAnswers: result?.correctAnswers,
          incorrectAnswers: result?.incorrectAnswers,
          totalQuestions: result?.totalQuestions,
          resultId: result?.resultId,
          createdAt: data.createdAt?.toDate()?.toISOString() || new Date().toISOString(),
        }
      })
      .filter((quiz) => quiz.noteId && (existingNoteIds.has(quiz.noteId) || quiz.score != null))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5)

    return NextResponse.json({ quizzes })
  } catch (error) {
    console.error("Error fetching recent quizzes:", error)
    return NextResponse.json(
      { error: "Failed to fetch quizzes" },
      { status: 500 },
    )
  }
}
