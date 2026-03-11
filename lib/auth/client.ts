/**
 * Client-side authentication utilities
 */

"use client"

import { useSession as useNextAuthSession, signIn } from "next-auth/react"
import { useRouter } from "next/navigation"
import { safeSignOut } from "./logout"

export { useNextAuthSession as useSession, signIn }

/**
 * Custom hook for authentication with redirect
 */
export function useAuth() {
  const { data: session, status } = useNextAuthSession()
  const router = useRouter()

  const isAuthenticated = status === "authenticated"
  const isLoading = status === "loading"

  const handleSignIn = async (
    provider?: string,
    options?: any
  ) => {
    try {
      if (provider === "credentials" && options) {
        const result = (await signIn("credentials", {
          email: options.email,
          password: options.password,
          turnstileToken: options.turnstileToken ?? null,
          redirect: options.redirect ?? false,
        })) as any

        if (result?.error) {
          return { error: result.error }
        }

        return { success: true }
      } else if (provider) {
        await signIn(provider, options)
      }
    } catch (error) {
      // Only log generic message in development
      if (process.env.NODE_ENV === "development") {
        console.error("Sign in error: Authentication failed")
      }
      return { error: "Invalid email or password" }
    }
  }

  const handleSignOut = async () => {
    try {
      await safeSignOut({ redirect: true, callbackUrl: "/" })
    } catch (error) {
      // Silently fail - logout should still succeed
      // Only log generic message in development
      if (process.env.NODE_ENV === "development") {
        console.error("Sign out error: Logout failed")
      }
    }
  }

  return {
    session,
    user: session?.user,
    isAuthenticated,
    isLoading,
    signIn: handleSignIn,
    signOut: handleSignOut,
  }
}
