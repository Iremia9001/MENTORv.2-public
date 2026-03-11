export type Note = {
  id: number
  title: string
  type: "created" | "uploaded" | "folder"
  category: string
  categories?: string[]
  /**
   * Human-readable timestamp used in the UI (backed by updatedAt).
   */
  timestamp: string
  /**
   * ISO strings representing when the note was created and last updated.
   */
  createdAt?: string
  updatedAt?: string
  color?: string
  /**
   * Optional rich text content of the note.
   * Can be:
   * - JSON string (Tiptap format) for rich text with formatting
   * - Plain text string for legacy/unformatted notes
   * Folders and some uploaded documents may not have inline content.
   */
  content?: string
  starred: boolean
  archived: boolean
  deleted: boolean
  deletedAt?: string
  starredDate?: string
  parentFolderId?: number | null
  isFolder?: boolean
  children?: Note[]
  references?: {
    title: string
    url: string
    icon: string
  }[]
}

/**
 * Determines if a note is a "default Untitled" note (created automatically without user input)
 * vs. an intentionally named "Untitled" note.
 * 
 * A default note is one that:
 * - Has title "Untitled"
 * - Has empty content
 * - Was never edited (createdAt === updatedAt, or updated within 2 seconds of creation)
 */
export function isDefaultUntitledNote(note: Note): boolean {
  // Must have title "Untitled"
  if (note.title !== "Untitled") {
    return false
  }

  // Check if content is empty (plain text or empty JSON)
  let isEmpty = false
  if (!note.content || note.content.trim() === "") {
    isEmpty = true
  } else {
    // Check if content is empty Tiptap JSON
    try {
      const parsed = JSON.parse(note.content)
      if (parsed.type === "doc" && (!parsed.content || parsed.content.length === 0)) {
        isEmpty = true
      }
    } catch {
      // Not JSON, treat as plain text - if it's not empty string, it has content
      isEmpty = false
    }
  }

  if (!isEmpty) {
    return false // Has content, so it's intentionally named "Untitled"
  }

  // Check if note was never edited (default note)
  // If createdAt and updatedAt are the same (or within 2 seconds), it's likely a default note
  if (note.createdAt && note.updatedAt) {
    const created = new Date(note.createdAt).getTime()
    const updated = new Date(note.updatedAt).getTime()
    const timeDiff = Math.abs(updated - created)

    // If updated within 2 seconds of creation, consider it a default note
    // (allows for slight timing differences in autosave)
    return timeDiff <= 2000
  } else if (note.createdAt || note.updatedAt) {
    // If only one timestamp exists, treat as default if empty
    return true
  } else {
    // No timestamps - treat as default if empty
    return true
  }
}



