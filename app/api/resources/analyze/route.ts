import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { checkRateLimit } from "@/lib/auth/rate-limit"
import { checkAndIncrementDailyLimitAtomic } from "@/lib/ai-daily-limits"
import Groq from "groq-sdk"

export async function POST(request: NextRequest) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
        }

        // Rate limit
        const rl = await checkRateLimit(session.user.id, {
            keyPrefix: "ai-analyze",
            windowMs: 60 * 1000,
            maxRequests: 5
        })
        if (!rl.allowed) {
            return NextResponse.json({ error: "Rate limited" }, { status: 429 })
        }

        const { title, description, url } = await request.json()

        if (!title || !url) {
            return NextResponse.json({ error: "Title and URL are required" }, { status: 400 })
        }

        // Daily limit check
        const dailyCheck = await checkAndIncrementDailyLimitAtomic(session.user.id, "post", true)
        if (!dailyCheck.allowed) {
            return NextResponse.json({ error: "Daily AI limit reached" }, { status: 429 })
        }

        const apiKey = process.env.GROQ_API_KEY
        const client = new Groq({ apiKey })

        const prompt = `Analyze this search result for a student.
Title: ${title}
Description: ${description}
URL: ${url}

Provide the analysis in JSON format:
{
  "academicCredibility": <number 1-100>,
  "prerequisites": [<string>, ...],
  "mentorVerdict": <string (max 120 chars)>,
  "readingLevel": "Introductory" | "Intermediate" | "Advanced"
}

Focus on academic reliability and educational value.`

        const result = await client.chat.completions.create({
            model: process.env.GROQ_MODEL_ID || "llama-3.1-8b-instant",
            messages: [{ role: "user", content: prompt }],
            response_format: { type: "json_object" },
            temperature: 0.3,
        })

        const analysis = JSON.parse(result.choices?.[0]?.message?.content || "{}")

        return NextResponse.json(analysis)
    } catch (error) {
        console.error("AI Analysis Error:", error)
        return NextResponse.json({ error: "Failed to analyze resource" }, { status: 500 })
    }
}
