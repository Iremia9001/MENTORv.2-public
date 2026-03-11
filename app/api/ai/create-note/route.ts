import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { getFirestoreClient, getUserByEmail } from "@/lib/auth/firestore"
import { calculateNoteSize, checkStorageQuotaAvailable } from "@/lib/quota"
import { normalizeCategories } from "@/lib/note-categories"
import type { Note } from "@/types/note"
import Groq from "groq-sdk"

type CreateNoteFromAIBody = {
  userRequest: string
  confirmed?: boolean
}

const NOTES_COLLECTION = "notes"

/**
 * Sanitizes AI response by removing markdown code blocks and parsing JSON
 * @param rawResponse - Raw AI response that may contain markdown formatting
 * @returns Parsed JSON object or array of objects
 */
function sanitizeAndParseJSON(rawResponse: string): { title: string; content: string; category: string } | { title: string; content: string; category: string }[] {
  let sanitized = rawResponse.trim()

  console.log('[AI Note Creation] Raw response length:', rawResponse.length)
  console.log('[AI Note Creation] Raw response preview:', rawResponse.substring(0, 300))

  // Strategy 1: Remove markdown code blocks
  sanitized = sanitized.replace(/^```json\s*/i, '')
  sanitized = sanitized.replace(/^```\s*/, '')
  sanitized = sanitized.replace(/\s*```$/, '')
  sanitized = sanitized.trim()

  // Strategy 2: Try to extract JSON from within the text
  // Look for content between curly braces or square brackets (for arrays)
  const arrayMatch = sanitized.match(/\[[\s\S]*\]/)
  const objectMatch = sanitized.match(/\{[\s\S]*\}/)

  if (arrayMatch) {
    sanitized = arrayMatch[0]
  } else if (objectMatch) {
    sanitized = objectMatch[0]
  }

  // Strategy 3: Remove any leading/trailing non-JSON text
  if (sanitized.startsWith('[')) {
    sanitized = sanitized.replace(/^[^\[]*/, '') // Remove text before first [
    sanitized = sanitized.replace(/[^\]]*$/, '') // Remove text after last ]
  } else {
    sanitized = sanitized.replace(/^[^{]*/, '') // Remove text before first {
    sanitized = sanitized.replace(/[^}]*$/, '') // Remove text after last }
  }
  sanitized = sanitized.trim()

  console.log('[AI Note Creation] Sanitized response:', sanitized.substring(0, 300))

  // Try parsing with multiple strategies
  let parsed: { title?: string; content?: string; category?: string } | { title?: string; content?: string; category?: string }[] | null = null
  let lastError: Error | null = null

  // Attempt 1: Parse as-is
  try {
    parsed = JSON.parse(sanitized)
  } catch (e1) {
    lastError = e1 instanceof Error ? e1 : new Error(String(e1))

    // Attempt 2: Try fixing common JSON issues (trailing commas, etc)
    try {
      // Remove trailing commas before } or ]
      const fixed = sanitized.replace(/,(\s*[}\]])/g, '$1')
      parsed = JSON.parse(fixed)
    } catch (e2) {
      lastError = e2 instanceof Error ? e2 : new Error(String(e2))
    }
  }

  if (!parsed || (typeof parsed !== 'object' && !Array.isArray(parsed))) {
    console.error('[AI Note Creation] All parse attempts failed')
    console.error('[AI Note Creation] Last error:', lastError)
    console.error('[AI Note Creation] Raw response:', rawResponse)
    console.error('[AI Note Creation] Final sanitized:', sanitized)
    throw new Error(`Failed to parse AI response as JSON: ${lastError?.message || 'Unknown error'}`)
  }

  // Normalize to array if single object
  const notes = Array.isArray(parsed) ? parsed : [parsed]

  // Ensure each note has the required structure with defaults
  return notes.map((note) => ({
    title: typeof note.title === 'string' && note.title.trim()
      ? note.title.trim()
      : 'Untitled Note',
    content: typeof note.content === 'string' && note.content.trim()
      ? note.content.trim()
      : 'No content generated.',
    category: typeof note.category === 'string' && note.category.trim()
      ? note.category.trim()
      : 'Personal',
  }))
}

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
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id || !session.user.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    // Rate limit
    const rl = await checkRateLimit(session.user.id, {
      keyPrefix: "ai-create-note",
      windowMs: 60 * 1000,
      maxRequests: 10
    })
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limit exceeded. Please wait a minute." }, { status: 429 })
    }

    const user = await getUserByEmail(session.user.email)
    const body = (await request.json()) as CreateNoteFromAIBody

    if (!body.userRequest) {
      return NextResponse.json({ error: "User request is required" }, { status: 400 })
    }

    // If not confirmed, generate note preview and ask for confirmation
    if (!body.confirmed) {
      const apiKey = process.env.GROQ_API_KEY
      if (!apiKey) {
        return NextResponse.json(
          { error: "AI service is not configured. Please contact support." },
          { status: 500 },
        )
      }

      const client = new Groq({ apiKey })
      const modelId = (process.env.GROQ_MODEL_ID || "llama-3.1-8b-instant").trim()

      const systemPrompt = `You are a JSON-generating educational assistant. You MUST respond with ONLY valid JSON, nothing else.

If the user requests ONE note/topic, generate a JSON object.
If the user requests MULTIPLE notes/topics (e.g., "create notes about X, Y, and Z"), generate an array of JSON objects.

SINGLE NOTE FORMAT:
{
  "title": "A clear, descriptive title (max 100 characters)",
  "content": "COMPREHENSIVE educational content with definitions, key points, examples, and proper formatting using \\n\\n for paragraphs",
  "category": "ONE of: Personal, School, Work, Project, Ideas, Research, Study Notes"
}

MULTIPLE NOTES FORMAT:
[
  {"title":"Topic 1","content":"Content for topic 1...","category":"Study Notes"},
  {"title":"Topic 2","content":"Content for topic 2...","category":"Study Notes"}
]

RULES:
1. Output ONLY the JSON (object or array) - no text before or after
2. NO markdown code blocks (no \`\`\`json or \`\`\`)
3. NO explanations or comments
4. Make content detailed and educational
5. Use \\n\\n for line breaks in content
6. If the user mentions multiple topics (e.g., "photosynthesis and respiration", "X, Y, and Z"), create separate notes for each

Example single note:
{"title":"Photosynthesis","content":"Photosynthesis is the biological process by which plants convert light energy into chemical energy.\\n\\nKey Components:\\n- Chlorophyll absorbs light energy\\n- Light reactions produce ATP and NADPH\\n- Calvin cycle fixes CO2 into glucose\\n\\nThis process is essential for life on Earth as it produces oxygen and organic compounds.","category":"Study Notes"}

Example multiple notes:
[{"title":"Photosynthesis","content":"Photosynthesis is...","category":"Study Notes"},{"title":"Cellular Respiration","content":"Cellular respiration is...","category":"Study Notes"}]`

      const result = await client.chat.completions.create({
        model: modelId,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Create educational note content for: ${body.userRequest}` },
        ],
        temperature: 0.5,
        max_tokens: 2000,
      })

      const reply = result.choices?.[0]?.message?.content?.trim() || ""

      if (!reply) {
        console.error('[AI Note Creation] Empty AI response for preview')
        return NextResponse.json(
          { error: "Failed to generate note preview" },
          { status: 500 },
        )
      }

      try {
        const notePreviews = sanitizeAndParseJSON(reply)
        const previews = Array.isArray(notePreviews) ? notePreviews : [notePreviews]

        return NextResponse.json({
          needsConfirmation: true,
          previews: previews,
          count: previews.length
        })
      } catch (parseError) {
        console.error('[AI Note Creation] Preview parse error:', parseError)
        return NextResponse.json(
          { error: "Failed to generate note preview. The AI response was invalid." },
          { status: 500 },
        )
      }
    }

    // If confirmed, create the actual note
    const apiKey = process.env.GROQ_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI service is not configured. Please contact support." },
        { status: 500 },
      )
    }

    const client = new Groq({ apiKey })
    const modelId = (process.env.GROQ_MODEL_ID || "llama-3.1-8b-instant").trim()

    const systemPrompt = `You are a JSON-generating educational assistant. You MUST respond with ONLY valid JSON, nothing else.

If the user requests ONE note/topic, generate a JSON object.
If the user requests MULTIPLE notes/topics (e.g., "create notes about X, Y, and Z"), generate an array of JSON objects.

SINGLE NOTE FORMAT:
{
  "title": "A clear, descriptive title (max 100 characters)",
  "content": "COMPREHENSIVE educational content with definitions, key points, examples, and proper formatting using \\n\\n for paragraphs",
  "category": "ONE of: Personal, School, Work, Project, Ideas, Research, Study Notes"
}

MULTIPLE NOTES FORMAT:
[
  {"title":"Topic 1","content":"Content for topic 1...","category":"Study Notes"},
  {"title":"Topic 2","content":"Content for topic 2...","category":"Study Notes"}
]

RULES:
1. Output ONLY the JSON (object or array) - no text before or after
2. NO markdown code blocks (no \`\`\`json or \`\`\`)
3. NO explanations or comments
4. Make content detailed and educational
5. Use \\n\\n for line breaks in content
6. If the user mentions multiple topics (e.g., "photosynthesis and respiration", "X, Y, and Z"), create separate notes for each

Example single note:
{"title":"Photosynthesis","content":"Photosynthesis is the biological process by which plants convert light energy into chemical energy.\\n\\nKey Components:\\n- Chlorophyll absorbs light energy\\n- Light reactions produce ATP and NADPH\\n- Calvin cycle fixes CO2 into glucose\\n\\nThis process is essential for life on Earth as it produces oxygen and organic compounds.","category":"Study Notes"}

Example multiple notes:
[{"title":"Photosynthesis","content":"Photosynthesis is...","category":"Study Notes"},{"title":"Cellular Respiration","content":"Cellular respiration is...","category":"Study Notes"}]`

    const result = await client.chat.completions.create({
      model: modelId,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `Create educational note content for: ${body.userRequest}` },
      ],
      temperature: 0.5,
      max_tokens: 2000,
    })

    const reply = result.choices?.[0]?.message?.content?.trim() || ""

    if (!reply) {
      console.error('[AI Note Creation] Empty AI response for note creation')
      return NextResponse.json(
        { error: "Failed to generate note content" },
        { status: 500 },
      )
    }

    let notesData: { title: string; content: string; category: string }[]

    try {
      const parsed = sanitizeAndParseJSON(reply)
      notesData = Array.isArray(parsed) ? parsed : [parsed]
    } catch (parseError) {
      console.error('[AI Note Creation] Note creation parse error:', parseError)
      return NextResponse.json(
        { error: "Failed to generate note content. The AI response was invalid." },
        { status: 500 },
      )
    }

    // Create all notes
    const db = getFirestoreClient()
    const createdNotes: Note[] = []
    const customCategories = Array.isArray(user?.customCategories) ? user.customCategories : []

    for (const noteData of notesData) {
      const title = noteData.title?.trim()
      if (!title) {
        console.error('[AI Note Creation] Skipping note with empty title')
        continue
      }

      // Calculate note size
      const noteSize = calculateNoteSize({
        title: title,
        content: noteData.content,
      })

      // Check storage quota before creating note
      const quotaCheck = await checkStorageQuotaAvailable(
        session.user.id,
        noteSize,
        user?.emailVerified ?? false
      )

      if (!quotaCheck.allowed) {
        console.error('[AI Note Creation] Quota exceeded for note:', title)
        continue
      }

      const now = new Date()
      const numericId = Date.now() + createdNotes.length // Ensure unique IDs

      const normalizedCategories = normalizeCategories(noteData.category ?? "Personal", customCategories)

      const noteDoc = {
        userId: session.user.id,
        id: numericId,
        title,
        type: "created" as const,
        category: normalizedCategories[0] ?? "Personal",
        categories: normalizedCategories,
        content: noteData.content ?? "",
        sizeBytes: noteSize,
        color: null,
        starred: false,
        archived: false,
        deleted: false,
        deletedAt: null,
        starredDate: null,
        parentFolderId: null,
        isFolder: false,
        createdAt: now,
        updatedAt: now,
      }

      await db.collection(NOTES_COLLECTION).add(noteDoc)
      const note: Note = mapFirestoreDocToNote(noteDoc, customCategories)
      createdNotes.push(note)
    }

    if (createdNotes.length === 0) {
      return NextResponse.json({
        error: "Failed to create any notes. Quota may have been exceeded."
      }, { status: 400 })
    }

    return NextResponse.json({
      notes: createdNotes,
      count: createdNotes.length,
      success: true,
      message: createdNotes.length === 1
        ? "Note created successfully"
        : `${createdNotes.length} notes created successfully`
    }, { status: 201 })
  } catch (error) {
    console.error("Error creating note from AI:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
