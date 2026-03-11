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

    const { id: summaryId } = await params
    if (!summaryId) {
      return NextResponse.json({ error: "Missing summary id" }, { status: 400 })
    }

    const db = getFirestoreClient()
    const summaryDoc = await db.collection("summaries").doc(summaryId).get()

    if (!summaryDoc.exists) {
      return NextResponse.json({ error: "Summary not found" }, { status: 404 })
    }

    const data = summaryDoc.data()
    if (!data || data.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    return NextResponse.json({
      id: summaryDoc.id,
      noteId: data.noteId,
      summary: data.summary,
      style: data.style,
      lengthLabel: data.lengthLabel,
      createdAt: data.createdAt?.toDate?.()?.toISOString() || null,
    })
  } catch (error) {
    console.error("Error fetching summary:", error)
    return NextResponse.json({ error: "Failed to fetch summary" }, { status: 500 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const { id: summaryId } = await params
    if (!summaryId) {
      return NextResponse.json({ error: "Missing summary id" }, { status: 400 })
    }

    const db = getFirestoreClient()
    const summaryDoc = await db.collection("summaries").doc(summaryId).get()

    if (!summaryDoc.exists) {
      return NextResponse.json({ error: "Summary not found" }, { status: 404 })
    }

    const data = summaryDoc.data()
    if (!data || data.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    await db.collection("summaries").doc(summaryId).delete()

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting summary:", error)
    return NextResponse.json({ error: "Failed to delete summary" }, { status: 500 })
  }
}
