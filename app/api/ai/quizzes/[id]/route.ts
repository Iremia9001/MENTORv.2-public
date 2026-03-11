import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const { id: quizId } = await params
    if (!quizId) {
      return NextResponse.json({ error: "Missing quiz id" }, { status: 400 })
    }

    const db = getFirestoreClient()
    const quizRef = db.collection("quizzes").doc(quizId)
    const quizDoc = await quizRef.get()

    if (!quizDoc.exists) {
      return NextResponse.json({ error: "Quiz not found" }, { status: 404 })
    }

    const data = quizDoc.data()
    if (!data || data.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const questions = Array.isArray(data.questions) ? data.questions : []
    return NextResponse.json({
      questions,
      quizType: data.quizType ?? "multiple-choice",
      quizTypes: data.quizTypes ?? [data.quizType ?? "multiple-choice"],
      difficulty: data.difficulty ?? "medium",
      numQuestions: data.numQuestions ?? questions.length,
      noteId: data.noteId != null ? String(data.noteId) : undefined,
    })
  } catch (error) {
    console.error("Error fetching quiz:", error)
    return NextResponse.json(
      { error: "Failed to fetch quiz" },
      { status: 500 },
    )
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const { id: quizId } = await params
    if (!quizId) {
      return NextResponse.json({ error: "Missing quiz id" }, { status: 400 })
    }

    const body = (await request.json()) as { title?: string }
    if (typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json(
        { error: "Invalid request: title (non-empty string) required" },
        { status: 400 },
      )
    }

    const db = getFirestoreClient()
    const quizRef = db.collection("quizzes").doc(quizId)
    const quizDoc = await quizRef.get()

    if (!quizDoc.exists) {
      return NextResponse.json({ error: "Quiz not found" }, { status: 404 })
    }

    const data = quizDoc.data()
    if (!data || data.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    await quizRef.update({
      title: body.title.trim(),
    })

    return NextResponse.json({
      title: body.title.trim(),
    })
  } catch (error) {
    console.error("Error updating quiz title:", error)
    return NextResponse.json(
      { error: "Failed to update quiz title" },
      { status: 500 },
    )
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const { id: quizId } = await params
    if (!quizId) {
      return NextResponse.json({ error: "Missing quiz id" }, { status: 400 })
    }

    const url = new URL(request.url)
    const scope = url.searchParams.get("scope") // "quiz" = delete quiz + results; absent = history only (results only)

    const db = getFirestoreClient()
    const quizRef = db.collection("quizzes").doc(quizId)
    const quizDoc = await quizRef.get()

    let skipQuizDeletion = false

    if (!quizDoc.exists) {
      // Might be a custom quiz
      const customQuizRef = db.collection("users").doc(session.user.id).collection("customQuizzes").doc(quizId)
      const customQuizDoc = await customQuizRef.get()
      if (!customQuizDoc.exists) {
        return NextResponse.json({ error: "Quiz not found" }, { status: 404 })
      }
      skipQuizDeletion = true // Assume custom quizzes are deleted via /api/ai/quizzes/created/[id]
    } else {
      const data = quizDoc.data()
      if (!data || data.userId !== session.user.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
    }

    // Delete associated quizResults for this quiz and user (history/attempts and thus insights)
    const resultsSnapshot = await db
      .collection("quizResults")
      .where("userId", "==", session.user.id)
      .where("quizId", "==", quizId)
      .get()

    if (!resultsSnapshot.empty) {
      const batch = db.batch()
      resultsSnapshot.docs.forEach((doc: any) => {
        batch.delete(doc.ref)
      })
      await batch.commit()
    }

    // Only delete the global quiz document when scope=quiz and it's not a custom quiz
    if (scope === "quiz" && !skipQuizDeletion) {
      await quizRef.delete()
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting quiz:", error)
    return NextResponse.json(
      { error: "Failed to delete quiz" },
      { status: 500 },
    )
  }
}
