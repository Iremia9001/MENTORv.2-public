/**
 * Storage Quota Types
 */

export interface UserQuota {
  userId: string
  tier: "free" // Only free tier for now
  storageUsedBytes: number
  storageQuotaBytes: number
  lastUpdated: Date
  percentageUsed: number
}

export interface AIDailyUsage {
  userId: string
  date: string // UTC "YYYY-MM-DD"
  chatMessages: number
  summaryGenerations: number
  quizGenerations: number
  postRequests: number
  createdAt: Date
  updatedAt: Date
}
