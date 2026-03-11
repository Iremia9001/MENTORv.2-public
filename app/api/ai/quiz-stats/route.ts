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

    // Fetch all quiz results for the user
    const quizResultsSnapshot = await db
      .collection("quizResults")
      .where("userId", "==", session.user.id)
      .get()

    // Fetch all notes to map categories
    const notesSnapshot = await db
      .collection("notes")
      .where("userId", "==", session.user.id)
      .get()

    const notesMap = new Map<string, { categories: string[]; title: string }>()
    notesSnapshot.docs.forEach((doc) => {
      const data = doc.data()
      if (data.id == null) return

      // Collect all categories (primary + others)
      const categories = [data.category || "Uncategorized"]
      if (Array.isArray(data.categories)) {
        data.categories.forEach(cat => {
          if (cat && !categories.includes(cat)) {
            categories.push(cat)
          }
        })
      }

      notesMap.set(String(data.id), {
        categories,
        title: data.title,
      })
    })

    if (quizResultsSnapshot.empty) {
      return NextResponse.json({
        totalQuizzes: 0,
        averageScore: 0,
        totalQuestions: 0,
        correctAnswers: 0,
        incorrectAnswers: 0,
        categoryPerformance: [],
      })
    }

    let totalScore = 0
    let totalQuestions = 0
    let correctAnswers = 0
    let incorrectAnswers = 0
    const categoryStats = new Map<string, { totalScore: number; quizCount: number; totalQuestions: number }>()

    quizResultsSnapshot.docs.forEach((doc) => {
      const data = doc.data()
      const score = data.score || 0
      const correct = data.correctAnswers || 0
      const incorrect = data.incorrectAnswers || 0
      const questions = data.totalQuestions || 0
      const noteId = data.noteId

      totalScore += score
      totalQuestions += questions
      correctAnswers += correct
      incorrectAnswers += incorrect

      // Get categories from note, or fallback to snapshotted categories
      const note = noteId != null ? notesMap.get(String(noteId)) : undefined
      const categories = note?.categories || data.noteCategories || ["Uncategorized"]

      categories.forEach((category: string) => {
        if (!categoryStats.has(category)) {
          categoryStats.set(category, { totalScore: 0, quizCount: 0, totalQuestions: 0 })
        }

        const stats = categoryStats.get(category)!
        stats.totalScore += score
        stats.quizCount += 1
        stats.totalQuestions += questions
      })
    })

    const totalQuizzes = quizResultsSnapshot.size
    const averageScore = totalQuizzes > 0 ? Math.round(totalScore / totalQuizzes) : 0

    // Category performance with color mapping
    const colorMap: Record<string, string> = {
      mathematics: "bg-blue-500",
      "computer science": "bg-green-500",
      chemistry: "bg-purple-500",
      literature: "bg-pink-500",
      history: "bg-orange-500",
      physics: "bg-indigo-500",
      biology: "bg-emerald-500",
      economics: "bg-amber-500",
    }

    const categoryPerformance = Array.from(categoryStats.entries()).map(([category, stats]) => ({
      category,
      quizzes: stats.quizCount,
      avgScore: Math.round(stats.totalScore / stats.quizCount),
      color: colorMap[category.toLowerCase()] || "bg-gray-500",
    }))
      .sort((a, b) => b.avgScore - a.avgScore) // Sort by score descending

    // Find strongest and weakest categories
    const strongestCategory = categoryPerformance.length > 0
      ? categoryPerformance[0].category
      : "N/A"
    const weakestCategory = categoryPerformance.length > 0
      ? categoryPerformance[categoryPerformance.length - 1].category
      : "N/A"

    return NextResponse.json({
      totalQuizzes,
      averageScore,
      totalQuestions,
      correctAnswers,
      incorrectAnswers,
      strongestCategory,
      weakestCategory,
      categoryPerformance,
    })
  } catch (error) {
    console.error("Error fetching quiz stats:", error)
    return NextResponse.json(
      { error: "Failed to fetch quiz statistics" },
      { status: 500 },
    )
  }
}
