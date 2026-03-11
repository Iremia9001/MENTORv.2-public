export type NoteCategory = {
  id: string
  label: string
  keywords: string[]
}

export const NOTE_CATEGORIES: NoteCategory[] = [
  {
    id: "personal",
    label: "Personal",
    keywords: ["personal", "family", "health", "shopping", "grocery", "appointment", "home"],
  },
  {
    id: "study",
    label: "Study",
    keywords: ["study", "review", "exam", "quiz", "lecture", "homework", "assignment"],
  },
  {
    id: "work",
    label: "Work",
    keywords: ["meeting", "client", "project", "presentation", "report", "team", "work"],
  },
  {
    id: "ideas",
    label: "Ideas",
    keywords: ["idea", "brainstorm", "concept", "prototype", "sketch", "draft"],
  },
  {
    id: "to-do",
    label: "To-Do",
    keywords: ["todo", "to-do", "task", "tasks", "checklist", "follow up", "next steps"],
  },
  {
    id: "important",
    label: "Important",
    keywords: ["urgent", "critical", "priority", "asap", "important"],
  },
]

export const NOTE_CATEGORY_LABELS = NOTE_CATEGORIES.map((category) => category.label)

export function normalizeCategories(
  input?: string[] | string | null,
  customCategories: string[] | null = []
): string[] {
  if (!input) return []

  const values = Array.isArray(input) ? input : [input]
  const normalized = values
    .map((value) => value.trim())
    .filter((value) => value.length > 0)

  // If customCategories is null, it means we are in a loading state
  // and should allow any category found in the input to prevent data loss.
  if (customCategories === null) {
    return Array.from(new Set(normalized))
  }

  const allowed = new Set([
    ...NOTE_CATEGORY_LABELS.map((label) => label.toLowerCase()),
    ...customCategories.map((label) => label.toLowerCase()),
  ])

  const deduped = Array.from(
    new Set(normalized.filter((value) => allowed.has(value.toLowerCase()))),
  )

  return deduped
}

export function suggestCategories(text: string, max: number): string[] {
  const lowerText = text.toLowerCase()
  const scores = NOTE_CATEGORIES.map((category) => {
    const score = category.keywords.reduce((sum, keyword) => {
      if (!keyword) return sum
      return lowerText.includes(keyword) ? sum + 1 : sum
    }, 0)
    return { label: category.label, score }
  })

  return scores
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, max))
    .map((entry) => entry.label)
}
