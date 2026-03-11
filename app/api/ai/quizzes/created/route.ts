import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient } from "@/lib/auth/firestore"

export async function GET(request: NextRequest) {
  try {
    // Get user session
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // Get pagination and sorting params
    const searchParams = request.nextUrl.searchParams
    const sortBy = searchParams.get("sortBy") || "recent"
    const searchTerm = searchParams.get("search") || ""
    const pageSize = parseInt(searchParams.get("pageSize") || "10")
    const pageNum = parseInt(searchParams.get("page") || "1")

    // Query created quizzes from Firestore
    const db = getFirestoreClient()
    const userId = session.user.id

    let collectionQuery: FirebaseFirestore.Query = db.collection("users").doc(userId).collection("customQuizzes")

    // Apply sorting
    if (sortBy === "title") {
      collectionQuery = collectionQuery.orderBy("title", "asc")
    } else {
      collectionQuery = collectionQuery.orderBy("createdAt", "desc")
    }

    const snapshot = await collectionQuery.get()
    const allQuizzes = snapshot.docs.map((doc) => {
      const data = doc.data() as Record<string, unknown>
      const createdAt = data.createdAt && typeof data.createdAt === "object" && "toDate" in data.createdAt
          ? (data.createdAt as { toDate(): Date }).toDate()
          : null
        return {
        id: doc.id,
        title: (data.title as string) || "",
        subject: (data.subject as string) || "",
        difficulty: (data.difficulty as "easy" | "medium" | "hard" | "n/a" | undefined) || undefined,
        questions: (data.questions as unknown[]) || [],
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        createdAtISO: createdAt ? createdAt.toISOString() : new Date(0).toISOString(),
        timestamp: createdAt ? createdAt.toLocaleDateString() : "Unknown",
      }
    })

    // Filter by search term
    const filteredQuizzes = allQuizzes.filter(
      (quiz) =>
        (quiz.title || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (quiz.subject || "").toLowerCase().includes(searchTerm.toLowerCase())
    )

    // Apply pagination
    const totalPages = Math.ceil(filteredQuizzes.length / pageSize)
    const startIndex = (pageNum - 1) * pageSize
    const endIndex = startIndex + pageSize
    const paginatedQuizzes = filteredQuizzes.slice(startIndex, endIndex)

    return NextResponse.json(
      {
        quizzes: paginatedQuizzes,
        total: filteredQuizzes.length,
        page: pageNum,
        pageSize,
        totalPages,
      },
      { status: 200 }
    )
  } catch (error) {
    console.error("[GET /api/ai/quizzes/created]", error)
    return NextResponse.json({ error: "Failed to fetch created quizzes" }, { status: 500 })
  }
}
