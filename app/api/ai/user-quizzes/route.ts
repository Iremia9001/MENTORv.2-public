/**
 * DEPRECATED (2026-02): `user_created_quizzes` is no longer a supported source of truth.
 * Use `users/{userId}/customQuizzes` via `POST /api/ai/quizzes/save` instead.
 *
 * API Endpoint: Create user-generated quizzes
 * POST /api/ai/user-quizzes
 */

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { getUserByEmail, getFirestoreClient } from "@/lib/auth/firestore"
import { checkAndIncrementDailyLimitAtomic } from "@/lib/ai-daily-limits"
import type { UserCreatedQuestion, UserCreatedQuiz } from "@/types/quiz-extended"
import type { QuestionType } from "@/types/quiz"

type CreateUserQuizRequest = {
  title: string
  description?: string
  noteId?: string
  topic?: string
  difficulty: "easy" | "medium" | "hard"
  quizType: QuestionType | "mixed"
  questions: Array<{
    type: QuestionType
    question: string
    options?: string[]
    correctAnswer: number | string | boolean
    explanation?: string
  }>
  isPublic: boolean
}

type UpdateUserQuizRequest = CreateUserQuizRequest & {
  quizId: string
}

export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    // Rate limit: 10 quiz creations per day
    const rl = await checkRateLimit(session.user.id, {
      keyPrefix: "user-quiz-create",
      windowMs: 60 * 1000,
      maxRequests: 5, // Per minute
    })

    if (!rl.allowed) {
      const retrySecs = Math.max(1, Math.ceil((rl.resetTime.getTime() - Date.now()) / 1000))
      return NextResponse.json(
        { error: "Rate limit exceeded. Try again later.", retryAfter: retrySecs },
        { status: 429, headers: { "Retry-After": String(retrySecs) } }
      )
    }

    const body = (await request.json()) as CreateUserQuizRequest

    // Validation
    if (!body.title || body.title.trim().length === 0) {
      return NextResponse.json({ error: "Quiz title is required" }, { status: 400 })
    }

    if (!body.questions || !Array.isArray(body.questions) || body.questions.length === 0) {
      return NextResponse.json(
        { error: "At least one question is required" },
        { status: 400 }
      )
    }

    if (body.questions.length > 50) {
      return NextResponse.json(
        { error: "Maximum 50 questions per quiz" },
        { status: 400 }
      )
    }

    // Validate each question
    for (let i = 0; i < body.questions.length; i++) {
      const q = body.questions[i]
      
      if (!q.type || !["multiple-choice", "true-false", "identification"].includes(q.type)) {
        return NextResponse.json(
          { error: `Question ${i + 1}: Invalid question type` },
          { status: 400 }
        )
      }

      if (!q.question || q.question.trim().length === 0) {
        return NextResponse.json(
          { error: `Question ${i + 1}: Question text is required` },
          { status: 400 }
        )
      }

      if (q.type === "multiple-choice") {
        if (!q.options || !Array.isArray(q.options) || q.options.length < 2) {
          return NextResponse.json(
            { error: `Question ${i + 1}: Multiple choice questions need at least 2 options` },
            { status: 400 }
          )
        }
        if (typeof q.correctAnswer !== "number" || q.correctAnswer < 0 || q.correctAnswer >= q.options.length) {
          return NextResponse.json(
            { error: `Question ${i + 1}: Invalid correct answer index` },
            { status: 400 }
          )
        }
      } else if (q.type === "true-false") {
        if (typeof q.correctAnswer !== "boolean") {
          return NextResponse.json(
            { error: `Question ${i + 1}: True/False answer must be true or false` },
            { status: 400 }
          )
        }
      } else if (q.type === "identification") {
        if (typeof q.correctAnswer !== "string" || q.correctAnswer.trim().length === 0) {
          return NextResponse.json(
            { error: `Question ${i + 1}: Answer text is required` },
            { status: 400 }
          )
        }
      }
    }

    const db = getFirestoreClient()

    const now = new Date()
    const userQuiz: UserCreatedQuiz = {
      id: "", // Firestore will generate this
      userId: session.user.id,
      title: body.title.trim(),
      description: body.description?.trim(),
      noteId: body.noteId != null ? String(body.noteId) : undefined,
      topic: body.topic?.trim(),
      difficulty: body.difficulty,
      quizType: body.quizType,
      totalQuestions: body.questions.length,
      validationStatus: "pending",
      validationPercentage: 0,
      isPublic: body.isPublic === true,
      createdAt: now,
      updatedAt: now,
      totalAttempts: 0,
      averageScore: 0,
      source: "user-created",
      questions: body.questions.map((q, idx): UserCreatedQuestion => ({
        id: `q${idx}-${Date.now()}`,
        type: q.type,
        question: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        isValidated: false,
        validationStatus: undefined,
        validationNotes: undefined,
        source: "user",
        createdBy: session.user.id,
        createdAt: now,
      })),
    }

    // Save to database
    const docRef = await db.collection("user_created_quizzes").add(userQuiz)

    return NextResponse.json({
      success: true,
      quizId: docRef.id,
      message: "Quiz created successfully. Click 'Validate with AI' to verify the questions.",
    })
  } catch (error: unknown) {
    console.error("Error creating user quiz:", error)
    const message = error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

// GET: Fetch user's quizzes
export async function GET(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100)
    const offset = parseInt(searchParams.get("offset") || "0")

    const db = getFirestoreClient()

    const snapshot = await db
      .collection("user_created_quizzes")
      .where("userId", "==", session.user.id)
      .orderBy("createdAt", "desc")
      .limit(limit + 1)
      .offset(offset)
      .get()

    const quizzes = snapshot.docs.map((doc) => {
      const data = doc.data()
      return {
        id: doc.id,
        title: data.title,
        description: data.description,
        difficulty: data.difficulty,
        totalQuestions: data.totalQuestions,
        validationStatus: data.validationStatus,
        validationPercentage: data.validationPercentage,
        totalAttempts: data.totalAttempts,
        averageScore: data.averageScore,
        createdAt: data.createdAt?.toDate?.()?.toISOString(),
      }
    })

    const hasMore = snapshot.docs.length > limit

    return NextResponse.json({
      quizzes: quizzes.slice(0, limit),
      hasMore,
    })
  } catch (error: unknown) {
    console.error("Error fetching user quizzes:", error)
    return NextResponse.json(
      { error: "Failed to fetch quizzes" },
      { status: 500 }
    )
  }
}
