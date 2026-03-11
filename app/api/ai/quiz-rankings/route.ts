/**
 * API Endpoint: Quiz Rankings
 * GET /api/ai/quiz-rankings
 * 
 * Fetch rankings for a specific quiz, sorted by score, accuracy, or speed
 */

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"
import { createRankingEntries } from "@/lib/quiz-service"
import type { QuizRankingEntry } from "@/types/quiz-extended"

export async function GET(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const quizId = searchParams.get("quizId")
    const sortBy = (searchParams.get("sortBy") || "score") as "score" | "accuracy" | "speed"
    const limit = Math.min(parseInt(searchParams.get("limit") || "100"), 1000)

    if (!quizId) {
      return NextResponse.json(
        { error: "quizId parameter is required" },
        { status: 400 }
      )
    }

    const db = getFirestoreClient()

    // Get all quiz results for this quiz
    const snapshot = await db
      .collection("quizResults")
      .where("quizId", "==", quizId)
      .orderBy("createdAt", "desc")
      .get()

    // Get user email map for display
    const userMap = new Map<string, { name: string; email: string }>()

    const results = await Promise.all(
      snapshot.docs.map(async (doc) => {
        const data = doc.data()
        const userId = data.userId

        // Cache user info
        if (!userMap.has(userId)) {
          try {
            const userDoc = await db.collection("users").doc(userId).get()
            const userData = userDoc.data()
            userMap.set(userId, {
              name: userData?.name || "Anonymous",
              email: userData?.email || "unknown@example.com",
            })
          } catch {
            userMap.set(userId, {
              name: "Anonymous",
              email: "unknown@example.com",
            })
          }
        }

        const userInfo = userMap.get(userId) || { name: "Anonymous", email: "unknown@example.com" }

        return {
          userId,
          userName: userInfo.name,
          userEmail: userInfo.email,
          score: data.score ?? 0,
          percentage: Math.round(((data.correctAnswers ?? 0) / (data.totalQuestions ?? 1)) * 100),
          accuracy: ((data.correctAnswers ?? 0) / (data.totalQuestions ?? 1)) * 100,
          completionTimeSeconds: data.completionTimeSeconds,
          lastAttemptDate: data.createdAt?.toDate?.() || new Date(),
        }
      })
    )

    // Create ranking entries
    const rankings = createRankingEntries(results, sortBy).slice(0, limit)

    // Get current user's ranking
    const userRanking = rankings.find((r) => r.userId === session.user.id)

    return NextResponse.json({
      rankings,
      userRanking: userRanking || null,
      totalParticipants: rankings.length,
      sortedBy: sortBy,
    })
  } catch (error: unknown) {
    console.error("Error fetching quiz rankings:", error)
    return NextResponse.json(
      { error: "Failed to fetch rankings" },
      { status: 500 }
    )
  }
}
