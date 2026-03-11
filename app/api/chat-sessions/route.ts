import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import {
  getChatSessionsByUserId,
  createChatSession,
  ChatMessage,
} from "@/lib/auth/firestore"

/**
 * GET /api/chat-sessions
 * Fetch all chat sessions for the authenticated user
 */
export async function GET() {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    const chatSessions = await getChatSessionsByUserId(session.user.id)

    return NextResponse.json({ chatSessions })
  } catch (error) {
    console.error("Error fetching chat sessions:", error)
    return NextResponse.json(
      { error: "Failed to fetch chat sessions" },
      { status: 500 }
    )
  }
}

/**
 * POST /api/chat-sessions
 * Create a new chat session for the authenticated user
 */
export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    const body = await request.json()
    const { title, messages } = body

    if (!title || !Array.isArray(messages)) {
      return NextResponse.json(
        { error: "Invalid request body. Title and messages are required." },
        { status: 400 }
      )
    }

    const chatSession = await createChatSession({
      userId: session.user.id,
      title,
      messages: messages as ChatMessage[],
    })

    return NextResponse.json({ chatSession }, { status: 201 })
  } catch (error) {
    console.error("Error creating chat session:", error)
    return NextResponse.json(
      { error: "Failed to create chat session" },
      { status: 500 }
    )
  }
}
