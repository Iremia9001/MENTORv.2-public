/**
 * Storage Quota Configuration
 * Defines limits for verified free-tier users (students)
 * Unverified users have limited trial access
 */

export const TIER_LIMITS = {
  free: {
    // Storage limits - PERSISTENT (never resets)
    storageQuotaMB: 100, // 100 MB total
    maxPerNoteSizeMB: 10, // 10 MB per individual note

    // Daily AI limits (for VERIFIED users)
    chatMessagesPerDay: 100,
    summaryGenerationsPerDay: 30,
    quizGenerationsPerDay: 20,
    genericAIRequestsPerDay: 150,

    // Features
    canCreateNotes: true,
    canUseAI: true,
  },
}

// Unverified users trial limits (very restrictive)
export const UNVERIFIED_TRIAL_LIMITS = {
  // Storage: Limited trial access
  storageQuotaMB: 5,
  maxPerNoteSizeMB: 1,

  // Daily AI limits (trial only)
  chatMessagesPerDay: 10,
  summaryGenerationsPerDay: 3,
  quizGenerationsPerDay: 2,
  genericAIRequestsPerDay: 15,

  // Features
  canCreateNotes: true,
  canUseAI: true, // Limited trial access
}

export function megabytesToBytes(mb: number): number {
  return mb * 1024 * 1024
}

export function bytesToMegabytes(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 100) / 100
}

export function getQuotaConfig(verified: boolean) {
  return verified ? TIER_LIMITS.free : UNVERIFIED_TRIAL_LIMITS
}

export function getDailyLimit(
  endpoint: "chat" | "summary" | "quiz" | "post",
  verified: boolean
): number {
  const config = getQuotaConfig(verified)

  switch (endpoint) {
    case "chat":
      return config.chatMessagesPerDay
    case "summary":
      return config.summaryGenerationsPerDay
    case "quiz":
      return config.quizGenerationsPerDay
    case "post":
      return config.genericAIRequestsPerDay
    default:
      return 0
  }
}

export function getStorageQuotaBytes(verified: boolean): number {
  const config = getQuotaConfig(verified)
  return megabytesToBytes(config.storageQuotaMB)
}

export function getMaxPerNoteSizeBytes(verified: boolean): number {
  const config = getQuotaConfig(verified)
  return megabytesToBytes(config.maxPerNoteSizeMB)
}
