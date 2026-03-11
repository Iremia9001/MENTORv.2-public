import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient, getUserByEmail } from "@/lib/auth/firestore"
import { decrementQuotaAtomic } from "@/lib/quota"

const NOTES_COLLECTION = "notes"
const SUMMARIES_COLLECTION = "summaries"

const DEFAULT_RETENTION_DAYS = 30
const ALLOWED_RETENTION_DAYS = new Set([1, 7, 30])

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

export async function POST() {
  try {
    const session = await auth()

    if (!session?.user?.id || !session.user.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const user = await getUserByEmail(session.user.email.toLowerCase())
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const trashDeletionMode = user.trashDeletionMode ?? (user.trashAutoDeleteEnabled === false ? "manual" : "timed")
    const autoDeleteEnabled = user.trashAutoDeleteEnabled ?? true
    const retentionDays = ALLOWED_RETENTION_DAYS.has(user.trashAutoDeleteDays ?? DEFAULT_RETENTION_DAYS)
      ? (user.trashAutoDeleteDays ?? DEFAULT_RETENTION_DAYS)
      : DEFAULT_RETENTION_DAYS

    if (trashDeletionMode !== "timed" || !autoDeleteEnabled) {
      return NextResponse.json({ deletedCount: 0, deletedNoteIds: [] })
    }

    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - retentionDays)

    const db = getFirestoreClient()
    const snapshot = await db
      .collection(NOTES_COLLECTION)
      .where("userId", "==", session.user.id)
      .get()

    if (snapshot.empty) {
      return NextResponse.json({ deletedCount: 0, deletedNoteIds: [] })
    }

    const docs = snapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() }))
    const noteById = new Map<number, FirebaseFirestore.DocumentData>()
    const docRefById = new Map<number, FirebaseFirestore.DocumentReference>()

    snapshot.docs.forEach((doc) => {
      const data = doc.data()
      const numericId = typeof data.id === "number" ? data.id : Number(data.id)
      if (!Number.isFinite(numericId)) return
      noteById.set(numericId, data)
      docRefById.set(numericId, doc.ref)
    })

    const expiredFolderIds = new Set<number>()
    for (const [noteId, data] of noteById.entries()) {
      const deletedAt = data.deletedAt ? new Date(data.deletedAt) : null
      const isFolder = Boolean(data.isFolder ?? data.type === "folder")
      if (isFolder && data.deleted && deletedAt && deletedAt <= cutoff) {
        expiredFolderIds.add(noteId)
      }
    }

    const isInExpiredFolder = (noteId: number): boolean => {
      const visited = new Set<number>()
      let currentId = noteId
      while (true) {
        const note = noteById.get(currentId)
        if (!note) return false
        const parentId = note.parentFolderId
        if (typeof parentId !== "number") return false
        if (expiredFolderIds.has(parentId)) return true
        if (visited.has(parentId)) return false
        visited.add(parentId)
        currentId = parentId
      }
    }

    const idsToDelete: number[] = []
    const noteIdsForSummaries: number[] = []
    let totalSizeBytes = 0

    for (const [noteId, data] of noteById.entries()) {
      const deletedAt = data.deletedAt ? new Date(data.deletedAt) : null
      const isFolder = Boolean(data.isFolder ?? data.type === "folder")
      const expiredByDate = Boolean(data.deleted && deletedAt && deletedAt <= cutoff)
      const expiredByFolder = isInExpiredFolder(noteId)

      if (expiredByDate || expiredByFolder) {
        idsToDelete.push(noteId)
        if (!isFolder) {
          noteIdsForSummaries.push(noteId)
          totalSizeBytes += Number(data.sizeBytes) || 0
        }
      }
    }

    if (!idsToDelete.length) {
      return NextResponse.json({ deletedCount: 0, deletedNoteIds: [] })
    }

    for (const chunk of chunkArray(noteIdsForSummaries, 10)) {
      const summariesSnapshot = await db
        .collection(SUMMARIES_COLLECTION)
        .where("userId", "==", session.user.id)
        .where("noteId", "in", chunk)
        .get()

      if (!summariesSnapshot.empty) {
        const batch = db.batch()
        summariesSnapshot.docs.forEach((doc) => batch.delete(doc.ref))
        await batch.commit()
      }
    }

    const noteBatches = chunkArray(idsToDelete, 400)
    for (const chunk of noteBatches) {
      const batch = db.batch()
      chunk.forEach((noteId) => {
        const ref = docRefById.get(noteId)
        if (ref) {
          batch.delete(ref)
        }
      })
      await batch.commit()
    }

    if (totalSizeBytes > 0) {
      void decrementQuotaAtomic(session.user.id, totalSizeBytes)
    }

    return NextResponse.json({ deletedCount: idsToDelete.length, deletedNoteIds: idsToDelete })
  } catch (error) {
    console.error("Error cleaning up trash:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
