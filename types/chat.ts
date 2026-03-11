export type Message = {
  role: "user" | "assistant"
  content: string
  referencedNoteIds?: number[]  // Track which notes were referenced
  dualContents?: string[]       // Multiple response options for comparison
  selectedContentIndex?: number // Index of the selected response
}

export type ChatSession = {
  id: string
  userId?: string  // Optional for backward compatibility
  title: string
  messages: Message[]
  createdAt: Date
  updatedAt?: Date  // Optional for backward compatibility
}


