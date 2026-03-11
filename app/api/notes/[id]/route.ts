import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient, getUserByEmail } from "@/lib/auth/firestore"
import { calculateNoteSize, checkStorageQuotaAvailable, decrementQuotaAtomic } from "@/lib/quota"
import { checkVersionConflict, incrementVersion } from "@/lib/concurrency"
import { normalizeCategories } from "@/lib/note-categories"
import type { Note } from "@/types/note"

const NOTES_COLLECTION = "notes"

const normalizeTitle = (value: string) => value.trim().toLowerCase()

const isFolderItem = (data: FirebaseFirestore.DocumentData) =>
  Boolean(data.isFolder ?? data.type === "folder")

function formatDateToTimestamp(date: Date): string {
  const time = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })
  const dateStr = date.toLocaleDateString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric'
  })
  return `${time} ${dateStr}`
}

function mapFirestoreDocToNote(data: FirebaseFirestore.DocumentData, customCategories: string[] = []): Note {
  const createdAt: Date | undefined = data.createdAt?.toDate?.() ?? data.createdAt
  const updatedAt: Date | undefined = data.updatedAt?.toDate?.() ?? data.updatedAt

  const dateToUse = updatedAt ?? createdAt ?? new Date()
  const timestamp = formatDateToTimestamp(dateToUse)

  return {
    id: typeof data.id === "number" ? data.id : Number(data.id) || Date.now(),
    title: data.title ?? "Untitled",
    type: data.type ?? "created",
    category: data.category ?? "Personal",
    categories: normalizeCategories(data.categories ?? data.category ?? "Personal", customCategories),
    timestamp,
    createdAt: createdAt?.toISOString(),
    updatedAt: updatedAt?.toISOString(),
    color: data.color,
    content: data.content,
    starred: Boolean(data.starred),
    archived: Boolean(data.archived),
    deleted: Boolean(data.deleted),
    deletedAt: data.deletedAt ?? undefined,
    starredDate: data.starredDate ?? undefined,
    parentFolderId:
      typeof data.parentFolderId === "number" || data.parentFolderId === null
        ? data.parentFolderId
        : undefined,
    isFolder: data.isFolder ?? data.type === "folder",
    references: Array.isArray(data.references) ? data.references : [],
  }
}

async function getUserNoteDoc(userId: string, numericId: number) {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection(NOTES_COLLECTION)
    .where("userId", "==", userId)
    .where("id", "==", numericId)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  return snapshot.docs[0]
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const { id } = await params
    const numericId = Number(id)
    if (!Number.isFinite(numericId)) {
      return NextResponse.json({ error: "Invalid note id" }, { status: 400 })
    }

    const doc = await getUserNoteDoc(session.user.id, numericId)

    if (!doc) {
      return NextResponse.json({ error: "Note not found" }, { status: 404 })
    }

    const user = await getUserByEmail(session.user.email!)
    const customCategories = Array.isArray(user?.customCategories) ? user.customCategories : []

    const data = doc.data()
    const note: Note = mapFirestoreDocToNote(data, customCategories)

    return NextResponse.json({ note })
  } catch (error) {
    console.error("Error fetching note:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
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

    const { id } = await params
    const numericId = Number(id)
    if (!Number.isFinite(numericId)) {
      return NextResponse.json({ error: "Invalid note id" }, { status: 400 })
    }

    const payload = (await request.json()) as Partial<Note> & { _version?: number }

    const db = getFirestoreClient()

    try {
      // Use atomic transaction to handle concurrent edits safely
      const result = await db.runTransaction(async (transaction) => {
        // Read note atomically within transaction
        const doc = await transaction.get(
          db.collection("notes")
            .where("userId", "==", session.user.id)
            .where("id", "==", numericId)
            .limit(1)
        )

        if (doc.empty) {
          return { success: false, error: "Note not found", status: 404 }
        }

        const user = await getUserByEmail(session.user.email!)
        const customCategories = Array.isArray(user?.customCategories) ? user.customCategories : []

        const noteDoc = doc.docs[0]
        const noteData = noteDoc.data()
        const serverVersion = noteData.version || 0
        const clientVersion = payload._version ?? serverVersion

        const incomingTitle = typeof payload.title === "string" ? payload.title.trim().slice(0, 100) : undefined
        if (payload.title !== undefined && !incomingTitle) {
          return { success: false, error: "Title is required", status: 400 }
        }

        const targetParentFolderId =
          typeof payload.parentFolderId === "number" || payload.parentFolderId === null
            ? payload.parentFolderId
            : (noteData.parentFolderId ?? null)
        const targetTitle = incomingTitle ?? (noteData.title || "Untitled")
        const isFolder = isFolderItem(noteData)

        const normalizedCategories = normalizeCategories(
          payload.categories ?? payload.category ?? noteData.categories ?? noteData.category ?? "Personal",
          customCategories
        )

        if (payload.title !== undefined || payload.parentFolderId !== undefined) {
          const siblingsSnapshot = await transaction.get(
            db.collection("notes").where("userId", "==", session.user.id),
          )

          const hasConflict = siblingsSnapshot.docs.some((sibling) => {
            const data = sibling.data()
            if (data.id === noteData.id) return false
            if (data.deleted) return false
            const siblingParent =
              typeof data.parentFolderId === "number" || data.parentFolderId === null
                ? data.parentFolderId
                : null
            if (siblingParent !== targetParentFolderId) return false
            if (isFolderItem(data) !== isFolder) return false
            return normalizeTitle(data.title ?? "") === normalizeTitle(targetTitle)
          })

          if (hasConflict) {
            return {
              success: false,
              error: "Name already exists in this folder",
              status: 409,
            }
          }
        }

        // Check for version conflict (concurrent edit detection)
        if (!checkVersionConflict(clientVersion, serverVersion)) {
          return {
            success: false,
            error: "Concurrent edit detected. Please refresh and retry.",
            status: 409,
            conflictData: {
              serverVersion,
              clientVersion,
            },
          }
        }

        // Check quota if content is being updated
        if (payload.content !== undefined) {
          const newSize = calculateNoteSize({
            title: (incomingTitle ?? noteData.title) || "Untitled",
            content: payload.content,
          })
          const oldSize = noteData.sizeBytes || 0
          const sizeDifference = Math.max(0, newSize - oldSize)

          if (sizeDifference > 0) {
            const quotaCheck = await checkStorageQuotaAvailable(
              session.user.id,
              sizeDifference,
              user?.emailVerified ?? false
            )

            if (!quotaCheck.allowed) {
              return {
                success: false,
                error: quotaCheck.message,
                status: 403,
              }
            }
          }
        }

        // Prepare update data
        const rawUpdate: Record<string, unknown> = {
          ...payload,
          updatedAt: new Date(),
          version: incrementVersion(serverVersion), // Increment version
        }

        if (payload.categories !== undefined || payload.category !== undefined) {
          rawUpdate.categories = normalizedCategories
          rawUpdate.category = normalizedCategories[0] ?? noteData.category ?? "Personal"
        }

        // Calculate new sizeBytes if content changed
        if (payload.content !== undefined || payload.title !== undefined) {
          rawUpdate.sizeBytes = calculateNoteSize({
            title: (incomingTitle ?? noteData.title) || "Untitled",
            content: payload.content ?? noteData.content,
          })
        }

        // Strip out undefined values and private fields
        const updateData = Object.fromEntries(
          Object.entries(rawUpdate).filter(
            ([key, value]) => value !== undefined && key !== "_version"
          ),
        )

        // Never allow changing userId from the client
        delete (updateData as any).userId

        // Apply update atomically within transaction
        transaction.update(noteDoc.ref, updateData)

        // Return updated data
        const updatedData = { ...noteData, ...updateData }
        const updatedNote: Note = mapFirestoreDocToNote(updatedData, customCategories)

        return { success: true, note: updatedNote }
      })

      if (!result.success) {
        return NextResponse.json(
          { error: result.error, conflictData: result.conflictData },
          { status: result.status || 500 }
        )
      }

      return NextResponse.json({ note: result.note })
    } catch (error) {
      console.error("Error in transaction:", error)
      return NextResponse.json({ error: "Internal server error" }, { status: 500 })
    }
  } catch (error) {
    console.error("Error updating note:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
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

    const { id } = await params
    const numericId = Number(id)
    if (!Number.isFinite(numericId)) {
      return NextResponse.json({ error: "Invalid note id" }, { status: 400 })
    }

    const doc = await getUserNoteDoc(session.user.id, numericId)
    if (!doc) {
      return NextResponse.json({ error: "Note not found" }, { status: 404 })
    }

    // Get note size before deletion to decrement quota
    const noteData = doc.data()
    const noteSize = noteData.sizeBytes || 0

    // Delete note
    const db = getFirestoreClient()

    // Delete all summaries associated with this note
    const summariesSnapshot = await db
      .collection("summaries")
      .where("userId", "==", session.user.id)
      .where("noteId", "==", numericId)
      .get()

    const deleteSummariesPromises = summariesSnapshot.docs.map((summaryDoc) =>
      summaryDoc.ref.delete()
    )

    await Promise.all(deleteSummariesPromises)

    // Delete the note
    await doc.ref.delete()

    // Decrement quota atomically (fire-and-forget, not critical to API response)
    if (noteSize > 0) {
      void decrementQuotaAtomic(session.user.id, noteSize)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting note:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

