import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"
import { MAX_MC_OPTIONS, MIN_CUSTOM_QUESTIONS, MAX_CUSTOM_QUESTIONS } from "@/lib/quiz-constants"

type CustomQuizQuestionType = "multiple-choice" | "true-false" | "identification"

const normalizeQuestionType = (value: CustomQuizQuestionType | undefined): CustomQuizQuestionType => {
  if (value === "multiple-choice" || value === "true-false" || value === "identification") {
    return value
  }
  return "multiple-choice"
}

interface CustomQuizRequest {
  title: string
  subject?: string
  category?: string
  noteId?: string
  difficulty?: "easy" | "medium" | "hard" | "n/a"
  questions: Array<{
    type: CustomQuizQuestionType
    question: string
    options: string[]
    correctOptionIndex: number
    explanation?: string
  }>
}

export async function POST(request: NextRequest) {
  try {
    // Get user session
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body: CustomQuizRequest = await request.json()

    // Validate request
    if (!body.title || !body.questions || body.questions.length === 0) {
      return NextResponse.json({ error: "Invalid request: title and questions required" }, { status: 400 })
    }
    if (body.questions.length < MIN_CUSTOM_QUESTIONS || body.questions.length > MAX_CUSTOM_QUESTIONS) {
      return NextResponse.json(
        { error: `Quiz must have between ${MIN_CUSTOM_QUESTIONS} and ${MAX_CUSTOM_QUESTIONS} questions` },
        { status: 400 }
      )
    }

    // Validate each question
    for (const q of body.questions) {
      if (!q.question || !q.options) {
        return NextResponse.json({ error: "Each question must include text and options" }, { status: 400 })
      }
      const safeType = normalizeQuestionType(q.type)
      const minOptions = safeType === "identification" ? 1 : 2
      if (q.options.length < minOptions) {
        return NextResponse.json({ error: "Each question must have enough options" }, { status: 400 })
      }
      if (safeType === "multiple-choice" && q.options.length > MAX_MC_OPTIONS) {
        return NextResponse.json(
          { error: "Multiple choice questions allow at most " + MAX_MC_OPTIONS + " options" },
          { status: 400 }
        )
      }
      if (q.correctOptionIndex < 0 || q.correctOptionIndex >= q.options.length) {
        return NextResponse.json({ error: "Invalid correct answer index" }, { status: 400 })
      }
    }

    // Save to Firestore
    const db = getFirestoreClient()
    const userId = session.user.id

    const docRef = await db
      .collection("users")
      .doc(userId)
      .collection("customQuizzes")
      .add({
        title: body.title,
        subject: body.subject || "",
        category: body.category || "Uncategorized",
        noteId: body.noteId != null ? String(body.noteId) : "",
        difficulty: body.difficulty || "medium",
        questions: body.questions.map((q) => ({
          ...q,
          type: normalizeQuestionType(q.type),
        })),
        createdAt: new Date(),
        updatedAt: new Date(),
        createdBy: userId,
      })

    return NextResponse.json(
      {
        id: docRef.id,
        title: body.title,
        subject: body.subject || "",
        category: body.category || "Uncategorized",
        questions: body.questions,
        message: "Quiz created successfully",
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[POST /api/ai/quizzes/save]", error)
    return NextResponse.json({ error: "Failed to save custom quiz" }, { status: 500 })
  }
}
