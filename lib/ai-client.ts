export type AIMode = "chat" | "summary" | "quiz"

export type AIRequestOptions = {
  allowStudyData?: boolean
  modelId?: string
}

/** Used only by the main PanAI chat page (not the bubble). Returns reply + optional note-creation intent. */
export type ChatMessageForApi = { role: "user" | "assistant"; content: string }

export type CallAIChatResult = {
  reply?: string
  replies?: string[]
  isDual?: boolean
  noteCreationDetected?: boolean
  userRequest?: string
}

export async function callAIChatWithNoteDetection(
  messages: ChatMessageForApi[],
  options?: { modelId?: string; dualMode?: boolean }
): Promise<CallAIChatResult> {
  const response = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      modelId: options?.modelId,
      dualMode: options?.dualMode,
    }),
  })

  const raw = await response.text()
  const contentType = response.headers.get("content-type") || ""

  if (!response.ok) {
    try {
      if (contentType.includes("application/json")) {
        const parsed = JSON.parse(raw) as { error?: string }
        throw new Error(parsed.error || "Chat request failed")
      }
    } catch (e) {
      if (e instanceof Error) throw e
    }
    throw new Error(raw || "Chat request failed")
  }

  try {
    const data = JSON.parse(raw) as {
      reply?: string
      replies?: string[]
      isDual?: boolean
      noteCreationDetected?: boolean
      userRequest?: string
    }
    return {
      reply: data.reply?.trim(),
      replies: data.replies,
      isDual: data.isDual === true,
      noteCreationDetected: data.noteCreationDetected === true,
      userRequest: data.userRequest?.trim(),
    }
  } catch {
    return { reply: raw.trim() }
  }
}

export async function callAI(mode: AIMode, input: string, options?: AIRequestOptions) {
  const response = await fetch("/api/ai", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mode,
      input,
      allowStudyData: options?.allowStudyData === true,
      modelId: options?.modelId,
    }),
  })

  const contentType = response.headers.get("content-type") || ""
  const rawText = await response.text()

  if (!response.ok) {
    try {
      if (contentType.includes("application/json")) {
        const parsed = JSON.parse(rawText) as { error?: string }
        throw new Error(parsed.error || "AI request failed")
      }
    } catch (error) {
      if (error instanceof Error) throw error
    }
    throw new Error(rawText || "AI request failed")
  }

  return rawText.trim()
}
