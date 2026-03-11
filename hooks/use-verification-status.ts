"use client"

import { useUser } from "@/contexts/user-context"

/**
 * Hook to check if the current user's account is verified
 * Uses centralized user context to avoid duplicate API calls
 * @returns { isVerified: boolean | null, isLoading: boolean }
 */
export function useVerificationStatus() {
  const { isVerified, isLoading } = useUser()
  return { isVerified, isLoading }
}
