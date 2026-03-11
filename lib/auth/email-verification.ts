/**
 * Email verification utilities
 * Enforce email verification for critical operations
 */

import { auth } from "./config"
import { getUserByEmail } from "./firestore"

/**
 * Check if user email is verified, throw error if not
 */
export async function requireEmailVerification(): Promise<{ emailVerified: boolean; userEmail: string }> {
  const session = await auth()

  if (!session?.user?.email) {
    throw new Error("No authenticated user")
  }

  const user = await getUserByEmail(session.user.email)

  if (!user) {
    throw new Error("User not found")
  }

  // Check if email is verified
  if (!user.emailVerified) {
    throw new Error("Email verification required")
  }

  return {
    emailVerified: true,
    userEmail: session.user.email,
  }
}

/**
 * Get verification status of current user
 */
export async function getVerificationStatus(): Promise<{
  verified: boolean
  email: string | null
}> {
  const session = await auth()

  if (!session?.user?.email) {
    return {
      verified: false,
      email: null,
    }
  }

  const user = await getUserByEmail(session.user.email)

  if (!user) {
    return {
      verified: false,
      email: session.user.email,
    }
  }

  return {
    verified: user.emailVerified,
    email: session.user.email,
  }
}
