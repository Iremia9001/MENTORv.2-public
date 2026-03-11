import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"
import { MAX_MC_OPTIONS, MIN_CUSTOM_QUESTIONS, MAX_CUSTOM_QUESTIONS } from "@/lib/quiz-constants"

type QuizQuestionType = "multiple-choice" | "true-false" | "identification"

type UpdateQuizQuestion = {
  type: QuizQuestionType
  question: string
  options: string[]
  correctOptionIndex: number
  explanation?: string
}

type UpdateCustomQuizRequest = {
  title: string
  difficulty?: "easy" | "medium" | "hard" | "n/a"
  questions: UpdateQuizQuestion[]
}

const normalizeQuestionType = (value: QuizQuestionType | undefined): QuizQuestionType => {
  if (value === "multiple-choice" || value === "true-false" || value === "identification") {
    return value
  }
  return "multiple-choice"
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id } = await params
    if (!id) {
      return NextResponse.json({ error: "Missing quiz id" }, { status: 400 })
    }

    const db = getFirestoreClient()
    const userId = session.user.id
    const quizRef = db.collection("users").doc(userId).collection("customQuizzes").doc(id)
    const quizDoc = await quizRef.get()

    if (!quizDoc.exists) {
      return NextResponse.json({ error: "Quiz not found" }, { status: 404 })
    }

    const data = quizDoc.data() as Record<string, unknown>
    const questionsRaw = (data.questions as Array<{ type?: string; question?: string; options?: string[]; correctOptionIndex?: number; explanation?: string }>) || []
    const questions = questionsRaw.map((q) => ({
      type: normalizeQuestionType((q.type as QuizQuestionType) || undefined),
      question: q.question || "",
      options: Array.isArray(q.options) ? q.options : [],
      correctAnswer: typeof q.correctOptionIndex === "number" ? q.correctOptionIndex : 0,
      explanation: q.explanation,
    }))

    return NextResponse.json({
      id,
      title: (data.title as string) || "",
      difficulty: (data.difficulty as "easy" | "medium" | "hard" | "n/a") || "medium",
      questions,
    })
  } catch (error) {
    console.error("[GET /api/ai/quizzes/created/:id]", error)
    return NextResponse.json({ error: "Failed to load quiz" }, { status: 500 })
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id } = await params
    if (!id) {
      return NextResponse.json({ error: "Missing quiz id" }, { status: 400 })
    }

    const body = (await request.json()) as UpdateCustomQuizRequest
    if (!body.title || !Array.isArray(body.questions) || body.questions.length === 0) {
      return NextResponse.json({ error: "Invalid request: title and questions required" }, { status: 400 })
    }
    if (body.questions.length < MIN_CUSTOM_QUESTIONS || body.questions.length > MAX_CUSTOM_QUESTIONS) {
      return NextResponse.json(
        { error: `Quiz must have between ${MIN_CUSTOM_QUESTIONS} and ${MAX_CUSTOM_QUESTIONS} questions` },
        { status: 400 }
      )
    }

    for (const q of body.questions) {
      const safeType = normalizeQuestionType(q.type)
      const minOptions = safeType === "identification" ? 1 : 2
      if (!q.question || !Array.isArray(q.options) || q.options.length < minOptions) {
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

    const db = getFirestoreClient()
    const userId = session.user.id
    const quizRef = db.collection("users").doc(userId).collection("customQuizzes").doc(id)
    const quizDoc = await quizRef.get()

    if (!quizDoc.exists) {
      return NextResponse.json({ error: "Quiz not found" }, { status: 404 })
    }

    const normalizedQuestions = body.questions.map((q) => ({
      ...q,
      type: normalizeQuestionType(q.type),
    }))

    await quizRef.update({
      title: body.title,
      difficulty: body.difficulty ?? "medium",
      questions: normalizedQuestions,
      updatedAt: new Date(),
    })

    return NextResponse.json({
      quiz: {
        id,
        title: body.title,
        difficulty: body.difficulty ?? "medium",
        questions: normalizedQuestions,
      },
    })
  } catch (error) {
    console.error("[PATCH /api/ai/quizzes/created/:id]", error)
    return NextResponse.json({ error: "Failed to update custom quiz" }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { id } = await params
    if (!id) {
      return NextResponse.json({ error: "Missing quiz id" }, { status: 400 })
    }

    const db = getFirestoreClient()
    const userId = session.user.id
    const quizRef = db.collection("users").doc(userId).collection("customQuizzes").doc(id)
    const quizDoc = await quizRef.get()

    if (!quizDoc.exists) {
      return NextResponse.json({ error: "Quiz not found" }, { status: 404 })
    }

    // Delete associated quizResults for this quiz and user (history/attempts and thus insights)
    const resultsSnapshot = await db
      .collection("quizResults")
      .where("userId", "==", session.user.id)
      .where("quizId", "==", id)
      .get()

    if (!resultsSnapshot.empty) {
      const batch = db.batch()
      resultsSnapshot.docs.forEach((doc) => {
        batch.delete(doc.ref)
      })
      await batch.commit()
    }

    await quizRef.delete()

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[DELETE /api/ai/quizzes/created/:id]", error)
    return NextResponse.json({ error: "Failed to delete custom quiz" }, { status: 500 })
  }
}
