/**
 * Robust logout utility that handles fetch errors gracefully
 * Falls back to manual cookie clearing and redirect if NextAuth API is unavailable
 */

"use client"

import { signOut as nextAuthSignOut } from "next-auth/react"

/**
 * Safely signs out the user with fallback handling
 * @param options - SignOut options
 * @returns Promise that resolves when logout is complete
 */
export async function safeSignOut(options?: {
  redirect?: boolean
  callbackUrl?: string
}): Promise<void> {
  // Ensure we're in a browser environment
  if (typeof window === "undefined") {
    throw new Error("safeSignOut can only be called in a browser environment")
  }

  try {
    localStorage.setItem("mentor.signingOut", "1")
  } catch {
    // ignore storage errors
  }

  const { redirect = true, callbackUrl = "/" } = options || {}

  try {
    // Use NextAuth's built-in signOut - it handles CSRF tokens automatically
    // This prevents CSRF warnings since NextAuth manages the token internally
    await nextAuthSignOut({ redirect: false, callbackUrl })
    
    // If successful and redirect is requested, do it manually
    if (redirect) {
      // Small delay to ensure cookies are cleared
      await new Promise((resolve) => setTimeout(resolve, 100))
      window.location.href = callbackUrl
    }
  } catch (error: any) {
    // If NextAuth signOut fails, fall back to manual logout
    // Silently handle CSRF errors since they're expected in some edge cases
    const errorMessage = error?.message || String(error)
    const isCSRFError = errorMessage.includes("CSRF") || errorMessage.includes("csrf")
    
    // Only log non-CSRF errors in development to avoid cluttering logs
    if (!isCSRFError && process.env.NODE_ENV === "development") {
      console.warn("NextAuth signOut failed, using fallback")
    }
    
    try {
      // Fallback: Manually clear auth cookies and redirect
      const cookiesToClear = [
        "authjs.session-token",
        "__Secure-authjs.session-token",
        "next-auth.session-token",
        "__Secure-next-auth.session-token",
        "__Host-authjs.session-token",
        "authjs.csrf-token",
        "__Host-authjs.csrf-token",
        "next-auth.csrf-token",
        "__Secure-next-auth.csrf-token",
        "authjs.callback-url",
        "__Secure-authjs.callback-url",
        "next-auth.callback-url",
        "__Secure-next-auth.callback-url",
      ]

      // Get current hostname and domain
      const hostname = window.location.hostname
      const domain = hostname.includes(".") ? `.${hostname.split(".").slice(-2).join(".")}` : hostname

      // Clear cookies with various combinations
      cookiesToClear.forEach((cookieName) => {
        const expiration = "expires=Thu, 01 Jan 1970 00:00:00 UTC"
        
        // Try clearing with different path and domain combinations
        const clearAttempts = [
          `${cookieName}=; ${expiration}; path=/;`,
          `${cookieName}=; ${expiration}; path=/; domain=${domain};`,
          `${cookieName}=; ${expiration}; path=/; domain=${hostname};`,
          `${cookieName}=; ${expiration}; path=/; secure;`,
          `${cookieName}=; ${expiration}; path=/; secure; SameSite=None;`,
          `${cookieName}=; ${expiration}; path=/; secure; SameSite=Lax;`,
          `${cookieName}=; ${expiration}; path=/; secure; SameSite=Strict;`,
        ]

        clearAttempts.forEach((cookieString) => {
          try {
            document.cookie = cookieString
          } catch (e) {
            // Ignore errors for invalid cookie strings
          }
        })
      })

      // Clear session storage and local storage
      try {
        sessionStorage.clear()
        // Only clear localStorage items related to auth
        const authKeys = Object.keys(localStorage).filter((key) =>
          key.toLowerCase().includes("auth") || key.toLowerCase().includes("session")
        )
        authKeys.forEach((key) => localStorage.removeItem(key))
      } catch (storageError) {
        console.warn("Failed to clear storage:", storageError)
      }

      // Redirect after a brief delay
      if (redirect) {
        setTimeout(() => {
          window.location.href = callbackUrl
        }, 100)
      }
    } catch (fallbackError) {
      console.error("Fallback logout also failed:", fallbackError)
      // Last resort: force redirect
      if (redirect) {
        window.location.href = callbackUrl
      }
      throw new Error("Failed to sign out. Please clear your browser cookies manually.")
    }
  }
}
