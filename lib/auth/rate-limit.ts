/**
 * Distributed rate limiting using Firestore
 * Replaces in-memory rate limiting for multi-server deployments
 */

import { getFirestoreClient } from "./firestore"

export interface RateLimitConfig {
  windowMs: number // Time window in milliseconds
  maxRequests: number // Max requests per window
  keyPrefix: string // Firestore collection/prefix for the rate limit type
}

const DEFAULT_CONFIG: RateLimitConfig = {
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 3,
  keyPrefix: "rate-limits",
}

/**
 * Check rate limit for a given key (email, IP, etc.)
 * Returns true if request is allowed, false if rate limit exceeded
 */
export async function checkRateLimit(
  key: string,
  config: Partial<RateLimitConfig> = {}
): Promise<{ allowed: boolean; remaining: number; resetTime: Date }> {
  const finalConfig = { ...DEFAULT_CONFIG, ...config }
  const db = getFirestoreClient()

  const docId = `${finalConfig.keyPrefix}-${key}`
  const now = Date.now()

  const docRef = db.collection("rateLimits").doc(docId)
  const doc = await docRef.get()

  let record = doc.data() as {
    count: number
    resetTime: number
    createdAt: Date
  } | null

  // If no record or window has expired, create new record
  if (!record || now > record.resetTime) {
    const newResetTime = now + finalConfig.windowMs
    await docRef.set(
      {
        count: 1,
        resetTime: newResetTime,
        createdAt: new Date(),
        lastRequest: new Date(),
      },
      { merge: true }
    )

    return {
      allowed: true,
      remaining: finalConfig.maxRequests - 1,
      resetTime: new Date(newResetTime),
    }
  }

  // Window still active - check if limit exceeded
  if (record.count >= finalConfig.maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetTime: new Date(record.resetTime),
    }
  }

  // Increment counter
  record.count++
  await docRef.update({
    count: record.count,
    lastRequest: new Date(),
  })

  return {
    allowed: true,
    remaining: finalConfig.maxRequests - record.count,
    resetTime: new Date(record.resetTime),
  }
}

/**
 * Reset rate limit for a key (e.g., after successful verification)
 */
export async function resetRateLimit(
  key: string,
  keyPrefix: string = DEFAULT_CONFIG.keyPrefix
): Promise<void> {
  const db = getFirestoreClient()
  const docId = `${keyPrefix}-${key}`
  await db.collection("rateLimits").doc(docId).delete()
}

/**
 * Get current rate limit status without incrementing
 */
export async function getRateLimitStatus(
  key: string,
  config: Partial<RateLimitConfig> = {}
): Promise<{ count: number; remaining: number; resetTime: Date | null }> {
  const finalConfig = { ...DEFAULT_CONFIG, ...config }
  const db = getFirestoreClient()

  const docId = `${finalConfig.keyPrefix}-${key}`
  const doc = await db.collection("rateLimits").doc(docId).get()

  const now = Date.now()
  const record = doc.data() as {
    count: number
    resetTime: number
  } | null

  if (!record || now > record.resetTime) {
    return {
      count: 0,
      remaining: finalConfig.maxRequests,
      resetTime: null,
    }
  }

  return {
    count: record.count,
    remaining: Math.max(0, finalConfig.maxRequests - record.count),
    resetTime: new Date(record.resetTime),
  }
}

/**
 * Cleanup expired rate limit records (should be called periodically)
 * In production, use Cloud Functions scheduled task
 */
export async function cleanupExpiredRateLimits(
  keyPrefix: string = DEFAULT_CONFIG.keyPrefix
): Promise<number> {
  const db = getFirestoreClient()
  const now = Date.now()

  const snapshot = await db
    .collection("rateLimits")
    .where("resetTime", "<", now)
    .limit(1000)
    .get()

  let deletedCount = 0

  for (const doc of snapshot.docs) {
    await doc.ref.delete()
    deletedCount++
  }

  return deletedCount
}
