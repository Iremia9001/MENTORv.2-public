import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { getUserByEmail, getFirestoreClient } from "@/lib/auth/firestore"
import { checkAndIncrementDailyLimitAtomic, getSecondsUntilMidnightUTC } from "@/lib/ai-daily-limits"
import Groq from "groq-sdk"
import type { SummaryStyle } from "@/lib/ai"

type SummarizeBody = {
  noteContent?: string
  noteTitle?: string
  lengthLabel?: string
  style?: SummaryStyle
  noteId?: number
}

function buildPrompt(body: SummarizeBody) {
  const title = body.noteTitle || "Study Material"
  const lengthLabel = body.lengthLabel || "medium"
  const content = body.noteContent || ""
  const style = body.style || "bullet-points"

  let styleInstructions = ""
  let templateExample = ""

  if (style === "paragraph") {
    styleInstructions = `
- Output as flowing narrative paragraphs using <p> tags.
- Do NOT use bullet points or lists.
- Avoid rigid section headings like "Overview" or "Definitions"; instead, weave the information into a cohesive story or explanation.
- Focus on clarity and readability.`
    templateExample = `
<h2>${title}</h2>
<p>[Start with a comprehensive overview...]</p>
<p>[Dive into the core concepts and definitions within a natural flow...]</p>
<p>[Incorporate examples and practical applications...]</p>
<p>[Discuss challenges or future opportunities as part of the narrative...]</p>
<p>[End with an impactful conclusion summary...]</p>`
  } else if (style === "bullet-points") {
    styleInstructions = `
- Use a list-heavy structure focusing on key takeaways.
- Use <ul> and <li> tags for all main points.
- Use <strong> for terms and headers within list items.`
    templateExample = `
<h2>${title}</h2>
<h3>Main Takeaways</h3>
<ul>
<li><strong>[Topic]</strong>: [Broad explanation]
  <ul>
    <li>[Supporting detail or key point]</li>
    <li>[Supporting detail or key point]</li>
  </ul>
</li>
<li><strong>[Topic]</strong>: [Explanation]</li>
</ul>
<h3>Key Details</h3>
<ul>
<li>[Detail 1]</li>
<li>[Detail 2]</li>
</ul>`
  } else {
    // Structured (default behavior)
    styleInstructions = `
- Use these exact sections in this order: Title, Overview, Key Concepts, Definitions, Examples, Challenges and Opportunities, Conclusion
- Mix paragraphs (<p>) and lists (<ul><li>) as appropriate for each section.`
    templateExample = `
<h2>${title}</h2>
<h3>Overview</h3>
<p>[Brief overview paragraph]</p>
<h3>Key Concepts</h3>
<ul>
<li><strong>[Concept]</strong>: [Explanation]</li>
</ul>
<h3>Definitions</h3>
<ul>
<li><strong>[Term]</strong>: [Definition]</li>
</ul>`
  }

  const htmlPrompt = `You are an AI study assistant. Generate an HTML-formatted summary of the following note titled "${title}".

STYLE: ${style.toUpperCase()}
INSTRUCTIONS:
- Output ONLY valid HTML content
- Do NOT use Markdown, code blocks, or explanations
- Do NOT wrap in <html>, <head>, or <body> tags
- Use <h2> for the main title
- Use <h3> for section headings (if applicable)
- Use <p> for paragraphs
- Use <ul> and <li> for lists
- Use <strong> for emphasis
${styleInstructions}

STRICT CONTENT CONTROL:
- ONLY summarize the provided note content. 
- DO NOT add definitions, examples, or formulas that are not present in the note.
- If the note does not contain mathematical expressions, OMIT all LaTeX/math formatting.
- If the note does not contain specific "Challenges" or "Definitions", OMIT those sections even if the template suggests them.
- Accuracy is paramount. Do NOT hallucinate.

MATHEMATICAL FORMATTING (ONLY if math is present in the note):
- Use proper LaTeX notation for ALL mathematical expressions
- For fractions: use $\\frac{numerator}{denominator}$
- For inline math: wrap in $ (e.g., $x^2 + y^2 = r^2$)
- For display equations: wrap in $$ (e.g., $$E = mc^2$$)
- For roots: use $\\sqrt{x}$

Generate a ${lengthLabel} ${style} summary.

Note content:
${content}`.slice(0, 8000)

  return htmlPrompt
}

export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    // Rate limit: summaries are expensive — limit to 10/min per user
    const rl = await checkRateLimit(session.user.id, { keyPrefix: "ai-summary", windowMs: 60 * 1000, maxRequests: 10 })
    if (!rl.allowed) {
      const retrySecs = Math.max(1, Math.ceil((rl.resetTime.getTime() - Date.now()) / 1000))
      return NextResponse.json(
        { error: "Rate limit exceeded. Try again later.", retryAfter: retrySecs },
        { status: 429, headers: { "Retry-After": String(retrySecs) } }
      )
    }

    // Check daily quota for summary generations (ATOMIC check + increment)
    const user = await getUserByEmail(session.user.email!)
    const dailyCheck = await checkAndIncrementDailyLimitAtomic(session.user.id, "summary", user?.emailVerified ?? false)
    if (!dailyCheck.allowed) {
      const secondsUntilReset = getSecondsUntilMidnightUTC()
      return NextResponse.json(
        {
          error: `You've reached your daily summary limit (${dailyCheck.limit} summaries). Limit resets at midnight UTC.`,
          code: "DAILY_LIMIT_EXCEEDED",
          resetTime: dailyCheck.resetTime.toISOString(),
          remaining: dailyCheck.remaining,
        },
        { status: 429, headers: { "Retry-After": String(secondsUntilReset) } }
      )
    }

    const apiKey = process.env.GROQ_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI service is not configured. Please contact support.", code: "AI_NOT_CONFIGURED" },
        { status: 500 },
      )
    }

    const body = (await request.json()) as SummarizeBody
    const activeStyle = body.style || "bullet-points"
    const activeLength = body.lengthLabel || "medium"

    if (!body.noteContent || !body.noteContent.trim()) {
      return NextResponse.json(
        { error: "noteContent is required to generate a summary", code: "INVALID_REQUEST" },
        { status: 400 },
      )
    }

    const contentLength = body.noteContent.trim().length

    const db = getFirestoreClient()

    // Basic caching: reuse most recent summary for same note/user/length/style
    const numericNoteId = Number(body.noteId)
    if (body.noteId != null && !isNaN(numericNoteId)) {
      try {
        const snapshot = await db
          .collection("summaries")
          .where("userId", "==", session.user.id)
          .where("noteId", "==", numericNoteId)
          .where("style", "==", activeStyle)
          .where("lengthLabel", "==", activeLength)
          .where("noteContentLength", "==", contentLength)
          .limit(1)
          .get()

        if (!snapshot.empty) {
          const cached = snapshot.docs[0].data()
          if (cached.summary) {
            console.log(`[AI][Summarize] Cache hit for note ${numericNoteId} (style: ${activeStyle}, length: ${activeLength})`)
            return NextResponse.json({ summary: cached.summary, cached: true })
          }
        }
      } catch (dbError) {
        console.error("[AI][Summarize] Firestore cache query failed:", dbError)
        // Continue to AI generation if cache fails
      }
    } else if (body.noteId != null) {
      console.warn(`[AI][Summarize] Invalid noteId provided: ${body.noteId}`)
    }

    const prompt = buildPrompt(body)
    const client = new Groq({ apiKey })
    const modelId = (process.env.GROQ_MODEL_ID || "llama-3.1-8b-instant").trim()

    // Dynamically adjust max_tokens based on requested length
    let maxTokens = 512
    if (activeLength.includes("long")) maxTokens = 1500
    else if (activeLength.includes("words")) {
      const customWords = parseInt(activeLength.split(" ")[0])
      if (!isNaN(customWords)) maxTokens = Math.min(2000, Math.max(512, customWords * 2)) // ~2 tokens per word buffer
    } else if (activeLength === "medium") maxTokens = 800

    const response = await client.chat.completions.create({
      model: modelId,
      messages: [
        {
          role: "system",
          content: `You are an AI study assistant that summarizes notes clearly and accurately.
          
ADHERE STRICTLY TO LENGTH:
- if "short" is requested, provide a concise summary (approx 100-200 words).
- if "medium" is requested, provide a detailed summary (approx 300-500 words).
- if "long" is requested, provide an exhaustive summary (approx 800-1200 words).
- if a custom word count is provided, aim for that exact length.

MATHEMATICAL FORMATTING:
- ALWAYS use proper LaTeX notation for ALL mathematical expressions
- For fractions: use $\\\\frac{numerator}{denominator}$ (e.g., $\\\\frac{3}{14}$)\n- For inline math: wrap in $ (e.g., $x^2 + y^2 = r^2$)\n- For display equations: wrap in $$ (e.g., $$E = mc^2$$)\n- For roots: use $\\\\sqrt{x}$\n- Never write fractions as plain text like \"3/14\" - always use LaTeX`
        },
        { role: "user", content: prompt },
      ],
      max_tokens: maxTokens,
      temperature: 0.3,
    })

    const text = response.choices?.[0]?.message?.content?.trim()

    if (!text) {
      return NextResponse.json(
        { error: "Failed to generate summary" },
        { status: 500 },
      )
    }

    // Persist generated summary for future reuse
    if (body.noteId != null && !isNaN(numericNoteId)) {
      try {
        const now = new Date()
        await db.collection("summaries").add({
          userId: session.user.id,
          noteId: numericNoteId,
          summary: text,
          style: activeStyle,
          lengthLabel: activeLength,
          noteContentLength: contentLength,
          createdAt: now,
        })
      } catch (saveError) {
        console.error("[AI][Summarize] Failed to save summary to history:", saveError)
        // Non-blocking for the user
      }
    }

    // Note: Daily usage already incremented atomically in checkAndIncrementDailyLimitAtomic
    // No additional increment needed here

    return NextResponse.json({ summary: text, cached: false })
  } catch (error) {
    console.error("Error generating summary:", error)
    return NextResponse.json(
      { error: "Internal server error while generating summary" },
      { status: 500 },
    )
  }
}

