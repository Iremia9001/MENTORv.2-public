import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { getFirestoreClient } from "@/lib/auth/firestore"
import { Groq } from "groq-sdk"

const client = new Groq({
  apiKey: process.env.GROQ_API_KEY,
})

export async function GET() {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    // Rate limit
    const rl = await checkRateLimit(session.user.id, {
      keyPrefix: "ai-insights",
      windowMs: 60 * 1000,
      maxRequests: 10
    })
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limited" }, { status: 429 })
    }

    const db = getFirestoreClient()

    // Fetch quiz results
    const quizResultsSnapshot = await db
      .collection("quizResults")
      .where("userId", "==", session.user.id)
      .get()

    if (quizResultsSnapshot.empty) {
      return NextResponse.json({
        strengths: "Start taking quizzes to see your strengths!",
        message: "You haven't taken any quizzes yet. Complete some quizzes to get personalized insights.",
        weaknesses: "Focus areas will appear once you complete quizzes.",
      })
    }

    // Fetch notes for category mapping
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

    // Analyze quiz results
    const categoryStats = new Map<string, { scores: number[]; count: number; totalCorrect: number; totalQuestions: number }>()
    let totalScore = 0
    let totalQuizzes = 0
    const allScores: number[] = []

    quizResultsSnapshot.docs.forEach((doc) => {
      const data = doc.data()
      const score = data.score || 0
      const note = data.noteId != null ? notesMap.get(String(data.noteId)) : undefined
      const categories = note?.categories || data.noteCategories || ["Uncategorized"]

      totalScore += score
      totalQuizzes += 1
      allScores.push(score)

      // Count performance for each category the note belongs to
      categories.forEach((category: string) => {
        if (!categoryStats.has(category)) {
          categoryStats.set(category, { scores: [], count: 0, totalCorrect: 0, totalQuestions: 0 })
        }

        const stats = categoryStats.get(category)!
        stats.scores.push(score)
        stats.count += 1
        stats.totalCorrect += data.correctAnswers || 0
        stats.totalQuestions += data.totalQuestions || 0
      })
    })

    // Find strongest and weakest categories
    const categoryAnalysis = Array.from(categoryStats.entries()).map(([category, stats]) => ({
      category,
      avgScore: Math.round(stats.scores.reduce((a, b) => a + b, 0) / stats.count),
      count: stats.count,
      accuracy: stats.totalQuestions > 0
        ? Math.round((stats.totalCorrect / stats.totalQuestions) * 100)
        : 0,
    }))

    const overallAverage = Math.round(totalScore / totalQuizzes)
    const sortedCategories = [...categoryAnalysis].sort((a, b) => b.avgScore - a.avgScore)
    const strongestCategory = sortedCategories[0]
    const weakestCategory = sortedCategories[sortedCategories.length - 1]

    // Generate AI insights
    const analysisPrompt = `Analyze this student's quiz performance data and provide personalized, encouraging insights.
    
    Data is grouped by categories. Notes may belong to multiple categories.

Performance Summary:
- Overall Average Score: ${overallAverage}%
- Total Quizzes Taken: ${totalQuizzes}
- Strongest Category: ${strongestCategory.category} (${strongestCategory.avgScore}% average)
- Focus Area: ${weakestCategory.category} (${weakestCategory.avgScore}% average)

Category Performance:
${categoryAnalysis.map(s => `- ${s.category}: ${s.avgScore}% (${s.count} quizzes, ${s.accuracy}% accuracy)`).join('\n')}

Generate two concise, motivating insights (2-3 sentences each):
1. A "Strengths" insight highlighting what the student is doing well. Use the word "Category" where appropriate.
2. A "Focus Areas" insight suggesting what to improve. Refer to categories naturally.

Format your response as JSON with two fields:
{
  "strengths": "Your insight here about what they're excelling at",
  "focusAreas": "Your insight here about what needs improvement"
}

Make the insights personalized, specific to their data, and encouraging. Avoid repetitive phrases like "Study category".`

    const response = await client.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [
        {
          role: "user",
          content: analysisPrompt,
        },
      ],
      temperature: 0.7,
      max_tokens: 300,
      response_format: { type: "json_object" },
    })

    const content = response.choices[0]?.message?.content
    if (!content) {
      throw new Error("No response from AI")
    }

    let insights
    try {
      insights = JSON.parse(content)
    } catch {
      // Fallback if JSON parsing fails
      insights = {
        strengths: `You're performing well in the ${strongestCategory.category} category with an average of ${strongestCategory.avgScore}%! Keep up the great work!`,
        focusAreas: `Consider focusing on ${weakestCategory.category} where you averaged ${weakestCategory.avgScore}%. Practice and review can help improve your scores.`,
      }
    }

    return NextResponse.json({
      strengths: insights.strengths,
      focusAreas: insights.focusAreas,
      strongestCategory: strongestCategory.category,
      weakestCategory: weakestCategory.category,
      overallAverage,
    })
  } catch (error) {
    console.error("Error generating insights:", error)
    return NextResponse.json(
      { error: "Failed to generate insights" },
      { status: 500 },
    )
  }
}
