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

    const quizResults = await db
      .collection("quizResults")
      .where("userId", "==", session.user.id)
      .get()

    type ResultSummary = {
      resultId: string
      score: number
      correctAnswers: number
      incorrectAnswers: number
      totalQuestions: number
      createdAt: Date
    }

    const resultsMap = new Map<
      string,
      {
        latest: ResultSummary | null
        attempts: ResultSummary[]
      }
    >()

    quizResults.docs.forEach((doc) => {
      const data = doc.data()
      const quizId = data.quizId as string | undefined
      if (!quizId) return

      const createdAt = data.createdAt?.toDate?.() || new Date(0)
      const summary: ResultSummary = {
        resultId: doc.id,
        score: data.score ?? 0,
        correctAnswers: data.correctAnswers ?? 0,
        incorrectAnswers: data.incorrectAnswers ?? 0,
        totalQuestions: data.totalQuestions ?? 0,
        createdAt,
      }

      const existing = resultsMap.get(quizId) ?? { latest: null, attempts: [] }
      existing.attempts.push(summary)

      if (!existing.latest || createdAt > existing.latest.createdAt) {
        existing.latest = summary
      }

      resultsMap.set(quizId, existing)
    })

    const aiQuizIds = new Set(snapshot.docs.map((d) => d.id))

    const aiQuizzes = snapshot.docs
      .map((doc) => {
        const data = doc.data()
        const resultGroup = resultsMap.get(doc.id)
        const latest = resultGroup?.latest
        const noteId = data.noteId != null ? String(data.noteId) : ""

        const attempts = resultGroup?.attempts
          .slice()
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((attempt) => ({
            id: attempt.resultId,
            score: attempt.score,
            correctAnswers: attempt.correctAnswers,
            incorrectAnswers: attempt.incorrectAnswers,
            totalQuestions: attempt.totalQuestions,
            createdAt: attempt.createdAt.toISOString(),
          })) ?? []

        return {
          id: doc.id,
          noteId,
          quizType: data.quizType,
          quizTypes: data.quizTypes || [data.quizType],
          numQuestions: data.numQuestions,
          difficulty: (data.difficulty as "easy" | "medium" | "hard") || "medium",
          score: latest?.score,
          correctAnswers: latest?.correctAnswers,
          incorrectAnswers: latest?.incorrectAnswers,
          totalQuestions: latest?.totalQuestions,
          resultId: latest?.resultId,
          attempts,
          createdAt: data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString(),
          source: "ai" as const,
        }
      })
      .filter((quiz) => quiz.noteId && existingNoteIds.has(quiz.noteId))
      .filter((quiz) => quiz.attempts.length > 0)

    const customQuizzesRef = db.collection("users").doc(session.user.id).collection("customQuizzes")
    const customHistoryItems: Array<{
      id: string
      noteId: string
      title: string
      quizType: string
      quizTypes: string[]
      numQuestions: number
      difficulty: "easy" | "medium" | "hard" | "n/a"
      score?: number
      correctAnswers?: number
      incorrectAnswers?: number
      totalQuestions?: number
      resultId?: string
      attempts: { id: string; score: number; correctAnswers: number; incorrectAnswers: number; totalQuestions: number; createdAt: string }[]
      createdAt: string
      source: "custom"
    }> = []

    for (const quizId of resultsMap.keys()) {
      if (aiQuizIds.has(quizId)) continue
      const resultGroup = resultsMap.get(quizId)!
      const latest = resultGroup.latest
      const quizDoc = await customQuizzesRef.doc(quizId).get()
      if (!quizDoc.exists) continue
      const data = quizDoc.data() as Record<string, unknown>
      const questions = (data.questions as Array<{ type?: string }>) || []
      const types = Array.from(new Set(questions.map((q) => (q.type === "true-false" || q.type === "identification" ? q.type : "multiple-choice"))))
      const quizTypes = types.length > 0 ? types : ["multiple-choice"]
      const quizType = quizTypes.length === 1 ? quizTypes[0] : "mixed"
      const attempts = resultGroup.attempts
        .slice()
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((attempt) => ({
          id: attempt.resultId,
          score: attempt.score,
          correctAnswers: attempt.correctAnswers,
          incorrectAnswers: attempt.incorrectAnswers,
          totalQuestions: attempt.totalQuestions,
          createdAt: attempt.createdAt.toISOString(),
        }))
      const createdAt = data.createdAt && typeof data.createdAt === "object" && "toDate" in data.createdAt
        ? (data.createdAt as { toDate(): Date }).toDate().toISOString()
        : new Date().toISOString()
      customHistoryItems.push({
        id: quizId,
        noteId: "",
        title: (data.title as string) || "Untitled Quiz",
        quizType,
        quizTypes,
        numQuestions: questions.length,
        difficulty: (data.difficulty as "easy" | "medium" | "hard" | "n/a") || "medium",
        score: latest?.score,
        correctAnswers: latest?.correctAnswers,
        incorrectAnswers: latest?.incorrectAnswers,
        totalQuestions: latest?.totalQuestions,
        resultId: latest?.resultId,
        attempts,
        createdAt,
        source: "custom",
      })
    }

    const quizzes = [...aiQuizzes, ...customHistoryItems].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )

    return NextResponse.json({ quizzes })
  } catch (error) {
    console.error("Error fetching quiz history:", error)
    return NextResponse.json(
      { error: "Failed to fetch quizzes" },
      { status: 500 },
    )
  }
}
