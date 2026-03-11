/**
 * Quiz Service - Performance evaluation, ranking, and utility functions
 */

import type {
  QuizResultWithMetrics,
  QuizPassThreshold,
  QuizRankingEntry,
  DEFAULT_QUIZ_PASS_THRESHOLD,
} from "@/types/quiz-extended"

/**
 * Calculate performance metrics from quiz result
 */
export function calculateQuizPerformance(
  correctAnswers: number,
  totalQuestions: number,
  passThreshold: QuizPassThreshold = DEFAULT_QUIZ_PASS_THRESHOLD,
  completionTimeSeconds?: number,
): Pick<QuizResultWithMetrics, "percentage" | "passStatus" | "performanceLevel" | "accuracy"> {
  const percentage = totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 100) : 0
  const accuracy = totalQuestions > 0 ? (correctAnswers / totalQuestions) * 100 : 0
  const passStatus = percentage >= passThreshold.minimumPercentage ? "pass" : "fail"

  let performanceLevel: "excellent" | "good" | "fair" | "poor" = "poor"
  if (percentage >= passThreshold.performanceLevels.excellent.min) {
    performanceLevel = "excellent"
  } else if (percentage >= passThreshold.performanceLevels.good.min) {
    performanceLevel = "good"
  } else if (percentage >= passThreshold.performanceLevels.fair.min) {
    performanceLevel = "fair"
  }

  return {
    percentage,
    passStatus,
    performanceLevel,
    accuracy,
  }
}

/**
 * Calculate overall performance level with bonus for speed (optional)
 */
export function getPerformanceLevel(
  percentage: number,
  passThreshold: QuizPassThreshold = DEFAULT_QUIZ_PASS_THRESHOLD,
): "excellent" | "good" | "fair" | "poor" {
  if (percentage >= passThreshold.performanceLevels.excellent.min) {
    return "excellent"
  } else if (percentage >= passThreshold.performanceLevels.good.min) {
    return "good"
  } else if (percentage >= passThreshold.performanceLevels.fair.min) {
    return "fair"
  }
  return "poor"
}

/**
 * Get performance level description and color
 */
export function getPerformanceLevelDetails(level: "excellent" | "good" | "fair" | "poor") {
  const details = {
    excellent: {
      label: "Excellent",
      description: "Outstanding performance! You've mastered this topic.",
      color: "text-green-600",
      bgColor: "bg-green-50",
      borderColor: "border-green-200",
      icon: "🌟",
    },
    good: {
      label: "Good",
      description: "Great performance! You have a solid understanding.",
      color: "text-blue-600",
      bgColor: "bg-blue-50",
      borderColor: "border-blue-200",
      icon: "✅",
    },
    fair: {
      label: "Fair",
      description: "Decent performance. There's room for improvement.",
      color: "text-yellow-600",
      bgColor: "bg-yellow-50",
      borderColor: "border-yellow-200",
      icon: "📚",
    },
    poor: {
      label: "Poor",
      description: "Keep practicing! Review the material and try again.",
      color: "text-red-600",
      bgColor: "bg-red-50",
      borderColor: "border-red-200",
      icon: "💪",
    },
  }
  return details[level]
}

/**
 * Create ranking entries from quiz results
 */
export function createRankingEntries(
  results: Array<{
    userId: string
    userName: string
    userEmail: string
    score: number
    percentage: number
    accuracy: number
    completionTimeSeconds?: number
    lastAttemptDate: Date
  }>,
  sortBy: "score" | "accuracy" | "speed" = "score",
): QuizRankingEntry[] {
  // Group by user and calculate averages/stats
  const userStats = new Map<
    string,
    {
      userId: string
      userName: string
      userEmail: string
      scores: number[]
      percentages: number[]
      accuracies: number[]
      completionTimes: number[]
      attempts: number
      lastAttemptDate: Date
    }
  >()

  results.forEach((result) => {
    const key = result.userId
    if (!userStats.has(key)) {
      userStats.set(key, {
        userId: result.userId,
        userName: result.userName,
        userEmail: result.userEmail,
        scores: [],
        percentages: [],
        accuracies: [],
        completionTimes: [],
        attempts: 0,
        lastAttemptDate: result.lastAttemptDate,
      })
    }

    const stat = userStats.get(key)!
    stat.scores.push(result.score)
    stat.percentages.push(result.percentage)
    stat.accuracies.push(result.accuracy)
    if (result.completionTimeSeconds) {
      stat.completionTimes.push(result.completionTimeSeconds)
    }
    stat.attempts += 1
    if (result.lastAttemptDate > stat.lastAttemptDate) {
      stat.lastAttemptDate = result.lastAttemptDate
    }
  })

  const rankings: QuizRankingEntry[] = Array.from(userStats.values()).map((stat, index) => ({
    rank: index + 1, // Will be updated after sorting
    userId: stat.userId,
    userName: stat.userName,
    userEmail: stat.userEmail,
    score: Math.max(...stat.scores),
    percentage: Math.max(...stat.percentages),
    accuracy: stat.accuracies.length > 0 ? stat.accuracies.reduce((a, b) => a + b) / stat.accuracies.length : 0,
    completionTimeSeconds:
      stat.completionTimes.length > 0
        ? stat.completionTimes.reduce((a, b) => a + b) / stat.completionTimes.length
        : undefined,
    attempts: stat.attempts,
    averageScore: stat.scores.length > 0 ? stat.scores.reduce((a, b) => a + b) / stat.scores.length : 0,
    lastAttemptDate: stat.lastAttemptDate,
  }))

  // Sort based on criteria
  if (sortBy === "score") {
    rankings.sort((a, b) => b.score - a.score)
  } else if (sortBy === "accuracy") {
    rankings.sort((a, b) => b.accuracy - a.accuracy)
  } else if (sortBy === "speed" && rankings[0]) {
    rankings.sort((a, b) => {
      const aTime = a.completionTimeSeconds ?? Infinity
      const bTime = b.completionTimeSeconds ?? Infinity
      return aTime - bTime
    })
  }

  // Update ranks
  return rankings.map((entry, index) => ({
    ...entry,
    rank: index + 1,
  }))
}

/**
 * Calculate quiz difficulty based on performance
 */
export function getRecommendedDifficulty(
  recentScores: number[],
  recentPercentages: number[],
): "easy" | "medium" | "hard" {
  if (recentPercentages.length === 0) {
    return "medium"
  }

  const avgPercentage = recentPercentages.reduce((a, b) => a + b) / recentPercentages.length

  if (avgPercentage >= 85) {
    return "hard"
  } else if (avgPercentage >= 70) {
    return "medium"
  }
  return "easy"
}

/**
 * Format completion time in a human-readable format
 */
export function formatCompletionTime(seconds: number): string {
  if (seconds < 60) {
    return `${Math.round(seconds)}s`
  } else if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60)
    const secs = Math.round(seconds % 60)
    return `${minutes}m ${secs}s`
  }
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return `${hours}h ${minutes}m`
}

/**
 * Get quiz statistics
 */
export function calculateQuizStatistics(results: QuizResultWithMetrics[]) {
  if (results.length === 0) {
    return {
      totalQuizzes: 0,
      averageScore: 0,
      highestScore: 0,
      lowestScore: 0,
      passRate: 0,
      averageAccuracy: 0,
      totalTimeSpent: 0,
    }
  }

  const scores = results.map((r) => r.score)
  const percentages = results.map((r) => r.percentage)
  const accuracies = results.map((r) => r.accuracy)
  const times = results.filter((r) => r.completionTimeSeconds).map((r) => r.completionTimeSeconds || 0)
  const passes = results.filter((r) => r.passStatus === "pass").length

  return {
    totalQuizzes: results.length,
    averageScore: scores.reduce((a, b) => a + b, 0) / results.length,
    highestScore: Math.max(...scores),
    lowestScore: Math.min(...scores),
    passRate: (passes / results.length) * 100,
    averageAccuracy: accuracies.reduce((a, b) => a + b, 0) / results.length,
    totalTimeSpent: times.reduce((a, b) => a + b, 0),
  }
}
