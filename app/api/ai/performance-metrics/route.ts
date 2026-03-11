/**
 * API Endpoint: Performance Metrics
 * GET /api/ai/performance-metrics
 * 
 * Fetch comprehensive performance statistics for current user
 * Optional filter by specific quiz
 */

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"
import { calculateQuizStatistics } from "@/lib/quiz-service"
import { Timestamp } from "@firebase/firestore"

export async function GET(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const quizId = searchParams.get("quizId")
    const timeRange = (searchParams.get("timeRange") || "all") as "day" | "week" | "month" | "all"

    const db = getFirestoreClient()
    const userId = session.user.id

    // Build query
    let query = db
      .collection("quizResults")
      .where("userId", "==", userId)

    if (quizId) {
      query = query.where("quizId", "==", quizId)
    }

    // Apply time range filter
    let startDate: Date | null = null
    const now = new Date()

    switch (timeRange) {
      case "day":
        startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000)
        break
      case "week":
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
        break
      case "month":
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
        break
    }

    if (startDate) {
      query = query.where("createdAt", ">=", Timestamp.fromDate(startDate))
    }

    const snapshot = await query.orderBy("createdAt", "desc").get()

    if (snapshot.empty) {
      return NextResponse.json({
        statistics: {
          totalQuizzes: 0,
          averageScore: 0,
          highestScore: 0,
          lowestScore: 0,
          passRate: 0,
          averageAccuracy: 0,
          totalTimeSpent: 0,
        },
        timeRange,
        quizIdFilter: quizId || null,
        results: [],
      })
    }

    // Transform Firestore data
    const results = snapshot.docs.map((doc) => {
      const data = doc.data()
      return {
        quizId: data.quizId,
        score: data.score ?? 0,
        correctAnswers: data.correctAnswers ?? 0,
        totalQuestions: data.totalQuestions ?? 0,
        completionTimeSeconds: data.completionTimeSeconds ?? 0,
        difficulty: data.difficulty || "medium",
        createdAt: data.createdAt?.toDate?.() || new Date(),
      }
    })

    // Calculate statistics
    const statistics = calculateQuizStatistics(results)

    return NextResponse.json({
      statistics,
      timeRange,
      resultCount: results.length,
      quizIdFilter: quizId || null,
      dateRange: {
        start: startDate || "all-time",
        end: now,
      },
    })
  } catch (error: unknown) {
    console.error("Error fetching performance metrics:", error)
    return NextResponse.json(
      { error: "Failed to fetch performance metrics" },
      { status: 500 }
    )
  }
}
