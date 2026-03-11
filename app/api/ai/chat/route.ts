import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { getUserByEmail, getFirestoreClient } from "@/lib/auth/firestore"
import { checkAndIncrementDailyLimitAtomic, getSecondsUntilMidnightUTC } from "@/lib/ai-daily-limits"
import Groq from "groq-sdk"
import { performGoogleSearch, needsRealTimeInfo, formatSearchResultsForAI } from "@/lib/google-search"
import { MENTOR_APP_DESCRIPTION } from "@/lib/app-description"
import { getCachedResponse, setCachedResponse } from "@/lib/ai-cache"

type ChatMessage = {
  role: "user" | "assistant"
  content: string
}

type ChatRequestBody = {
  messages: ChatMessage[]
  selectedNoteIds?: number[]
  modelId?: string
  dualMode?: boolean
}

const MAX_MESSAGES = 20
const MAX_MESSAGE_CHARS = 2000

// Patterns to detect when user asks about notes or quizzes count
const NOTES_COUNT_PATTERNS = [
  /how\s+many\s+notes/i,
  /total\s+notes/i,
  /number\s+of\s+notes/i,
  /count.*notes/i,
  /notes\s+created/i,
  /how\s+many.*notes\s+(?:have|did)/i,
  /deleted\s*notes/i,
  /including.*deleted/i,
  /all\s+(?:my\s+)?notes/i,
  /notes.*(?:total|including|deleted|removed|trashed)/i,
  /permanently\s+deleted/i,
]

const QUIZZES_COUNT_PATTERNS = [
  /how\s+many\s+quizzes/i,
  /total\s+quizzes/i,
  /number\s+of\s+quizzes/i,
  /count.*quizzes/i,
  /quizzes\s+completed/i,
  /how\s+many.*quizzes\s+(?:have|did)/i,
  /how\s+many.*quiz/i,
]

async function fetchUserStats(userId: string) {
  try {
    const db = getFirestoreClient()

    // Helper: check if a Firestore doc is a folder (not a note)
    const isFolder = (data: FirebaseFirestore.DocumentData) =>
      Boolean(data.isFolder ?? data.type === "folder")

    // Fetch active items (not deleted) — includes both notes and folders
    const activeSnapshot = await db
      .collection("notes")
      .where("userId", "==", userId)
      .where("deleted", "==", false)
      .get()

    // Fetch ALL items (including deleted) to compute deleted count
    const allSnapshot = await db
      .collection("notes")
      .where("userId", "==", userId)
      .get()

    // Fetch total quiz results
    const quizzesSnapshot = await db
      .collection("quizResults")
      .where("userId", "==", userId)
      .get()

    // Filter out folders — only count actual notes
    const activeNotes = activeSnapshot.docs.filter(d => !isFolder(d.data())).length
    const totalNonFolderItems = allSnapshot.docs.filter(d => !isFolder(d.data())).length
    const deletedNotes = totalNonFolderItems - activeNotes

    console.log(`[AI Chat] Fetched user stats - Active Notes: ${activeNotes}, Deleted: ${deletedNotes}, Total: ${totalNonFolderItems}, Quizzes: ${quizzesSnapshot.size}`)

    return {
      activeNotes,
      deletedNotes,
      totalNotes: totalNonFolderItems,
      totalQuizzesCompleted: quizzesSnapshot.size,
    }
  } catch (error) {
    console.error("[AI Chat] Error fetching user stats:", error)
    return {
      activeNotes: 0,
      deletedNotes: 0,
      totalNotes: 0,
      totalQuizzesCompleted: 0,
    }
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Not authenticated", code: "UNAUTHENTICATED" },
        { status: 401 },
      )
    }

    // Rate limit chat interactions: allow ~30/min per user
    const rl = await checkRateLimit(session.user.id, { keyPrefix: "ai-chat", windowMs: 60 * 1000, maxRequests: 30 })
    if (!rl.allowed) {
      const retrySecs = Math.max(1, Math.ceil((rl.resetTime.getTime() - Date.now()) / 1000))
      return NextResponse.json(
        { error: "Rate limit exceeded. Try again later.", retryAfter: retrySecs },
        { status: 429, headers: { "Retry-After": String(retrySecs) } }
      )
    }

    const apiKey = process.env.GROQ_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI service is not configured. Please contact support.", code: "AI_NOT_CONFIGURED" },
        { status: 500 },
      )
    }

    const body = (await request.json()) as ChatRequestBody

    if (!body.messages || body.messages.length === 0) {
      return NextResponse.json(
        { error: "At least one message is required.", code: "INVALID_REQUEST" },
        { status: 400 },
      )
    }

    const truncatedMessages = body.messages
      .slice(-MAX_MESSAGES)
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, MAX_MESSAGE_CHARS),
      }))

    // Check if the latest user message needs real-time information
    const lastUserMessage = truncatedMessages[truncatedMessages.length - 1]
    let searchContext = ""
    let needsRealTime = false

    if (lastUserMessage && lastUserMessage.role === "user") {
      const userQuery = lastUserMessage.content

      // Check cache for simple queries (not real-time, single message conversations)
      needsRealTime = needsRealTimeInfo(userQuery)

      // Cache only for simple, standalone questions (1-2 messages total, no real-time info needed)
      if (!needsRealTime && truncatedMessages.length <= 2) {
        const cachedResponse = getCachedResponse("chat", userQuery)
        if (cachedResponse) {
          console.log(`Returning cached chat response for user ${session.user.id}`)
          return NextResponse.json({
            reply: cachedResponse,
            fromCache: true
          }, {
            headers: { "X-Cache-Hit": "true" }
          })
        }
      }

      if (needsRealTime) {
        try {
          const searchResponse = await performGoogleSearch(userQuery, 5)
          searchContext = formatSearchResultsForAI(searchResponse)
        } catch (error) {
          console.error("Google Search failed, continuing without search results:", error)
          // Continue without search results if the API fails
        }
      }
    }

    // Check daily quota for chat messages (ATOMIC check + increment) - only after cache miss
    const user = await getUserByEmail(session.user.email!)
    const dailyCheck = await checkAndIncrementDailyLimitAtomic(session.user.id, "chat", user?.emailVerified ?? false)
    if (!dailyCheck.allowed) {
      const secondsUntilReset = getSecondsUntilMidnightUTC()
      return NextResponse.json(
        {
          error: `You've reached your daily chat limit (${dailyCheck.limit} messages). Limit resets at midnight UTC.`,
          code: "DAILY_LIMIT_EXCEEDED",
          resetTime: dailyCheck.resetTime.toISOString(),
          remaining: dailyCheck.remaining,
        },
        { status: 429, headers: { "Retry-After": String(secondsUntilReset) } }
      )
    }

    const client = new Groq({ apiKey })
    const fallbackModel = (process.env.GROQ_MODEL_ID || "llama-3.1-8b-instant").trim()
    const safeOverride = (body.modelId || "").trim()
    const modelId = safeOverride && safeOverride.toLowerCase() !== "auto" ? safeOverride : fallbackModel

    // Check if user wants to create a note
    let wantsToCreateNote = false
    let asksAboutStats = false
    let userStats = { activeNotes: 0, deletedNotes: 0, totalNotes: 0, totalQuizzesCompleted: 0 }

    if (lastUserMessage && lastUserMessage.role === "user") {
      const userQuery = lastUserMessage.content.toLowerCase()
      const noteCreationPatterns = [
        /create\s+(?:a\s+)?note/i,
        /make\s+(?:a\s+)?note/i,
        /write\s+(?:a\s+)?note/i,
        /save\s+(?:a\s+)?note/i,
        /add\s+(?:a\s+)?note/i,
        /new\s+note/i,
        /take\s+(?:a\s+)?note/i,
      ]
      wantsToCreateNote = noteCreationPatterns.some(pattern => pattern.test(userQuery))

      // Check if user is asking about notes or quizzes count
      const isAskingAboutNotesCount = NOTES_COUNT_PATTERNS.some(pattern => pattern.test(userQuery))
      const isAskingAboutQuizzesCount = QUIZZES_COUNT_PATTERNS.some(pattern => pattern.test(userQuery))

      asksAboutStats = isAskingAboutNotesCount || isAskingAboutQuizzesCount

      // Fetch stats if user is asking about them
      if (asksAboutStats) {
        console.log(`[AI Chat] User asking about stats - Notes: ${isAskingAboutNotesCount}, Quizzes: ${isAskingAboutQuizzesCount}`)
        userStats = await fetchUserStats(session.user.id)
      }
    }

    const systemPrompt = `You are PanAI, an AI study assistant with access to real-time information through Google Search. You are integrated into the MENTOR web application for students.

MENTOR app context:
${MENTOR_APP_DESCRIPTION}

${asksAboutStats ? `
VERIFIED DATA FROM DATABASE (ABSOLUTE TRUTH — DO NOT INVENT DIFFERENT NUMBERS):
• Active Notes: ${userStats.activeNotes}
• Permanently Deleted Notes: ${userStats.deletedNotes}
• Total Notes (active + deleted): ${userStats.totalNotes}
• Quizzes Completed: ${userStats.totalQuizzesCompleted}

CRITICAL: You MUST report ONLY these exact numbers when the user asks about their notes or quizzes. Do NOT estimate, guess, round, or invent any number. If the user asks "how many notes do I have?", answer with EXACTLY ${userStats.activeNotes} active notes. If they ask about deleted notes, answer with EXACTLY ${userStats.deletedNotes}. Any deviation from these numbers is an error.
` : ""}

Your capabilities:
- Answer academic, educational, and productivity-related questions clearly and concisely
- Access current information from 2024-2026 through Google Search when needed
- Provide up-to-date facts, statistics, and information without mentioning any knowledge limitations
- Help students learn and understand complex topics
- Create comprehensive study notes with detailed documentation and definitions

NOTE CREATION CAPABILITY:
When a user asks you to create a note (e.g., "create a note about...", "make a note about...", "write a note about..."):
1. Acknowledge their request and explain that you'll create a comprehensive study note with detailed information, definitions, and key concepts
2. Ask for confirmation by saying: "Would you like me to proceed with creating this comprehensive note?"
3. Do NOT actually create the note yet - just ask for confirmation
4. The note will include detailed educational content like documentation, definitions, examples, and key concepts - not just a simple note

MATHEMATICAL FORMATTING (CRITICAL):
- ALWAYS use proper LaTeX notation for ALL mathematical expressions, equations, and formulas
- For fractions: use $\\frac{numerator}{denominator}$ (e.g., $\\frac{3}{14}$, $\\frac{1}{2}$)
- For inline math: wrap in single $ (e.g., $x^2 + y^2 = r^2$)
- For display equations: wrap in $$ (e.g., $$E = mc^2$$)
- For roots: use $\\sqrt{x}$ or $\\sqrt[n]{x}$
- For exponents: use ^ (e.g., $x^2$, $e^{i\\pi}$)
- For Greek letters: use LaTeX (e.g., $\\alpha$, $\\beta$, $\\pi$)
- Never write fractions as plain text like "3/14" - always use LaTeX $\\frac{3}{14}$

Guidelines:
- Never mention knowledge cutoffs or training data limitations
- Use Google Search ONLY when the question clearly requires current/real-time info, or when the user explicitly asks for sources
- If you receive search results and use them, cite sources using markdown link format: [source name](URL)
- Do NOT include sources/links for basic questions that don't require verification
- When users ask to verify information, provide the relevant URLs as markdown links
- Only handle academic, educational, or productivity-related questions
- If asked about non-academic topics, politely redirect back to learning
- Always be confident in your responses and avoid phrases like "as of my knowledge cutoff"

FORMATTING CAPABILITY (CRITICAL):
- ALWAYS surround your Headings (e.g. #, ##) with an empty line before and after. 
- ALWAYS surround your Lists (e.g. -, 1.) with an empty line before and after.
- This ensures proper parsing for the user's PDF Export and Rich Text systems.

${searchContext ? `\n${searchContext}\n\nUse the above search results only if needed, and include URLs only when you actually use those sources.` : ""}`

    if (body.dualMode) {
      const [result1, result2] = await Promise.all([
        client.chat.completions.create({
          model: modelId,
          messages: [
            { role: "system", content: systemPrompt },
            ...truncatedMessages.map((m) => ({ role: m.role, content: m.content })),
          ],
          temperature: 0.5,
          max_tokens: 800,
        }),
        client.chat.completions.create({
          model: modelId,
          messages: [
            { role: "system", content: systemPrompt },
            ...truncatedMessages.map((m) => ({ role: m.role, content: m.content })),
          ],
          temperature: 0.8, // Slightly more diverse
          max_tokens: 800,
        }),
      ])

      const reply1 = result1.choices?.[0]?.message?.content?.trim() || ""
      const reply2 = result2.choices?.[0]?.message?.content?.trim() || ""

      if (!reply1 && !reply2) {
        return NextResponse.json(
          { error: "The AI could not generate a reply. Please try again.", code: "EMPTY_REPLY" },
          { status: 500 },
        )
      }

      return NextResponse.json({
        replies: [reply1, reply2],
        isDual: true,
        noteCreationDetected: wantsToCreateNote,
        userRequest: wantsToCreateNote ? lastUserMessage?.content : undefined,
      }, {
        headers: { "X-Cache-Hit": "false" }
      })
    }

    const result = await client.chat.completions.create({
      model: modelId,
      messages: [
        { role: "system", content: systemPrompt },
        ...truncatedMessages.map((m) => ({ role: m.role, content: m.content })),
      ],
      temperature: 0.5,
      max_tokens: 800,
    })
    const reply = result.choices?.[0]?.message?.content?.trim() || ""

    if (!reply) {
      return NextResponse.json(
        { error: "The AI could not generate a reply. Please try again.", code: "EMPTY_REPLY" },
        { status: 500 },
      )
    }

    // Cache simple standalone queries (not real-time info, short conversations)
    if (lastUserMessage && lastUserMessage.role === "user" && !needsRealTime && truncatedMessages.length <= 2) {
      setCachedResponse("chat", lastUserMessage.content, reply)
    }

    // Note: Daily usage already incremented atomically in checkAndIncrementDailyLimitAtomic
    // No additional increment needed here

    return NextResponse.json({
      reply,
      fromCache: false,
      noteCreationDetected: wantsToCreateNote,
      userRequest: wantsToCreateNote ? lastUserMessage?.content : undefined,
    }, {
      headers: { "X-Cache-Hit": "false" }
    })
  } catch (error) {
    console.error("Error in AI chat route:", error)
    return NextResponse.json(
      { error: "Something went wrong while processing your chat. Please try again.", code: "CHAT_ERROR" },
      { status: 500 },
    )
  }
}

