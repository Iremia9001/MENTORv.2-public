/**
 * Utility functions for authentication redirects
 */

/**
 * Check user role and OTP status, return appropriate redirect path
 * Note: Verification status is handled in UI, not route guards
 */
export async function getRedirectPath(): Promise<string> {
  try {
    const response = await fetch("/api/auth/session", { cache: "no-store" })
    const session = await response.json()
    
    // If no session, redirect to login
    if (!session?.user) {
      return "/"
    }
    
    const userRole = (session?.user as any)?.role || "user"
    const otpVerified = (session?.user as any)?.otpVerified

    if (userRole === "admin") {
      // Admin needs OTP verification before accessing admin dashboard
      if (otpVerified === true) {
        return "/admin/dashboard"
      } else {
        return "/admin/verify-otp"
      }
    } else {
      // Regular users can always access dashboard (verification handled in UI)
      return "/dashboard"
    }
  } catch (error) {
    // Silently fail - fallback to regular dashboard
    // Only log generic message in development
    if (process.env.NODE_ENV === "development") {
      console.error("Redirect error: Failed to determine redirect path")
    }
    return "/dashboard"
  }
}
