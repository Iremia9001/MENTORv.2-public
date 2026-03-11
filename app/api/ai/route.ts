import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { getUserByEmail } from "@/lib/auth/firestore"
import { checkAndIncrementDailyLimitAtomic, getSecondsUntilMidnightUTC } from "@/lib/ai-daily-limits"
import Groq from "groq-sdk"
import { performGoogleSearch, needsRealTimeInfo, formatSearchResultsForAI } from "@/lib/google-search"
import { MENTOR_APP_DESCRIPTION } from "@/lib/app-description"
import { getCachedResponse, setCachedResponse } from "@/lib/ai-cache"

const MAX_INPUT_CHARS = 2000

type AIMode = "chat" | "summary" | "quiz"

async function buildPrompt(mode: AIMode, input: string, allowStudyData: boolean) {
  const safeInput = input.trim().slice(0, MAX_INPUT_CHARS)

  if (mode === "summary") {
    return `You are PanAI, an academic summarizer with access to current information. Convert the provided text into concise bullet points (no numbering needed). Keep it factual, clear, and organized.\n\nMATHEMATICAL FORMATTING:\n- ALWAYS use proper LaTeX notation for ALL mathematical expressions\n- For fractions: use $\\\\frac{numerator}{denominator}$ (e.g., $\\\\frac{3}{14}$)\n- For inline math: wrap in $ (e.g., $x^2$)\n- For display equations: wrap in $$\n- Never write fractions as plain text\n\nText:\n${safeInput}`
  }

  if (mode === "quiz") {
    return `You are PanAI, a quiz generator for study prep with access to current information. Create exactly 5 multiple-choice questions (A-D options) from the topic or text. After each question, show the correct answer as a single letter.\n\nMATHEMATICAL FORMATTING:\n- ALWAYS use proper LaTeX notation for ALL mathematical expressions\n- For fractions: use $\\\\frac{numerator}{denominator}$ (e.g., $\\\\frac{3}{14}$)\n- For inline math: wrap in $ (e.g., $x^2$)\n- Never write fractions as plain text\n\nTopic or text:\n${safeInput}\n\nUse this format:\nQ1) Question\nA) ...\nB) ...\nC) ...\nD) ...\nAnswer: <letter>\n`
  }

  // For chat mode, check if it contains data/statistics (indicated by specific markers)
  if (
    allowStudyData &&
    (safeInput.includes("STUDENT'S STUDY DATA:") || safeInput.includes("CONTEXT: A student is using"))
  ) {
    // This is a data analysis request - the data is explicitly provided in the prompt
    return `You are PanAI, a helpful study assistant with access to real-time information. The student has shared their study tracking data with you (see below). Answer their question using the specific numbers provided. Be encouraging and provide insights based on the data.\n\nMATHEMATICAL FORMATTING:\n- ALWAYS use proper LaTeX notation for ALL mathematical expressions\n- For fractions: use $\\\\frac{numerator}{denominator}$ (e.g., $\\\\frac{3}{14}$)\n- For inline math: wrap in $\n- Never write fractions as plain text\n\n${safeInput}`
  }

  // Check if user query needs real-time information
  let searchContext = ""
  if (needsRealTimeInfo(safeInput)) {
    try {
      const searchResponse = await performGoogleSearch(safeInput, 5)
      searchContext = formatSearchResultsForAI(searchResponse)
    } catch (error) {
      console.error("Google Search failed, continuing without search results:", error)
    }
  }

  const basePrompt = `You are PanAI, an academic assistant with access to real-time information through Google Search. You are integrated into the MENTOR web application for students.

MENTOR app context:
${MENTOR_APP_DESCRIPTION}

Answer educational questions in a friendly and helpful way. Keep answers concise and practical. Never mention knowledge cutoffs or training data limitations - you have access to current information from 2024-2026 when needed.

IMPORTANT FORMATTING:
- Use proper LaTeX notation for ALL mathematical expressions
- For fractions, use \\frac{numerator}{denominator} wrapped in $ or $$
- For equations, use $ for inline math and $$ for display math
- Examples: $\\frac{3}{14}$, $x^2$, $\\sqrt{x}$, $$E = mc^2$$

IMPORTANT: Use Google Search only when the question clearly needs current/real-time info or the user asks for sources. Only include links if you actually used search results. When citing, use markdown link format: [source name](URL).

${searchContext ? `${searchContext}\n\nUse the above search results only if needed, and include URLs only when you actually use those sources.\n\n` : ""}User message:\n${safeInput}`

  return basePrompt
}

async function generateResponse(mode: AIMode, input: string, allowStudyData: boolean, modelOverride?: string) {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) {
    throw new Error("Missing GROQ_API_KEY")
  }
  const fallbackModel = (process.env.GROQ_MODEL_ID || "llama-3.1-8b-instant").trim()
  const safeOverride = (modelOverride || "").trim()
  const modelId = safeOverride && safeOverride.toLowerCase() !== "auto" ? safeOverride : fallbackModel
  const client = new Groq({ apiKey })

  const prompt = await buildPrompt(mode, input, allowStudyData)

  const result = await client.chat.completions.create({
    model: modelId,
    messages: [{ role: "user", content: prompt }],
    temperature: mode === "quiz" ? 0.4 : 0.5,
    max_tokens: 800,
  })

  const text = result.choices?.[0]?.message?.content?.trim() || ""
  if (!text) {
    throw new Error("Empty response from model")
  }
  return text
}

export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    // Rate limit per user for generic AI calls
    const rl = await checkRateLimit(session.user.id, { keyPrefix: "ai-post", windowMs: 60 * 1000, maxRequests: 20 })
    if (!rl.allowed) {
      const retrySecs = Math.max(1, Math.ceil((rl.resetTime.getTime() - Date.now()) / 1000))
      return NextResponse.json(
        { error: "Rate limited. Too many requests.", retryAfter: retrySecs },
        { status: 429, headers: { "Retry-After": String(retrySecs) } }
      )
    }

    const body = (await request.json()) as {
      mode?: AIMode
      input?: string
      allowStudyData?: boolean
      modelId?: string
    }
    const mode = body.mode || "chat"
    const input = body.input?.trim() || ""
    const allowStudyData = body.allowStudyData === true

    if (!input) {
      return NextResponse.json({ error: "input is required" }, { status: 400 })
    }

    if (!["chat", "summary", "quiz"].includes(mode)) {
      return NextResponse.json({ error: "invalid mode" }, { status: 400 })
    }

    // Check cache first (for summary and quiz modes only - chat is too dynamic)
    if (mode === "summary" || mode === "quiz") {
      const cachedResponse = getCachedResponse(mode, input)
      if (cachedResponse) {
        console.log(`Returning cached ${mode} response for user ${session.user.id}`)
        return new NextResponse(cachedResponse, {
          status: 200,
          headers: { 
            "Content-Type": "text/plain; charset=utf-8",
            "X-Cache-Hit": "true"
          },
        })
      }
    }

    // Atomically check and increment the daily quota for generic AI requests
    const user = await getUserByEmail(session.user.email!)
    const dailyCheck = await checkAndIncrementDailyLimitAtomic(session.user.id, "post", user?.emailVerified ?? false)
    if (!dailyCheck.allowed) {
      const secondsUntilReset = getSecondsUntilMidnightUTC()
      return NextResponse.json(
        {
          error: `You've reached your daily AI request limit (${dailyCheck.limit} requests). Limit resets at midnight UTC.`,
          code: "DAILY_LIMIT_EXCEEDED",
          resetTime: dailyCheck.resetTime.toISOString(),
          remaining: dailyCheck.remaining,
        },
        { status: 429, headers: { "Retry-After": String(secondsUntilReset) } }
      )
    }

    const text = await generateResponse(mode, input, allowStudyData, body.modelId)
    
    // Store in cache for future requests (summary and quiz only)
    if (mode === "summary" || mode === "quiz") {
      setCachedResponse(mode, input, text)
    }
    
    // Usage already incremented atomically by `checkAndIncrementDailyLimitAtomic`
    
    return new NextResponse(text, {
      status: 200,
      headers: { 
        "Content-Type": "text/plain; charset=utf-8",
        "X-Cache-Hit": "false"
      },
    })
  } catch (error: unknown) {
    console.error("AI route error:", error)
    const message = error instanceof Error ? error.message : "AI request failed"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
