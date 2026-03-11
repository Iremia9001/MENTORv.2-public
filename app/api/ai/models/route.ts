import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"

// Lists available Groq models via REST
// GET /api/ai/models
export async function GET() {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    // Hardcoded list of allowed models
    const allowedModels = [
      "groq/compound",
      "groq/compound-mini",
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "openai/gpt-oss-120b",
      "openai/gpt-oss-20b"
    ]

    return NextResponse.json({ models: allowedModels })
  } catch (error) {
    console.error("Error returning Groq models:", error)
    return NextResponse.json({ error: "Unexpected error" }, { status: 500 })
  }
}
