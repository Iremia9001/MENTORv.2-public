import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient, getUserByEmail } from "@/lib/auth/firestore"
import { calculateNoteSize, checkStorageQuotaAvailable } from "@/lib/quota"
import { normalizeCategories } from "@/lib/note-categories"
import type { Note } from "@/types/note"

type CreateNoteBody = {
  title?: string
  content?: string
  category?: string
  categories?: string[]
  color?: string
  type?: Note["type"]
  parentFolderId?: number | null
  isFolder?: boolean
  isAutoExport?: boolean
}

const NOTES_COLLECTION = "notes"

const normalizeTitle = (value: string) => value.trim().toLowerCase()

/** Strip " (n)" suffix for deduplication (e.g. "Untitled (2)" -> "Untitled") */
function stripCounterSuffix(value: string): string {
  const trimmed = value.trim()
  const match = trimmed.match(/^(.*?)\s\((\d+)\)$/)
  return match ? match[1].trim() || trimmed : trimmed
}

/** Pick next unique title in folder: "Base", "Base (2)", "Base (3)", ... */
function suggestUniqueTitle(
  baseTitle: string,
  existingNormalizedTitles: Set<string>,
): string {
  const base = stripCounterSuffix(baseTitle) || baseTitle
  const baseNorm = normalizeTitle(base)
  if (!existingNormalizedTitles.has(baseNorm)) return base
  let n = 2
  while (existingNormalizedTitles.has(normalizeTitle(`${base} (${n})`))) {
    n += 1
  }
  return `${base} (${n})`
}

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

export async function GET() {
  try {
    const session = await auth()

    if (!session?.user?.id || !session?.user?.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const db = getFirestoreClient()

    // We need the user to get custom categories for normalizing
    const user = await getUserByEmail(session.user.email)
    const customCategories = Array.isArray(user?.customCategories) ? user.customCategories : []

    const snapshot = await db
      .collection(NOTES_COLLECTION)
      .where("userId", "==", session.user.id)
      .get()

    const notes: Note[] = snapshot.docs.map((doc) => {
      const data = doc.data()
      return mapFirestoreDocToNote(data, customCategories)
    })

    // Newest first based on timestamp
    notes.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

    return NextResponse.json({ notes })
  } catch (error) {
    console.error("Error fetching notes:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id || !session.user.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const user = await getUserByEmail(session.user.email)

    const body = (await request.json()) as CreateNoteBody

    const title = body.title?.trim().slice(0, 100)
    if (!title) {
      return NextResponse.json({ error: "Title is required" }, { status: 400 })
    }

    const parentFolderId =
      typeof body.parentFolderId === "number" || body.parentFolderId === null
        ? body.parentFolderId
        : null
    const isFolder = body.isFolder ?? body.type === "folder"

    const db = getFirestoreClient()
    const siblingsSnapshot = await db
      .collection(NOTES_COLLECTION)
      .where("userId", "==", session.user.id)
      .get()

    const siblingTitles = new Set<string>()
    let hasConflict = false
    siblingsSnapshot.docs.forEach((doc) => {
      const data = doc.data()
      if (data.deleted) return
      const siblingParent =
        typeof data.parentFolderId === "number" || data.parentFolderId === null
          ? data.parentFolderId
          : null
      if (siblingParent !== parentFolderId) return
      if (isFolderItem(data) !== Boolean(isFolder)) return
      const t = data.title ?? ""
      siblingTitles.add(normalizeTitle(t))
      if (normalizeTitle(t) === normalizeTitle(title)) {
        hasConflict = true
      }
    })

    let finalTitle = title
    if (hasConflict) {
      if (body.isAutoExport) {
        finalTitle = suggestUniqueTitle(title, siblingTitles)
      } else {
        const suggestedTitle = suggestUniqueTitle(title, siblingTitles)
        return NextResponse.json(
          {
            error: "Name already exists in this folder",
            suggestedTitle,
          },
          { status: 409 },
        )
      }
    }

    // Calculate note size
    const noteSize = calculateNoteSize({
      title: finalTitle,
      content: body.content,
    })

    // Check storage quota before creating note
    const quotaCheck = await checkStorageQuotaAvailable(
      session.user.id,
      noteSize,
      user?.emailVerified ?? false
    )

    if (!quotaCheck.allowed) {
      return NextResponse.json(
        { error: quotaCheck.message },
        { status: 403 }
      )
    }

    const now = new Date()
    const numericId = Date.now()

    const customCategories = Array.isArray(user?.customCategories) ? user.customCategories : []

    const normalizedCategories = normalizeCategories(
      body.categories ?? body.category ?? "Personal",
      customCategories
    )

    const noteData = {
      userId: session.user.id,
      id: numericId,
      title: finalTitle,
      type: body.type ?? "created",
      category: normalizedCategories[0] ?? "Personal",
      categories: normalizedCategories,
      content: body.content ?? "",
      sizeBytes: noteSize,
      // Normalize optional fields to avoid Firestore undefined error
      color: body.color ?? null,
      starred: false,
      archived: false,
      deleted: false,
      deletedAt: null,
      starredDate: null,
      parentFolderId:
        typeof body.parentFolderId === "number" || body.parentFolderId === null
          ? body.parentFolderId
          : null,
      isFolder: body.isFolder ?? (body.type === "folder"),
      createdAt: now,
      updatedAt: now,
    }

    await db.collection(NOTES_COLLECTION).add(noteData)

    const note: Note = mapFirestoreDocToNote(noteData, customCategories)

    return NextResponse.json({ note }, { status: 201 })
  } catch (error) {
    console.error("Error creating note:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

