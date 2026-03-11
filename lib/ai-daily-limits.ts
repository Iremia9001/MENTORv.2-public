/**
 * AI Daily Usage Limits
 * Tracks daily usage per user and enforces limits
 * Resets at midnight UTC
 */

import { getFirestoreClient } from "./auth/firestore"
import { getDailyLimit } from "./quota-config"
import { FieldValue } from "firebase-admin/firestore"

type AIEndpoint = "chat" | "summary" | "quiz" | "post"

const db = getFirestoreClient()

/**
 * Get today's date string in UTC
 * Format: "YYYY-MM-DD"
 */
export function getTodayUTC(): string {
  const now = new Date()
  return now.toISOString().split("T")[0]
}

/**
 * Get tomorrow midnight UTC (for Retry-After calculation)
 */
export function getTomorrowMidnightUTC(): Date {
  const tomorrow = new Date()
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  tomorrow.setUTCHours(0, 0, 0, 0)
  return tomorrow
}

/**
 * Get seconds until midnight UTC
 */
export function getSecondsUntilMidnightUTC(): number {
  const now = Date.now()
  const tomorrow = getTomorrowMidnightUTC()
  return Math.ceil((tomorrow.getTime() - now) / 1000)
}

/**
 * Check daily limit for an AI endpoint
 */
export async function checkDailyLimit(
  userId: string,
  endpoint: AIEndpoint,
  emailVerified: boolean
): Promise<{
  allowed: boolean
  used: number
  limit: number
  remaining: number
  resetTime: Date
}> {
  // Get limit based on endpoint and verification status
  const limit = getDailyLimit(endpoint, emailVerified)

  // Get usage document for today
  const today = getTodayUTC()
  const docId = `${userId}_${today}`
  const usageRef = db.collection("aiDailyUsage").doc(docId)
  const usageDoc = await usageRef.get()

  // Determine usage field based on endpoint
  let fieldName: string
  switch (endpoint) {
    case "chat":
      fieldName = "chatMessages"
      break
    case "summary":
      fieldName = "summaryGenerations"
      break
    case "quiz":
      fieldName = "quizGenerations"
      break
    case "post":
      fieldName = "postRequests"
      break
  }

  // Get current usage
  const usage = usageDoc.data() || {}
  const used = usage[fieldName] || 0
  const remaining = Math.max(0, limit - used)

  return {
    allowed: used < limit,
    used,
    limit,
    remaining,
    resetTime: getTomorrowMidnightUTC(),
  }
}

/**
 * ATOMIC: Check and increment daily usage in a single transaction
 * Prevents race condition where two concurrent requests could both pass
 * the limit check and then both increment, exceeding the limit.
 */
export async function checkAndIncrementDailyLimitAtomic(
  userId: string,
  endpoint: AIEndpoint,
  emailVerified: boolean
): Promise<{
  allowed: boolean
  used: number
  limit: number
  remaining: number
  resetTime: Date
  newUsage?: number
}> {
  const limit = getDailyLimit(endpoint, emailVerified)
  const today = getTodayUTC()
  const docId = `${userId}_${today}`
  const usageRef = db.collection("aiDailyUsage").doc(docId)

  // Determine field name
  let fieldName: string
  switch (endpoint) {
    case "chat":
      fieldName = "chatMessages"
      break
    case "summary":
      fieldName = "summaryGenerations"
      break
    case "quiz":
      fieldName = "quizGenerations"
      break
    case "post":
      fieldName = "postRequests"
      break
    default:
      fieldName = "postRequests"
  }

  try {
    const result = await db.runTransaction(async (transaction) => {
      const usageDoc = await transaction.get(usageRef)
      const usage = usageDoc.data() || {}
      const used = usage[fieldName] || 0
      const remaining = Math.max(0, limit - used)

      // Check if within limit
      if (used >= limit) {
        return {
          allowed: false,
          used,
          remaining,
          newUsage: used,
        }
      }

      // Within limit - increment atomically in transaction
      const newUsage = used + 1
      const updateData: any = {
        userId,
        date: today,
        updatedAt: new Date(),
      }
      updateData[fieldName] = newUsage

      transaction.set(usageRef, updateData, { merge: true })

      return {
        allowed: true,
        used,
        remaining: remaining - 1,
        newUsage,
      }
    })

    return {
      allowed: result.allowed,
      used: result.used,
      limit,
      remaining: result.remaining,
      resetTime: getTomorrowMidnightUTC(),
      newUsage: result.newUsage,
    }
  } catch (error) {
    console.error("Error in atomic daily limit operation:", error)
    // Fail open - allow the request but log error
    return {
      allowed: true,
      used: 0,
      limit,
      remaining: limit,
      resetTime: getTomorrowMidnightUTC(),
    }
  }
}

/**
 * Increment daily usage counter
 * Call this after successful AI request
 * DEPRECATED: Use checkAndIncrementDailyLimitAtomic instead for atomicity
 */
export async function incrementDailyUsage(
  userId: string,
  endpoint: AIEndpoint,
  amount: number = 1
): Promise<void> {
  const today = getTodayUTC()
  const docId = `${userId}_${today}`
  const usageRef = db.collection("aiDailyUsage").doc(docId)

  // Determine which field to increment
  let updateData: any = {
    userId,
    date: today,
    updatedAt: new Date(),
  }

  switch (endpoint) {
    case "chat":
      updateData.chatMessages = FieldValue.increment(amount)
      break
    case "summary":
      updateData.summaryGenerations = FieldValue.increment(amount)
      break
    case "quiz":
      updateData.quizGenerations = FieldValue.increment(amount)
      break
    case "post":
      updateData.postRequests = FieldValue.increment(amount)
      break
  }

  // Create if doesn't exist, update if does
  await usageRef.set(updateData, { merge: true })
}

/**
 * Get full daily usage for a user
 */
export async function getDailyUsage(userId: string): Promise<any> {
  const today = getTodayUTC()
  const docId = `${userId}_${today}`
  const usageDoc = await db.collection("aiDailyUsage").doc(docId).get()

  if (!usageDoc.exists) {
    return null
  }

  return usageDoc.data()
}
