import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import {
  getChatSessionById,
  updateChatSession,
  deleteChatSession,
  ChatMessage,
} from "@/lib/auth/firestore"
import { getFirestoreClient } from "@/lib/auth/firestore"
import { getIdempotencyResult, storeIdempotencyResult } from "@/lib/concurrency"

/**
 * GET /api/chat-sessions/[id]
 * Fetch a specific chat session
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    const { id } = await params
    const chatSession = await getChatSessionById(id, session.user.id)

    if (!chatSession) {
      return NextResponse.json(
        { error: "Chat session not found" },
        { status: 404 }
      )
    }

    return NextResponse.json({ chatSession })
  } catch (error) {
    console.error("Error fetching chat session:", error)
    return NextResponse.json(
      { error: "Failed to fetch chat session" },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/chat-sessions/[id]
 * Update a chat session (title or messages)
 * 
 * ATOMIC MESSAGE APPENDS: If messages array is provided, uses Firestore
 * FieldValue.arrayUnion() to atomically append rather than replacing
 * the entire array. This prevents message loss in concurrent updates.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    const { id } = await params
    const body = await request.json()
    const { title, messages, idempotencyKey } = body

    // Check idempotency - prevent duplicate message appends on retry
    if (idempotencyKey) {
      const cached = await getIdempotencyResult(session.user.id, idempotencyKey)
      if (cached) {
        return NextResponse.json({ chatSession: cached })
      }
    }

    // Verify session belongs to user
    const chatSession = await getChatSessionById(id, session.user.id)
    if (!chatSession) {
      return NextResponse.json(
        { error: "Chat session not found or unauthorized" },
        { status: 404 }
      )
    }

    const db = getFirestoreClient()
    const sessionRef = db.collection("chatSessions").doc(id)

    // Use atomic transaction for updates
    const updated = await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(sessionRef)
      
      if (!doc.exists) {
        return null
      }

      const updateData: any = {}

      // Update title if provided
      if (title !== undefined) {
        updateData.title = title
      }

      // Handle messages atomically
      if (messages !== undefined && Array.isArray(messages)) {
        // Check if we're appending (new messages) or replacing (full sync)
        const existingMessages = doc.data()?.messages || []
        const isAppend = messages.length > existingMessages.length

        if (isAppend) {
          // Append mode: only add new messages
          const newMessages = messages.slice(existingMessages.length)
          if (newMessages.length > 0) {
            // Use arrayUnion for atomic append
            updateData.messages = require("firebase-admin").firestore.FieldValue.arrayUnion(...newMessages)
          }
        } else {
          // Full sync mode (e.g., from load): replace entire array
          updateData.messages = messages
        }
      }

      updateData.updatedAt = new Date()

      // Apply update atomically
      transaction.update(sessionRef, updateData)

      return { ...doc.data(), ...updateData }
    })

    if (!updated) {
      return NextResponse.json(
        { error: "Chat session not found or unauthorized" },
        { status: 404 }
      )
    }

    // Store idempotency result for future retries
    if (idempotencyKey) {
      await storeIdempotencyResult(session.user.id, idempotencyKey, updated)
    }

    return NextResponse.json({ chatSession: updated })
  } catch (error) {
    console.error("Error updating chat session:", error)
    return NextResponse.json(
      { error: "Failed to update chat session" },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/chat-sessions/[id]
 * Delete a chat session
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      )
    }

    const { id } = await params
    const success = await deleteChatSession(id, session.user.id)

    if (!success) {
      return NextResponse.json(
        { error: "Chat session not found or unauthorized" },
        { status: 404 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting chat session:", error)
    return NextResponse.json(
      { error: "Failed to delete chat session" },
      { status: 500 }
    )
  }
}
