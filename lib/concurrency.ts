/**
 * Concurrency Control Utilities
 * Handles distributed locks, idempotency, and conflict resolution
 */

import { getFirestoreClient } from "./auth/firestore"

const db = getFirestoreClient()

/**
 * Acquire a distributed lock in Firestore
 * Returns lock ID if successful, null if lock already held
 */
export async function acquireLock(
  resourceId: string,
  lockType: "note" | "chat" | "quiz" | "summary",
  lockDurationMs: number = 30000
): Promise<string | null> {
  const lockKey = `${lockType}-${resourceId}`
  const lockRef = db.collection("locks").doc(lockKey)
  const now = Date.now()
  const lockId = `${now}-${Math.random().toString(36).substr(2, 9)}`
  const expiresAt = now + lockDurationMs

  try {
    const existingLock = await lockRef.get()
    
    if (existingLock.exists) {
      const data = existingLock.data()
      // Check if existing lock has expired
      if (data?.expiresAt > now) {
        return null // Lock still held
      }
    }

    // Acquire or renew lock
    await lockRef.set(
      {
        lockId,
        resourceId,
        lockType,
        acquiredAt: new Date(now),
        expiresAt: new Date(expiresAt),
      },
      { merge: false }
    )

    return lockId
  } catch (error) {
    console.error("Error acquiring lock:", error)
    return null
  }
}

/**
 * Release a distributed lock
 */
export async function releaseLock(resourceId: string, lockType: "note" | "chat" | "quiz" | "summary", lockId: string): Promise<boolean> {
  const lockKey = `${lockType}-${resourceId}`
  const lockRef = db.collection("locks").doc(lockKey)

  try {
    const existingLock = await lockRef.get()
    
    if (!existingLock.exists) {
      return false // Lock doesn't exist
    }

    const data = existingLock.data()
    if (data?.lockId !== lockId) {
      return false // Lock held by different holder
    }

    await lockRef.delete()
    return true
  } catch (error) {
    console.error("Error releasing lock:", error)
    return false
  }
}

/**
 * Check if an idempotency key has been processed
 * Returns the cached response if already processed
 */
export async function getIdempotencyResult(
  userId: string,
  idempotencyKey: string
): Promise<any | null> {
  const idemRef = db.collection("idempotency").doc(`${userId}-${idempotencyKey}`)

  try {
    const doc = await idemRef.get()
    if (!doc.exists) {
      return null
    }

    const data = doc.data()
    const expiresAt = data?.expiresAt?.toDate?.() || new Date(0)

    // Check if result has expired (24 hours)
    if (new Date() > expiresAt) {
      await idemRef.delete()
      return null
    }

    return data?.result || null
  } catch (error) {
    console.error("Error getting idempotency result:", error)
    return null
  }
}

/**
 * Store an idempotency result
 */
export async function storeIdempotencyResult(
  userId: string,
  idempotencyKey: string,
  result: any,
  expirationHours: number = 24
): Promise<void> {
  const idemRef = db.collection("idempotency").doc(`${userId}-${idempotencyKey}`)
  const expiresAt = new Date()
  expiresAt.setHours(expiresAt.getHours() + expirationHours)

  try {
    await idemRef.set({
      userId,
      idempotencyKey,
      result,
      createdAt: new Date(),
      expiresAt,
    })
  } catch (error) {
    console.error("Error storing idempotency result:", error)
  }
}

/**
 * Detect concurrent edit conflict by checking version
 * Returns true if versions match (no conflict), false if conflict detected
 */
export function checkVersionConflict(
  localVersion: number | undefined,
  serverVersion: number | undefined
): boolean {
  // If no version info, assume no conflict (backward compatibility)
  if (localVersion === undefined || serverVersion === undefined) {
    return false
  }
  // Versions match = no conflict
  return localVersion === serverVersion
}

/**
 * Increment version number for tracking concurrent edits
 */
export function incrementVersion(currentVersion?: number): number {
  return (currentVersion || 0) + 1
}

/**
 * Cleanup expired locks and idempotency keys (should run periodically via Cloud Scheduler)
 */
export async function cleanupExpiredRecords(): Promise<{ locksDeleted: number; idemDeleted: number }> {
  let locksDeleted = 0
  let idemDeleted = 0

  try {
    const now = new Date()

    // Cleanup expired locks
    const expiredLocks = await db
      .collection("locks")
      .where("expiresAt", "<", now)
      .limit(100)
      .get()

    for (const doc of expiredLocks.docs) {
      await doc.ref.delete()
      locksDeleted++
    }

    // Cleanup expired idempotency keys
    const expiredIdem = await db
      .collection("idempotency")
      .where("expiresAt", "<", now)
      .limit(100)
      .get()

    for (const doc of expiredIdem.docs) {
      await doc.ref.delete()
      idemDeleted++
    }

    return { locksDeleted, idemDeleted }
  } catch (error) {
    console.error("Error cleaning up expired records:", error)
    return { locksDeleted, idemDeleted }
  }
}
