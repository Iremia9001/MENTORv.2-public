import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"

/** GET: Fetch current user's quiz results for insights/trends (createdAt, score, noteId). */
export async function GET(request: Request) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }
    const db = getFirestoreClient()

    // Check if requesting a specific result by ID (for review)
    const { searchParams } = new URL(request.url)
    const resultId = searchParams.get("resultId")

    if (resultId) {
      // Fetch single result with full question data for review
      const doc = await db.collection("quizResults").doc(resultId).get()
      if (!doc.exists) {
        return NextResponse.json({ error: "Result not found" }, { status: 404 })
      }
      const d = doc.data()
      const createdAt = d?.createdAt?.toDate?.()
      return NextResponse.json({
        result: {
          id: doc.id,
          quizId: d?.quizId,
          noteId: d?.noteId,
          noteTitle: d?.noteTitle,
          noteCategories: d?.noteCategories,
          createdAt: createdAt ? createdAt.toISOString() : null,
          score: d?.score ?? 0,
          correctAnswers: d?.correctAnswers,
          incorrectAnswers: d?.incorrectAnswers,
          totalQuestions: d?.totalQuestions,
          difficulty: d?.difficulty,
          quizTypes: d?.quizTypes,
          userAnswers: d?.userAnswers || {},
          questions: d?.questions || [],
          completionTimeSeconds: d?.completionTimeSeconds,
        },
      })
    }

    // Fetch all results (for insights/trends)
    const snapshot = await db
      .collection("quizResults")
      .where("userId", "==", session.user.id)
      .get()
    const results = snapshot.docs
      .map((doc) => {
        const d = doc.data()
        const createdAt = d.createdAt?.toDate?.()
        return {
          id: doc.id,
          quizId: d.quizId,
          createdAt: createdAt ? createdAt.toISOString() : null,
          score: d.score ?? 0,
          noteId: d.noteId,
          noteTitle: d.noteTitle,
          noteCategories: d.noteCategories || ["Uncategorized"],
          correctAnswers: d.correctAnswers,
          incorrectAnswers: d.incorrectAnswers,
          totalQuestions: d.totalQuestions,
        }
      })
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
    return NextResponse.json({ results })
  } catch (error) {
    console.error("Error fetching quiz results:", error)
    return NextResponse.json(
      { error: "Failed to fetch quiz results" },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const body = await request.json()
    const {
      quizId,
      noteId,
      noteTitle,
      noteCategories,
      score,
      correctAnswers,
      incorrectAnswers,
      totalQuestions,
      difficulty,
      quizTypes,
      userAnswers,
      questions,
      completionTimeSeconds,
    } = body

    if (!quizId || score == null) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }

    const db = getFirestoreClient()

    const normalizedNoteId = noteId != null ? String(noteId) : null

    // Save quiz result with per-question data and metadata snapshot
    const docRef = await db.collection("quizResults").add({
      userId: session.user.id,
      quizId,
      noteId: normalizedNoteId,
      noteTitle: noteTitle || "Untitled Note",
      noteCategories: noteCategories || ["Uncategorized"],
      score,
      correctAnswers,
      incorrectAnswers,
      totalQuestions,
      difficulty,
      quizTypes,
      userAnswers: userAnswers || {}, // Record<number, number | string> - question index to user answer
      questions: questions || [], // Array of question objects for review
      completionTimeSeconds,
      createdAt: new Date(),
    })

    return NextResponse.json({ success: true, resultId: docRef.id })
  } catch (error) {
    console.error("Error saving quiz result:", error)
    return NextResponse.json(
      { error: "Failed to save quiz result" },
      { status: 500 },
    )
  }
}
