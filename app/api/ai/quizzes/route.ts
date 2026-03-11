import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { getUserByEmail, getFirestoreClient } from "@/lib/auth/firestore"
import { checkAndIncrementDailyLimitAtomic, getSecondsUntilMidnightUTC } from "@/lib/ai-daily-limits"
import Groq from "groq-sdk"
import type { GenerateQuizParams } from "@/lib/ai"

type QuizRequestBody = GenerateQuizParams

/**
 * Ensure the quiz has exactly the requested number of questions.
 * - If there are more questions, extra ones are trimmed.
 * - If there are fewer (but at least 1), existing questions are repeated
 *   in order until the desired count is reached.
 * This guarantees a strict question count like 5, 15, or 25.
 */
function normalizeQuestionsCount(questions: unknown, desiredCount: number) {
  if (!Array.isArray(questions) || desiredCount <= 0) return []

  const base = questions.filter((q) => q != null)
  if (base.length === 0) return []

  // NOTE: We no longer repeat questions. 
  // If base.length < desiredCount, we just return all unique questions we have.
  // If base.length > desiredCount, we trim to desiredCount.
  return base.slice(0, desiredCount)
}

/**
 * Validate and normalize a single question so it has enough options.
 * - Identification: at least 1 option (use correctAnswer as option if missing).
 * - Multiple-choice / true-false: at least 2 options.
 * Returns the question with normalized options, or null if it cannot be fixed.
 */
function normalizeQuestionOptions(q: any): any | null {
  if (!q || typeof q !== "object") return null
  const type =
    q.type === "identification"
      ? "identification"
      : q.type === "true-false"
        ? "true-false"
        : "multiple-choice"
  const minOptions = type === "identification" ? 1 : 2

  let options: string[] = []
  if (Array.isArray(q.options)) {
    options = q.options.map((o: any) => String(o)).filter((o: any) => o && o.trim())
  } else if (q.options && typeof q.options === "object") {
    options = Object.values(q.options).map((o: any) => String(o)).filter((o: any) => o && o.trim())
  }

  // For identification questions, use correctAnswer as fallback
  if (type === "identification" && options.length < 1 && q.correctAnswer != null) {
    options = [String(q.correctAnswer)]
  }

  // For true-false, create default options if missing
  if (type === "true-false" && options.length < 2) {
    options = ["True", "False"]
    // Ensure correctAnswer is valid for true-false
    if (typeof q.correctAnswer !== "boolean" && typeof q.correctAnswer !== "number") {
      q.correctAnswer = Math.random() > 0.5
    }
  }

  // For multiple-choice, create default options if missing
  if (type === "multiple-choice" && options.length < minOptions) {
    const defaultOptions = ["Option A", "Option B", "Option C", "Option D"]
    options = defaultOptions
    // Ensure correctAnswer is within range
    if (typeof q.correctAnswer !== "number" || q.correctAnswer < 0 || q.correctAnswer >= options.length) {
      q.correctAnswer = 0
    }
  }

  if (options.length < minOptions) return null

  let correctAnswer = q.correctAnswer
  if (type === "identification") {
    // Identification must have string answer. If AI returned index, map to option
    if (typeof correctAnswer === "number" && options[correctAnswer]) {
      correctAnswer = options[correctAnswer]
    } else if (typeof correctAnswer === "number") {
      correctAnswer = options[0]
    }
    // Clean identification answers from generic terms
    const forbidden = ["all of the above", "none of the above", "all choices", "both a and b"]
    if (typeof correctAnswer === "string" && forbidden.some(f => correctAnswer.toLowerCase().includes(f))) {
      // If the answer is generic, this question is bad for identification. 
      // Force it to be more specific or null it out
      if (options.length > 1 && !forbidden.some(f => options[0].toLowerCase().includes(f))) {
        correctAnswer = options[0]
      } else {
        return null // Reject bad identification
      }
    }
  } else if (typeof correctAnswer === "number") {
    correctAnswer = Math.max(0, Math.min(correctAnswer, options.length - 1))
  }

  return { ...q, options, correctAnswer, type }
}

/**
 * Fetch user-created questions for a specific note
 */
async function fetchUserCreatedQuestions(
  db: FirebaseFirestore.Firestore,
  userId: string,
  noteId: string,
) {
  try {
    const snapshot = await db
      .collection("users")
      .doc(userId)
      .collection("customQuizzes")
      .where("noteId", "==", noteId)
      .get()

    const userQuestions: any[] = []

    snapshot.docs.forEach((doc) => {
      const data = doc.data()
      if (data.questions && Array.isArray(data.questions)) {
        // Convert user-created question format to AI format
        data.questions.forEach((q: any) => {
          userQuestions.push({
            type: "multiple-choice",
            question: q.question,
            options: q.options || [],
            correctAnswer: q.correctOptionIndex || 0,
            explanation: q.explanation || "",
            source: "user-created" // Mark as user-created
          })
        })
      }
    })

    return userQuestions
  } catch (error) {
    console.error("Error fetching user-created questions:", error)
    return []
  }
}

/**
 * Shuffle array using Fisher-Yates algorithm
 */
function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

/**
 * Mix user-created questions with AI-generated questions
 */
function mixQuestions(aiQuestions: any[], userQuestions: any[], totalNeeded: number) {
  // If no user questions, just return AI questions
  if (userQuestions.length === 0) {
    return normalizeQuestionsCount(aiQuestions, totalNeeded)
  }

  // Calculate how many of each type to include
  const userQuestionsToInclude = Math.min(userQuestions.length, Math.ceil(totalNeeded * 0.3)) // 30% user questions
  const aiQuestionsToInclude = totalNeeded - userQuestionsToInclude

  // Select random subset of user questions
  const selectedUserQuestions = shuffleArray(userQuestions).slice(0, userQuestionsToInclude)

  // Select AI questions
  const selectedAiQuestions = aiQuestions.slice(0, aiQuestionsToInclude)

  // Combine and shuffle to mix them naturally
  const combined = shuffleArray([...selectedAiQuestions, ...selectedUserQuestions])

  return combined
}

export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    // Rate limit quizzes generation: limit to 5/min per user
    const rl = await checkRateLimit(session.user.id, { keyPrefix: "ai-quiz", windowMs: 60 * 1000, maxRequests: 5 })
    if (!rl.allowed) {
      const retrySecs = Math.max(1, Math.ceil((rl.resetTime.getTime() - Date.now()) / 1000))
      return NextResponse.json(
        { error: "Rate limit exceeded. Try again later.", retryAfter: retrySecs },
        { status: 429, headers: { "Retry-After": String(retrySecs) } }
      )
    }

    // Check daily quota for quiz generations (ATOMIC check + increment)
    const user = await getUserByEmail(session.user.email!)
    const dailyCheck = await checkAndIncrementDailyLimitAtomic(session.user.id, "quiz", user?.emailVerified ?? false)
    if (!dailyCheck.allowed) {
      const secondsUntilReset = getSecondsUntilMidnightUTC()
      return NextResponse.json(
        {
          error: `You've reached your daily quiz limit (${dailyCheck.limit} quizzes). Limit resets at midnight UTC.`,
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

    const body = (await request.json()) as QuizRequestBody

    if (!body.noteContent || !body.noteContent.trim()) {
      return NextResponse.json(
        { error: "noteContent is required to generate a quiz", code: "INVALID_REQUEST" },
        { status: 400 },
      )
    }

    const db = getFirestoreClient()

    const client = new Groq({ apiKey })
    const modelId = (process.env.GROQ_MODEL_ID || "llama-3.3-70b-versatile").trim()

    const quizType = body.quizType || "multiple-choice"
    const difficulty = body.difficulty || "medium"
    const quizTypes = (body.quizTypes && body.quizTypes.length > 0)
      ? body.quizTypes
      : quizType === "mixed"
        ? ["multiple-choice", "true-false", "identification"]
        : [quizType]
    const quizTypesKey = quizTypes.slice().sort().join("|")
    const numQuestions = Math.min(Math.max(body.numQuestions ?? 10, 4), 50)

    const systemPrompt = `You are an AI that generates high-quality quiz questions from study notes.
You MUST respond with ONLY valid JSON, no additional text.

MATHEMATICAL FORMATTING:
- ALWAYS use proper LaTeX notation for ALL mathematical expressions in questions, options, and explanations
- For fractions: use $\\frac{numerator}{denominator}$ (e.g., $\\frac{3}{14}$)
- For inline math: wrap in $ (e.g., $x^2 + y^2 = r^2$)
- For display equations: wrap in $$ (e.g., $$E = mc^2$$)
- For roots: use $\\sqrt{x}$
- Never write fractions as plain text like "3/14" - always use LaTeX

QUESTION QUALITY:
- ${difficulty === "easy" ? "Create simple, straightforward questions testing basic recall and understanding" : difficulty === "hard" ? "Create challenging questions requiring deep analysis, application, and critical thinking" : "Create moderately challenging questions testing comprehension and application"}
- Ensure questions are clear, unambiguous, and relevant to the note content
- Provide helpful explanations that reinforce learning`

    const userPrompt = `
Create exactly ${numQuestions} ${quizType === "mixed" ? "mixed-type" : quizType} quiz questions at ${difficulty} difficulty level from the note titled "${body.noteTitle || "Study Note"
      }".

REQUIRED TYPES TO INCLUDE: ${quizTypes.join(", ")}
Distribute questions as evenly as possible among these types.

CRITICAL REQUIREMENTS:
- EVERY question MUST have an "options" array
- Multiple-choice questions MUST have exactly 4 options
- True-false questions MUST have ["True", "False"]
- Identification questions MUST have at least 1 option
- All options must be non-empty strings
- correctAnswer MUST be valid: for multiple-choice it's 0-3, for true-false it's a boolean, for identification it's a specific string from the note
- Identification questions MUST NEVER have "All of the above", "None of the above", or similar generic phrasing as the answer or options. They must be specific terms or concepts.
- SOURCE PRIORITY: Prioritize information found in the Note Content. However, if the note content contains a factual error compared to general academic knowledge, you MUST still generate the question based on the note but include a "NOTE ERROR FLAG" in the explanation explaining the correct fact.
- DOUBLE-CHECK: Before finalizing, verify that the correctAnswer exactly matches the explanation provided. If there is a mismatch, fix the correctAnswer index/value.
- INCONSISTENCY GUARD: Ensure that the correctAnswer for identification is not an option list but the single correct term.

You MUST respond with ONLY valid JSON, no markdown, no extra text:
{
  "questions": [
    {
      "type": "multiple-choice",
      "question": "What does X mean?",
      "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
      "correctAnswer": 0,
      "explanation": "Explanation here"
    },
    {
      "type": "true-false",
      "question": "Is X true?",
      "options": ["True", "False"],
      "correctAnswer": true,
      "explanation": "Explanation here"
    },
    {
      "type": "identification",
      "question": "What is X?",
      "options": ["correct answer"],
      "correctAnswer": "correct answer",
      "explanation": "Explanation here"
    }
  ]
}

Note content:
${body.noteContent}`.slice(0, 10000)

    // Basic caching by note/user/quizType/quizTypes/difficulty/numQuestions.
    // Transitional: support both string and legacy numeric noteId.
    if (body.noteId != null) {
      const noteIdStr = String(body.noteId)
      const noteIdNum = Number(noteIdStr)
      const noteIdCandidates: Array<string | number> = [noteIdStr]
      if (Number.isFinite(noteIdNum)) noteIdCandidates.push(noteIdNum)

      const snapshots = await Promise.all(
        noteIdCandidates.map((noteId) =>
          db
            .collection("quizzes")
            .where("userId", "==", session.user.id)
            .where("noteId", "==", noteId)
            .where("quizType", "==", quizType)
            .where("quizTypesKey", "==", quizTypesKey)
            .where("difficulty", "==", difficulty)
            .where("numQuestions", "==", numQuestions)
            .orderBy("createdAt", "desc")
            .limit(1)
            .get(),
        ),
      )

      const latestDoc =
        snapshots
          .flatMap((s) => s.docs)
          .sort((a, b) => {
            const aDate = a.data().createdAt?.toDate?.() ?? a.data().createdAt ?? new Date(0)
            const bDate = b.data().createdAt?.toDate?.() ?? b.data().createdAt ?? new Date(0)
            return bDate.getTime() - aDate.getTime()
          })[0] ?? null

      if (latestDoc) {
        const cached = latestDoc.data()
        if (cached.questions && Array.isArray(cached.questions)) {
          const validatedCached = (cached.questions as any[])
            .map(normalizeQuestionOptions)
            .filter((q): q is any => q != null)
          if (validatedCached.length > 0) {
            let finalQuestions = validatedCached
            let hasUserQuestions = false

            if (session.user.id) {
              const userQuestions = await fetchUserCreatedQuestions(db, session.user.id, noteIdStr)

              if (userQuestions.length > 0) {
                finalQuestions = mixQuestions(validatedCached, userQuestions, numQuestions)
                hasUserQuestions = true
              } else {
                finalQuestions = normalizeQuestionsCount(validatedCached, numQuestions)
              }
            } else {
              finalQuestions = normalizeQuestionsCount(validatedCached, numQuestions)
            }

            if (finalQuestions.length > 0) {
              return NextResponse.json({
                questions: finalQuestions,
                cached: true,
                quizId: latestDoc.id,
                hasUserQuestions,
              })
            }
          }
        }
      }
    }

    const completion = await client.chat.completions.create({
      model: modelId,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.5,
      max_tokens: 3000,
      response_format: { type: "json_object" },
    })

    const raw = completion.choices[0]?.message?.content
    if (!raw) {
      return NextResponse.json(
        { error: "Failed to generate quiz" },
        { status: 500 },
      )
    }

    let parsed: any
    try {
      parsed = JSON.parse(raw)
    } catch (error) {
      console.error("Failed to parse AI response:", raw)
      return NextResponse.json(
        { error: "AI response could not be parsed" },
        { status: 500 },
      )
    }

    const rawQuestions = parsed.questions || []
    console.log(`Generated ${rawQuestions.length} raw questions`)

    let aiQuestions = rawQuestions
      .map((q: any, idx: number) => {
        const normalized = normalizeQuestionOptions(q)
        if (!normalized) {
          console.warn(`Question ${idx} failed normalization:`, q)
        }
        return normalized
      })
      .filter((q: any): q is any => q !== null)

    console.log(`After normalization: ${aiQuestions.length} valid questions`)
    if (aiQuestions.length === 0) {
      console.error("No valid questions after validation. Raw questions:", rawQuestions)
      return NextResponse.json(
        { error: "No valid questions after validation. Each question needs enough options (identification: 1+, multiple-choice/true-false: 2+)." },
        { status: 400 },
      )
    }

    // Fetch and mix user-created questions if noteId is provided
    let finalQuestions = aiQuestions
    let hasUserQuestions = false

    if (body.noteId != null && session.user.id) {
      const noteIdStr = String(body.noteId)
      const userQuestions = await fetchUserCreatedQuestions(db, session.user.id, noteIdStr)

      if (userQuestions.length > 0) {
        // Mix user questions with AI questions
        finalQuestions = mixQuestions(aiQuestions, userQuestions, numQuestions)
        hasUserQuestions = true
        console.log(`Mixed ${userQuestions.length} user questions with AI questions`)
      } else {
        // No user questions, just normalize AI questions
        finalQuestions = normalizeQuestionsCount(aiQuestions, numQuestions)
      }
    } else {
      // No noteId or email, just normalize AI questions
      finalQuestions = normalizeQuestionsCount(aiQuestions, numQuestions)
    }

    if (finalQuestions.length === 0) {
      return NextResponse.json(
        { error: "Failed to generate quiz questions" },
        { status: 500 },
      )
    }

    if (body.noteId != null) {
      const noteIdStr = String(body.noteId)
      const now = new Date()
      const docRef = await db.collection("quizzes").add({
        userId: session.user.id,
        noteId: noteIdStr,
        quizType,
        quizTypes,
        quizTypesKey,
        difficulty,
        numQuestions,
        questions: finalQuestions,
        hasUserQuestions, // Track if user questions were included
        createdAt: now,
      })

      // Note: Daily usage already incremented atomically in checkAndIncrementDailyLimitAtomic
      // No additional increment needed here

      return NextResponse.json({
        questions: finalQuestions,
        cached: false,
        quizId: docRef.id,
        hasUserQuestions // Let frontend know user questions were mixed in
      })
    }

    // Note: Daily usage already incremented atomically in checkAndIncrementDailyLimitAtomic
    // No additional increment needed here

    return NextResponse.json({ questions: finalQuestions, cached: false })
  } catch (error) {
    console.error("Error generating quiz:", error)
    return NextResponse.json(
      { error: "Internal server error while generating quiz" },
      { status: 500 },
    )
  }
}

