import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { getUserByEmail } from "@/lib/auth/firestore"
import { checkAndIncrementDailyLimitAtomic, getSecondsUntilMidnightUTC } from "@/lib/ai-daily-limits"
import { MAX_MC_OPTIONS, MIN_CUSTOM_QUESTIONS, MAX_CUSTOM_QUESTIONS } from "@/lib/quiz-constants"
import Groq from "groq-sdk"

type QuizQuestionType = "multiple-choice" | "true-false" | "identification"

const normalizeQuestionType = (value: QuizQuestionType | undefined): QuizQuestionType => {
  if (value === "multiple-choice" || value === "true-false" || value === "identification") {
    return value
  }
  return "multiple-choice"
}

interface QuizQuestion {
  type: QuizQuestionType
  question: string
  options: string[]
  correctAnswer: number
  explanation?: string
}

interface ValidationRequest {
  title: string
  subject: string
  difficulty?: "easy" | "medium" | "hard"
  questions: QuizQuestion[]
  noteContent?: string // Optional context from user's notes
  modelId?: string // Optional model override
}

interface ValidationResponse {
  isValid: boolean
  feedback: string
  suggestions: string[]
  suggestedDifficulty?: "easy" | "medium" | "hard"
  suggestedEdits?: {
    questionIndex: number
    proposedQuestion?: string
    proposedOptions?: string[]
    proposedCorrectAnswer?: number
    rationale?: string
  }[]
  questionReviews?: {
    questionIndex: number
    isCorrect: boolean
    correctAnswer?: string
    explanation?: string
  }[]
  questionScores: {
    questionIndex: number
    score: number // 0-100
    issues: string[]
  }[]
}

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

const estimateDifficulty = (questions: QuizQuestion[]): "easy" | "medium" | "hard" => {
  if (questions.length === 0) return "medium"
  const totalWords = questions.reduce((sum, q) => {
    const questionWords = countWords(q.question)
    const optionsWords = q.options.reduce((optSum, opt) => optSum + countWords(opt), 0)
    return sum + questionWords + optionsWords
  }, 0)
  const avgWords = totalWords / questions.length

  if (avgWords <= 12) return "easy"
  if (avgWords <= 25) return "medium"
  return "hard"
}

async function validateQuizWithAI(
  title: string,
  subject: string,
  difficulty: "easy" | "medium" | "hard" | undefined,
  questions: QuizQuestion[],
  noteContent?: string,
  modelId?: string
): Promise<ValidationResponse> {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) {
    throw new Error("Missing GROQ_API_KEY")
  }
  const fallbackModel = (process.env.GROQ_MODEL_ID || "llama-3.1-8b-instant").trim()
  const safeOverride = (modelId || "").trim()
  const model = safeOverride && safeOverride.toLowerCase() !== "auto" ? safeOverride : fallbackModel
  const groq = new Groq({ apiKey })
  
  // Build validation prompt
  const questionsText = questions
    .map(
      (q, idx) => {
        const optionsText = q.options
          .map((opt, oIdx) => `${String.fromCharCode(65 + oIdx)}) ${opt}`)
          .join("\n")
        const safeType = normalizeQuestionType(q.type)
        const correctText = safeType === "identification"
          ? q.options[q.correctAnswer] || ""
          : `${String.fromCharCode(65 + q.correctAnswer)}) ${q.options[q.correctAnswer] || ""}`
        const typeLabel = safeType === "multiple-choice"
          ? "Multiple Choice"
          : safeType === "true-false"
            ? "True/False"
            : "Identification"
        return `
Question ${idx + 1} (${typeLabel}): ${q.question}
${optionsText}
Correct Answer: ${correctText}
${q.explanation ? `Explanation: ${q.explanation}` : ""}
`;
      }
    )
    .join("\n")

  const contextSection = noteContent
    ? `\nACCURACY REFERENCE (from user's notes):\n${noteContent}`
    : "\nNote: Validate based on general knowledge and educational best practices."

  const difficultyLine = difficulty ? `Target Difficulty: ${difficulty}` : "Target Difficulty: (not provided)"

  const validationPrompt = `You are a quiz validator. Your main job is to verify that the selected correct answers are actually correct.

Quiz Title: ${title}
Subject: ${subject}
${difficultyLine}
${contextSection}

QUIZ CONTENT:
${questionsText}

For each question, please verify:
1. **Correct Answer**: Is the marked correct answer actually the best/correct answer?
2. **Issue Detection**: Are there any critical issues (ambiguous questions, multiple correct answers, etc.)?
3. **Difficulty Alignment**: Do the questions match the target difficulty? If not, add a suggestion like "Consider changing difficulty to X" or "Questions seem easier than selected difficulty".

Provide your analysis in this exact JSON format (no markdown, just raw JSON):
{
  "isValid": boolean,
  "feedback": "Brief assessment (1-2 sentences). Mention if answers are correct.",
  "suggestions": ["optional suggestion 1", "optional suggestion 2"],
  "suggestedEdits": [
    {
      "questionIndex": 0,
      "proposedQuestion": "Optional improved question text",
      "proposedOptions": ["A", "B", "C"],
      "proposedCorrectAnswer": 1,
      "rationale": "Why this change helps"
    }
  ],
  "questionScores": [
    {
      "questionIndex": 0,
      "score": 100,
      "issues": []
    }
  ]
}

Mark as VALID unless there are critical issues (wrong answer marked as correct, ambiguous question). Be lenient - focus mainly on answer correctness.`

  const result = await groq.chat.completions.create({
    model: model,
    max_tokens: 2000,
    messages: [
      {
        role: "user",
        content: validationPrompt,
      },
    ],
  })

  const content = result.choices?.[0]?.message?.content?.trim() || ""

  // Parse the JSON response
  try {
    // Extract JSON from the response (in case there's extra text)
    const jsonMatch = content.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      throw new Error("No JSON found in response")
    }
    const result = JSON.parse(jsonMatch[0]) as ValidationResponse
    return result
  } catch (error) {
    console.error("Failed to parse validation response:", error, "Content:", content)
    // Return a fallback validation if parsing fails
    const allQuestionsValid = questions.every((q) => {
      const safeType = normalizeQuestionType(q.type)
      const minOptions = safeType === "identification" ? 1 : 2
      const hasEnoughOptions = q.options.length >= minOptions && q.options.every((o) => o.trim().length > 0)
      const hasQuestion = q.question.trim().length > 0
      const correctAnswerValid = q.correctAnswer >= 0 && q.correctAnswer < q.options.length
      return hasEnoughOptions && hasQuestion && correctAnswerValid
    })

    return {
      isValid: allQuestionsValid && questions.length >= 3,
      feedback: allQuestionsValid
        ? "Quiz is valid and ready to use!"
        : "Some questions have incomplete content. Please make sure all questions have text and options.",
      suggestions: [] as string[],
      suggestedEdits: [] as {
        questionIndex: number
        proposedQuestion?: string
        proposedOptions?: string[]
        proposedCorrectAnswer?: number
        rationale?: string
      }[],
      questionScores: questions.map((_, idx) => ({
        questionIndex: idx,
        score: 100,
        issues: [],
      })),
    }
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth()
    if (!session?.user?.id || !session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // Rate limit per user for quiz validation
    const rl = await checkRateLimit(session.user.id, {
      keyPrefix: "quiz-validate",
      windowMs: 60 * 1000,
      maxRequests: 10,
    })
    if (!rl.allowed) {
      const retrySecs = Math.max(1, Math.ceil((rl.resetTime.getTime() - Date.now()) / 1000))
      return NextResponse.json(
        { error: "Rate limited. Too many validation requests.", retryAfter: retrySecs },
        { status: 429, headers: { "Retry-After": String(retrySecs) } }
      )
    }

    const body = (await request.json()) as ValidationRequest

    // Validate request structure
    if (!body.title || !body.subject || !Array.isArray(body.questions)) {
      return NextResponse.json(
        { error: "Missing or invalid: title, subject, or questions" },
        { status: 400 }
      )
    }
    if (body.questions.length < MIN_CUSTOM_QUESTIONS || body.questions.length > MAX_CUSTOM_QUESTIONS) {
      return NextResponse.json(
        { error: `Quiz must have between ${MIN_CUSTOM_QUESTIONS} and ${MAX_CUSTOM_QUESTIONS} questions` },
        { status: 400 }
      )
    }

    // Validate each question
    for (let i = 0; i < body.questions.length; i++) {
      const q = body.questions[i]
      const safeType = normalizeQuestionType(q.type)
      const minOptions = safeType === "identification" ? 1 : 2
      if (!q.question || !Array.isArray(q.options) || q.options.length < minOptions) {
        return NextResponse.json(
          { error: `Question ${i + 1}: Each question must have at least ${minOptions} option(s)` },
          { status: 400 }
        )
      }
      if (safeType === "multiple-choice" && q.options.length > MAX_MC_OPTIONS) {
        return NextResponse.json(
          { error: `Question ${i + 1}: Multiple choice allows at most ${MAX_MC_OPTIONS} options` },
          { status: 400 }
        )
      }
      if (q.correctAnswer === undefined || q.correctAnswer < 0 || q.correctAnswer >= q.options.length) {
        return NextResponse.json(
          { error: `Question ${i + 1}: Invalid correct answer index` },
          { status: 400 }
        )
      }
    }

    // Check daily limit for AI requests
    const user = await getUserByEmail(session.user.email)
    const dailyCheck = await checkAndIncrementDailyLimitAtomic(
      session.user.id,
      "post",
      user?.emailVerified ?? false
    )
    if (!dailyCheck.allowed) {
      const secondsUntilReset = getSecondsUntilMidnightUTC()
      return NextResponse.json(
        {
          error: `You've reached your daily AI request limit (${dailyCheck.limit} requests). Limit resets at midnight UTC.`,
          code: "DAILY_LIMIT_EXCEEDED",
          resetTime: dailyCheck.resetTime.toISOString(),
          remaining: dailyCheck.remaining,
        },
        { status: 429, headers: { "Retry-After": String(secondsUntilReset) } }
      )
    }

    // Validate quiz with AI
    const validationResult = await validateQuizWithAI(
      body.title,
      body.subject,
      body.difficulty,
      body.questions,
      body.noteContent,
      body.modelId
    )

    const suggestions = Array.isArray(validationResult.suggestions)
      ? [...validationResult.suggestions]
      : []

    if (Array.isArray(validationResult.questionReviews)) {
      validationResult.questionReviews.forEach((review) => {
        const indexLabel = `Q${review.questionIndex + 1}`
        if (review.isCorrect) {
          const explanation = review.explanation ? ` Explanation: ${review.explanation}` : ""
          suggestions.push(`${indexLabel}: Answer looks correct.${explanation}`)
        } else {
          const correctAnswer = review.correctAnswer ? ` Correct answer: ${review.correctAnswer}.` : ""
          const explanation = review.explanation ? ` Explanation: ${review.explanation}` : ""
          suggestions.push(`${indexLabel}: Selected answer appears incorrect.${correctAnswer}${explanation}`)
        }
      })
    }

    let suggestedDifficulty: "easy" | "medium" | "hard" | undefined
    if (body.difficulty) {
      const estimated = estimateDifficulty(body.questions)
      if (estimated !== body.difficulty) {
        suggestedDifficulty = estimated
        const hasDifficultySuggestion = suggestions.some((suggestion) =>
          /difficulty/i.test(suggestion)
        )
        if (!hasDifficultySuggestion) {
          suggestions.push(
            `Questions seem ${estimated} compared to the selected ${body.difficulty} difficulty. Consider changing difficulty to ${estimated} or adjust question complexity.`
          )
        }
      }
    }

    const normalizedResult = {
      ...validationResult,
      suggestions,
      suggestedDifficulty,
    }

    return NextResponse.json(normalizedResult, { status: 200 })
  } catch (error: unknown) {
    console.error("Quiz validation error:", error)
    const message = error instanceof Error ? error.message : "Quiz validation failed"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
