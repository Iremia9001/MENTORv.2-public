import type { Note } from "@/types/note"

/**
 * Build a compact textual summary of the student's study activity
 * based on their notes. This is meant to be passed to the AI so it
 * can reason about note volume, recency, and basic habits.
 *
 * The string intentionally starts with the "STUDENT'S STUDY DATA:"
 * marker so the AI backend can detect and treat it as structured data.
 */
export function buildStudyDataContextFromNotes(notes: Note[] | undefined | null): string {
  const allNotes = notes ?? []
  const activeNotes = allNotes.filter((n) => !n.deleted)

  const now = Date.now()
  const DAY_MS = 24 * 60 * 60 * 1000

  const createdNotes = activeNotes.filter((n) => n.type === "created")
  const uploadedNotes = activeNotes.filter((n) => n.type === "uploaded")
  const starredNotes = activeNotes.filter((n) => n.starred)
  const archivedNotes = activeNotes.filter((n) => n.archived)
  const deletedCount = allNotes.filter((n) => n.deleted).length

  // Helper to safely parse timestamps
  const getTimestamp = (note: Note): number | null => {
    const iso = note.updatedAt || note.createdAt
    if (!iso) return null
    const t = Date.parse(iso)
    return Number.isNaN(t) ? null : t
  }

  const recentCutoff = now - 7 * DAY_MS
  let recentNotesCount = 0
  let lastActivityTs: number | null = null
  const activityDays = new Set<string>()

  for (const note of activeNotes) {
    const ts = getTimestamp(note)
    if (!ts) continue

    if (ts >= recentCutoff) {
      recentNotesCount += 1
    }

    if (lastActivityTs === null || ts > lastActivityTs) {
      lastActivityTs = ts
    }

    const dayKey = new Date(ts).toISOString().slice(0, 10) // YYYY-MM-DD
    activityDays.add(dayKey)
  }

  const activeDaysCount = activityDays.size
  const avgNotesPerActiveDay =
    activeDaysCount > 0 ? Math.round(activeNotes.length / activeDaysCount) : 0

  // Simple "performance" / habit indicators based on note behavior
  let consistencyLabel = "no clear pattern yet"
  if (activeDaysCount >= 10 && recentNotesCount >= 5) {
    consistencyLabel = "very consistent note-taking habits"
  } else if (activeDaysCount >= 5 && recentNotesCount >= 3) {
    consistencyLabel = "fairly consistent study activity"
  } else if (recentNotesCount >= 1) {
    consistencyLabel = "some recent activity but room for more consistency"
  }

  const lastActivity =
    lastActivityTs !== null ? new Date(lastActivityTs).toISOString().slice(0, 10) : "unknown"

  // Most common category (basic "focus area" insight)
  const categoryCounts = new Map<string, number>()
  for (const note of activeNotes) {
    const key = note.category || "Uncategorized"
    categoryCounts.set(key, (categoryCounts.get(key) || 0) + 1)
  }

  let topCategory = "Unspecified"
  let topCategoryCount = 0
  for (const [cat, count] of categoryCounts.entries()) {
    if (count > topCategoryCount) {
      topCategory = cat
      topCategoryCount = count
    }
  }

  const totalActive = activeNotes.length
  const createdCount = createdNotes.length
  const uploadedCount = uploadedNotes.length
  const starredCount = starredNotes.length
  const archivedCount = archivedNotes.length

  // Special-case: no active notes yet – still return structured data
  if (totalActive === 0) {
    return [
      "STUDENT'S STUDY DATA:",
      "- Total active notes: 0",
      `- Starred notes (marked important): 0`,
      `- Archived notes: 0, deleted notes: ${deletedCount}`,
      "- Notes edited or created in the last 7 days: 0",
      "- Active study days (with at least one note change): 0",
      "- Average notes per active study day: 0.0",
      "- Most common note category: None (no notes yet)",
      "- Last note activity date (YYYY-MM-DD): none",
      "- Overall study consistency (from notes only): no notes created yet",
      "",
      "The student has not created any notes yet. Encourage them to start taking notes so you can analyze their study habits.",
    ].join("\n")
  }

  return [
    "STUDENT'S STUDY DATA:",
    `- Total active notes: ${totalActive} (created: ${createdCount}, uploaded: ${uploadedCount})`,
    `- Starred notes (marked important): ${starredCount}`,
    `- Archived notes: ${archivedCount}, deleted notes: ${deletedCount}`,
    `- Notes edited or created in the last 7 days: ${recentNotesCount}`,
    `- Active study days (with at least one note change): ${activeDaysCount}`,
    `- Average notes per active study day: ${avgNotesPerActiveDay}`,
    `- Most common note category: ${topCategory} (${topCategoryCount} notes)`,
    `- Last note activity date (YYYY-MM-DD): ${lastActivity}`,
    `- Overall study consistency (from notes only): ${consistencyLabel}`,
    "",
    "Use these numbers to comment on the student's study habits, performance, and areas to improve.",
  ].join("\n")
}

/**
 * Lightweight heuristic to decide when we should actually attach
 * study data to a question. We only want to do this when the user
 * is clearly asking about performance, progress, or note statistics.
 */
export function shouldAttachStudyDataToQuestion(question: string): boolean {
  const q = question.toLowerCase()

  // Direct intent to analyze performance / progress
  const performanceKeywords = [
    "my performance",
    "study performance",
    "how am i doing",
    "how i'm doing",
    "how good am i",
    "study progress",
    "learning progress",
    "am i improving",
    "improving over time",
    "track my progress",
    "analyze my progress",
    "analyze my performance",
    "evaluate my performance",
  ]

  // Explicit note / stats requests
  const noteStatsKeywords = [
    "how many notes",
    "number of notes",
    "note count",
    "notes count",
    "note statistics",
    "notes statistics",
    "stats about my notes",
    "analyze my notes",
    "insights from my notes",
    "study insights",
    "learning insights",
  ]

  const anyMatch = (patterns: string[]) => patterns.some((p) => q.includes(p))

  if (anyMatch(performanceKeywords) || anyMatch(noteStatsKeywords)) {
    return true
  }

  // Generic "how am I doing" / "how is my studying" style questions
  if (q.includes("how am i") && (q.includes("study") || q.includes("studying") || q.includes("learning"))) {
    return true
  }

  if (q.includes("my progress") || q.includes("my study progress")) {
    return true
  }

  return false
}


