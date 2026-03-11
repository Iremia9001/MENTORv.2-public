"use client"

import { createContext, useContext, useEffect, useState, useCallback } from "react"
import { useSession } from "next-auth/react"

interface UserProfile {
  id: string
  email: string
  name?: string | null
  image?: string | null
  profile?: string | null
  role: string
  emailVerified: boolean
  studentIdStatus: "uploaded" | "not_uploaded"
  hasPassword: boolean
  providers: string[]
  otpEnabled: boolean
  trashAutoDeleteEnabled: boolean
  trashAutoDeleteDays: number
  trashDeletionMode: "timed" | "manual" | "immediate"
  quizSimilarityThreshold: number
  quizLenienceThreshold: number
  notifications: boolean
  emailDigest: boolean
  customCategories: string[]
  verificationRejected: boolean
  verificationRejectionReason: string | null
}

interface UserContextValue {
  profile: UserProfile | null
  isLoading: boolean
  isVerified: boolean | null
  refreshProfile: () => Promise<void>
}

const UserContext = createContext<UserContextValue | undefined>(undefined)

export function UserProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession()
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [lastFetch, setLastFetch] = useState(0)

  const fetchProfile = useCallback(async () => {
    if (!session?.user?.email) {
      setProfile(null)
      setIsLoading(false)
      return
    }

    // Cache for 2 minutes to avoid excessive API calls
    const now = Date.now()
    if (now - lastFetch < 120000 && profile) {
      return
    }

    try {
      const response = await fetch("/api/admin/profile", {
        cache: "no-store",
      })
      if (response.ok) {
        const data = await response.json()
        setProfile({
          id: data.id,
          email: data.email,
          name: data.name,
          image: data.image,
          profile: data.profile,
          role: data.role || "user",
          emailVerified: data.emailVerified ?? false,
          studentIdStatus: data.studentIdStatus || (data.image ? "uploaded" : "not_uploaded"),
          hasPassword: Boolean(data.hasPassword),
          providers: Array.isArray(data.providers) ? data.providers : [],
          otpEnabled: data.otpEnabled ?? false,
          trashAutoDeleteEnabled: data.trashAutoDeleteEnabled ?? true,
          trashAutoDeleteDays: typeof data.trashAutoDeleteDays === "number" ? data.trashAutoDeleteDays : 30,
          trashDeletionMode: data.trashDeletionMode ?? (data.trashAutoDeleteEnabled === false ? "manual" : "timed"),
          quizSimilarityThreshold: data.quizSimilarityThreshold ?? 0.8,
          quizLenienceThreshold: data.quizLenienceThreshold ?? 0.35,
          notifications: data.notifications ?? true,
          emailDigest: data.emailDigest ?? false,
          customCategories: Array.isArray(data.customCategories) ? data.customCategories : [],
          verificationRejected: data.verificationRejected ?? false,
          verificationRejectionReason: data.verificationRejectionReason || null,
        })
        setLastFetch(now)
      }
    } catch (error) {
      // Silently fail - use session data as fallback
      if (session?.user) {
        setProfile({
          id: (session.user as any).id || "",
          email: session.user.email || "",
          name: session.user.name || null,
          image: null,
          profile: session.user.image || null,
          role: (session.user as any).role || "user",
          emailVerified: (session.user as any).emailVerified ?? false,
          studentIdStatus: "not_uploaded",
          hasPassword: Boolean((session.user as any).hasPassword),
          providers: Array.isArray((session.user as any).providers)
            ? (session.user as any).providers
            : [],
          otpEnabled: Boolean((session.user as any).otpEnabled),
          trashAutoDeleteEnabled: true,
          trashAutoDeleteDays: 30,
          trashDeletionMode: "timed",
          quizSimilarityThreshold: 0.8,
          quizLenienceThreshold: 0.35,
          notifications: true,
          emailDigest: false,
          customCategories: [],
          verificationRejected: false,
          verificationRejectionReason: null,
        })
      }
    } finally {
      setIsLoading(false)
    }
  }, [session, lastFetch, profile])

  const refreshProfile = useCallback(async () => {
    setLastFetch(0) // Force refresh
    await fetchProfile()
  }, [fetchProfile])

  const isVerified = profile?.emailVerified ?? null

  useEffect(() => {
    if (status === "loading") return

    if (status === "authenticated" && session?.user) {
      fetchProfile()
    } else {
      setProfile(null)
      setIsLoading(false)
    }
  }, [status, session, fetchProfile])

  // Live polling for verification status
  useEffect(() => {
    if (status !== "authenticated" || !session?.user || isVerified === true) return

    // Poll every 30 seconds if verification is pending or rejected
    const intervalId = setInterval(() => {
      refreshProfile()
    }, 30000)

    return () => clearInterval(intervalId)
  }, [status, session, isVerified, refreshProfile])

  return (
    <UserContext.Provider value={{ profile, isLoading, isVerified, refreshProfile }}>
      {children}
    </UserContext.Provider>
  )
}

export function useUser() {
  const context = useContext(UserContext)
  if (!context) {
    throw new Error("useUser must be used within UserProvider")
  }
  return context
}
