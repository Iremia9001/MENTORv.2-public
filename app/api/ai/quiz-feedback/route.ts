import { NextRequest, NextResponse } from "next/server"
import Groq from "groq-sdk"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
})

export async function POST(request: NextRequest) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // Rate limit
    const rl = await checkRateLimit(session.user.id, {
      keyPrefix: "ai-feedback",
      windowMs: 60 * 1000,
      maxRequests: 20
    })
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limited" }, { status: 429 })
    }

    const body = await request.json()
    const { score, correctAnswers, incorrectAnswers, totalQuestions, difficulty, noteTitle, incorrectQuestions } = body

    if (typeof score !== "number" || typeof correctAnswers !== "number" || typeof incorrectAnswers !== "number") {
      return NextResponse.json({ error: "Invalid data" }, { status: 400 })
    }

    const performanceLevel = score >= 90 ? "excellent" : score >= 80 ? "very good" : score >= 70 ? "good" : score >= 60 ? "fair" : "needs improvement"

    const systemPrompt = `You are an expert AI tutor specialized in ${difficulty} ${noteTitle || "the current subject"}. Your goal is to provide analytical, encouraging, and deeply educational feedback.
Analyze the user's specific performance and mistakes to identify conceptual gaps.

Guidelines:
1. Be concise but insightful.
2. If the user made mistakes, provide a "Conceptual Gaps" section instead of just listing mistakes.
3. Offer targeted review advice for specific topics mentioned in the incorrect questions.
4. Maintain a supportive "Mentor" persona.
5. Use clear markdown formatting.

Structure:
## Summary & Performance
## Strengths
## Conceptual Gaps
## Re-study Plan
## Mentor's Advice`

    let mistakesContext = ""
    if (incorrectQuestions && Array.isArray(incorrectQuestions) && incorrectQuestions.length > 0) {
      mistakesContext = "\n\nDEEP ANALYSIS REQUIRED FOR THESE INCORRECT ANSWERS:\n" + incorrectQuestions.map((m: any, i: number) =>
        `${i + 1}. Topic/Question: "${m.question}"\n   - User thought: "${m.yourAnswer}"\n   - Correct fact: "${m.correctAnswer}"`
      ).join("\n")
    }

    const userPrompt = `Provide a tailored review strategy based on these quiz results:

**Subject:** ${noteTitle || "General Topic"}
**Score:** ${score}% (${correctAnswers}/${totalQuestions} correct)
**Level:** ${performanceLevel.toUpperCase()}${mistakesContext}

Provide these sections:
1. **Summary & Performance**: Acknowledge the score and overall mastery level.
2. **Strengths**: Specifically mention what they know well based on their score.
3. **Conceptual Gaps**: Specifically analyze the incorrect questions. What are the underlying concepts they need to revisit? 
4. **Re-study Plan**: 2-3 specific study techniques or focus areas for ${noteTitle}.
5. **Mentor's Advice**: A short, encouraging closing piece of advice.

Keep the total response under 350 words. Be specific to the mistakes listed!`

    const completion = await groq.chat.completions.create({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      model: "llama-3.3-70b-versatile",
      temperature: 0.7,
      max_tokens: 500,
    })

    const aiFeedback = completion.choices[0]?.message?.content || `Great effort on completing this quiz! Your score of ${score}% shows solid understanding. Keep practicing with focused review sessions and spaced repetition to improve further.`

    return NextResponse.json({ feedback: aiFeedback })
  } catch (error) {
    console.error("Error generating quiz feedback:", error)
    return NextResponse.json(
      { error: "Failed to generate feedback" },
      { status: 500 }
    )
  }
}
