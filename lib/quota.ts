/**
 * Storage Quota Utilities
 * Handles quota calculations and enforcement
 */

import { getFirestoreClient, getUserByEmail } from "./auth/firestore"
import { getStorageQuotaBytes, getMaxPerNoteSizeBytes } from "./quota-config"

const db = getFirestoreClient()

/**
 * Calculate note size in bytes
 * Includes title, content, and metadata overhead
 */
export function calculateNoteSize(note: {
  title: string
  content?: string
}): number {
  let size = 0

  // Title size
  if (note.title) {
    size += Buffer.byteLength(note.title, "utf-8")
  }

  // Content size (most important)
  if (note.content) {
    size += Buffer.byteLength(note.content, "utf-8")
  }

  // Metadata overhead (timestamps, IDs, etc.)
  size += 200

  return size
}

/**
 * Get user's current storage usage in bytes
 */
export async function getUserStorageUsage(userId: string): Promise<number> {
  try {
    const notesSnapshot = await db
      .collection("notes")
      .where("userId", "==", userId)
      .where("deleted", "==", false)
      .select("sizeBytes")
      .get()

    let totalBytes = 0
    notesSnapshot.forEach((doc) => {
      const sizeBytes = doc.data().sizeBytes || 0
      totalBytes += sizeBytes
    })

    return totalBytes
  } catch (error) {
    console.error("Error calculating storage usage:", error)
    return 0
  }
}

/**
 * Check if user has storage quota available for new/updated content
 */
export async function checkStorageQuotaAvailable(
  userId: string,
  requiredBytes: number,
  emailVerified: boolean
): Promise<{
  allowed: boolean
  quotaBytes: number
  usedBytes: number
  remainingBytes: number
  message: string
}> {
  const quotaBytes = getStorageQuotaBytes(emailVerified)
  const usedBytes = await getUserStorageUsage(userId)
  const remainingBytes = Math.max(0, quotaBytes - usedBytes)

  if (requiredBytes > remainingBytes) {
    return {
      allowed: false,
      quotaBytes,
      usedBytes,
      remainingBytes,
      message: `Storage quota exceeded. You have ${formatBytes(
        remainingBytes
      )} remaining of ${formatBytes(quotaBytes)}.`,
    }
  }

  return {
    allowed: true,
    quotaBytes,
    usedBytes,
    remainingBytes,
    message: "Within quota",
  }
}

/**
 * Check if note size exceeds per-note limit
 */
export function checkNoteSizeLimit(
  sizeBytes: number,
  emailVerified: boolean
): {
  allowed: boolean
  limitBytes: number
  message: string
} {
  const limitBytes = getMaxPerNoteSizeBytes(emailVerified)

  if (sizeBytes > limitBytes) {
    return {
      allowed: false,
      limitBytes,
      message: `Note size (${formatBytes(
        sizeBytes
      )}) exceeds limit of ${formatBytes(limitBytes)}.`,
    }
  }

  return {
    allowed: true,
    limitBytes,
    message: "Note size within limit",
  }
}

/**
 * Format bytes to human-readable size
 */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B"
  const k = 1024
  const sizes = ["B", "KB", "MB", "GB"]
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return Math.round(((bytes / Math.pow(k, i)) * 100) / 100) + " " + sizes[i]
}
/**
 * ATOMIC: Check quota and increment usage in a single Firestore transaction
 * This prevents the read-then-write race condition where multiple concurrent
 * requests could all pass the quota check then all write, exceeding the limit.
 */
export async function checkAndIncrementQuotaAtomic(
  userId: string,
  requiredBytes: number,
  emailVerified: boolean
): Promise<{
  allowed: boolean
  quotaBytes: number
  usedBytes: number
  remainingBytes: number
  message: string
  finalUsage?: number
}> {
  const quotaBytes = getStorageQuotaBytes(emailVerified)
  const quotaTrackerRef = db.collection("quotaUsage").doc(userId)

  try {
    const result = await db.runTransaction(async (transaction) => {
      // Read quota tracker atomically within transaction
      const quotaDoc = await transaction.get(quotaTrackerRef)
      const usedBytes = quotaDoc.exists ? quotaDoc.data()?.totalBytes || 0 : 0
      const remainingBytes = Math.max(0, quotaBytes - usedBytes)

      // Check if quota allows this write
      if (requiredBytes > remainingBytes) {
        return {
          allowed: false,
          usedBytes,
          remainingBytes,
          message: `Storage quota exceeded. You have ${formatBytes(
            remainingBytes
          )} remaining of ${formatBytes(quotaBytes)}.`,
        }
      }

      // Quota allows - increment atomically within transaction
      const newUsage = usedBytes + requiredBytes
      transaction.set(
        quotaTrackerRef,
        {
          userId,
          totalBytes: newUsage,
          lastUpdated: new Date(),
        },
        { merge: true }
      )

      return {
        allowed: true,
        usedBytes,
        remainingBytes,
        finalUsage: newUsage,
        message: "Quota check passed, usage incremented",
      }
    })

    return {
      allowed: result.allowed,
      quotaBytes,
      usedBytes: result.usedBytes,
      remainingBytes: result.remainingBytes,
      message: result.message,
      finalUsage: result.finalUsage,
    }
  } catch (error) {
    console.error("Error in atomic quota operation:", error)
    return {
      allowed: false,
      quotaBytes,
      usedBytes: 0,
      remainingBytes: 0,
      message: "Error checking quota. Please try again.",
    }
  }
}

/**
 * ATOMIC: Decrement quota usage (when deleting notes)
 */
export async function decrementQuotaAtomic(userId: string, bytesToFree: number): Promise<boolean> {
  const quotaTrackerRef = db.collection("quotaUsage").doc(userId)

  try {
    await db.runTransaction(async (transaction) => {
      const quotaDoc = await transaction.get(quotaTrackerRef)
      const currentUsage = quotaDoc.exists ? quotaDoc.data()?.totalBytes || 0 : 0
      const newUsage = Math.max(0, currentUsage - bytesToFree)

      transaction.set(
        quotaTrackerRef,
        {
          userId,
          totalBytes: newUsage,
          lastUpdated: new Date(),
        },
        { merge: true }
      )
    })

    return true
  } catch (error) {
    console.error("Error decrementing quota:", error)
    return false
  }
}