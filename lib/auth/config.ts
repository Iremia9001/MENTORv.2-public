/**
 * NextAuth.js configuration
 */

import NextAuth from "next-auth"
import type { NextAuthConfig } from "next-auth"
import GoogleProvider from "next-auth/providers/google"
import CredentialsProvider from "next-auth/providers/credentials"
import {
  getUserByEmail,
  getUserById,
  createUser,
  updateUser,
  createOrUpdateAccount,
  getAccountByProvider,
  clearUserTokens,
  createActivityLog,
  recordFailedLoginAttemptByIpAndDevice,
  isLoginBlockedByIpOrDevice,
  clearFailedLoginAttemptsByIpAndDevice,
} from "./firestore"
import { getClientIp, getDeviceKey } from "./client-identity"
import { hashPassword, comparePassword } from "./password"
import { sanitizeEmail } from "@/lib/email-security"
import { sanitizePassword } from "@/lib/password-security"
import { verifyTurnstileToken, isTurnstileSoftFailure } from "@/lib/auth/turnstile"
import { resetRateLimit } from "@/lib/auth/rate-limit"
import { isSuperadminEmail, validateSuperadminCredentials } from "@/lib/auth/superadmin"
import { cookies } from "next/headers"

export const authOptions: NextAuthConfig = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          prompt: "consent",
          access_type: "offline",
          response_type: "code",
        },
      },
    }),
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        turnstileToken: { label: "Turnstile Token", type: "text" },
      },
      async authorize(credentials, request) {
        try {
          if (!credentials?.email || !credentials?.password) {
            // Return null instead of throwing to prevent error logging
            return null
          }

          const ip = request ? getClientIp(request) : "unknown"
          const deviceKey = request ? getDeviceKey(request) : "unknown"

          // Sanitize inputs
          const email = sanitizeEmail(String(credentials.email))
          const password = sanitizePassword(String(credentials.password))

          const rawTurnstileToken =
            typeof credentials.turnstileToken === "string" ? credentials.turnstileToken : ""
          const turnstileToken =
            rawTurnstileToken && rawTurnstileToken !== "null" && rawTurnstileToken !== "undefined"
              ? rawTurnstileToken
              : ""

          // Check superadmin credentials FIRST (env-based failsafe account)
          // Superadmin bypasses lockout and Turnstile — it's an emergency access mechanism
          if (isSuperadminEmail(email)) {
            const isSuperadmin = await validateSuperadminCredentials(email, password)
            if (isSuperadmin) {
              await clearFailedLoginAttemptsByIpAndDevice(ip, deviceKey)
              return {
                id: `superadmin_${email}`,
                email,
                name: "Super Administrator",
                image: null,
                role: "admin",
              }
            }
            // Wrong password for superadmin email — fall through to regular auth
          }

          // Check if this IP or device is locked (per-IP and per-device, not per-email)
          const lockoutStatus = await isLoginBlockedByIpOrDevice(ip, deviceKey)
          if (lockoutStatus.locked) {
            if (process.env.NODE_ENV === "development") {
              console.error(
                `Login blocked: IP/device locked until ${lockoutStatus.lockedUntil}`
              )
            }
            return null
          }

          if (lockoutStatus.failedAttempts > 0) {
            if (!turnstileToken) {
              return null
            }

            const verifyResult = await verifyTurnstileToken(turnstileToken)
            if (!verifyResult.ok && !isTurnstileSoftFailure(verifyResult)) {
              return null
            }
          }

          // Regular user login
          const user = await getUserByEmail(email)

          if (!user) {
            return null
          }

          if (!user.passwordHash) {
            return null
          }

          const isValid = await comparePassword(password, user.passwordHash)

          if (!isValid) {
            const failedAttempt = await recordFailedLoginAttemptByIpAndDevice(ip, deviceKey)
            const isNowLocked = failedAttempt.isNowLocked

            await createActivityLog({
              type: "security_alert",
              description: `Failed login attempt${isNowLocked ? " - IP/device locked" : ""}`,
              userEmail: email,
              performedBy: "system",
              metadata: { reason: "invalid_password" },
            })

            return null
          }

          await clearFailedLoginAttemptsByIpAndDevice(ip, deviceKey)

          // Reset OTP send rate limits so user can request OTP again after next login attempt
          await Promise.all([
            resetRateLimit(email, "login-otp"),
            resetRateLimit(ip, "login-otp-ip"),
            resetRateLimit(ip, "login-attempt-ip"),
            resetRateLimit(deviceKey, "login-attempt-device"),
          ]).catch(() => { })

          // Optional: Check if email is verified
          // if (!user.emailVerified) {
          //   return null
          // }

          return {
            id: user.id,
            email: user.email,
            name: user.name || null,
            image: user.image || null,
            role: user.role || "user",
          }
        } catch (error) {
          // Silently fail - return null to prevent error logging
          // Only log generic message in development
          if (process.env.NODE_ENV === "development") {
            console.error("Authentication error: Invalid credentials")
          }
          return null
        }
      },
    }),
  ],
  callbacks: {
    async signIn(params) {
      const { user, account, profile } = params
      if (account?.provider === "google") {
        // Block Google OAuth for superadmin email — superadmin must use password login only
        if (user.email && isSuperadminEmail(user.email)) {
          return "/"
        }
        try {
          const cookieStore = cookies()
          const linkEmailCookie = cookieStore.get("mentor_link_google_email")?.value
          const normalizedLinkEmail = linkEmailCookie
            ? decodeURIComponent(linkEmailCookie).toLowerCase().trim()
            : ""
          const normalizedGoogleEmail = user.email?.toLowerCase().trim() || ""

          if (normalizedLinkEmail) {
            if (!normalizedGoogleEmail || normalizedGoogleEmail !== normalizedLinkEmail) {
              cookieStore.set("mentor_link_google_error", "email_mismatch", {
                path: "/",
                maxAge: 180,
                sameSite: "lax",
              })
              cookieStore.set("mentor_link_google_email", "", { path: "/", maxAge: 0 })
              return "/settings?linkError=email_mismatch"
            }
          }

          // Check if account already exists
          const existingAccount = await getAccountByProvider(
            "google",
            account.providerAccountId
          )

          if (existingAccount) {
            // Account already linked
            if (normalizedLinkEmail) {
              const existingUser = await getUserByEmail(normalizedLinkEmail)
              if (!existingUser || existingUser.id !== existingAccount.userId) {
                cookieStore.set("mentor_link_google_error", "already_linked", {
                  path: "/",
                  maxAge: 180,
                  sameSite: "lax",
                })
                cookieStore.set("mentor_link_google_email", "", { path: "/", maxAge: 0 })
                return "/settings?linkError=already_linked"
              }
              cookieStore.set("mentor_link_google_email", "", { path: "/", maxAge: 0 })
            }
            return true
          }

          // Check if user with this email exists
          const existingUser = await getUserByEmail(user.email!)

          if (existingUser) {
            // User exists, link the Google account
            // Also update user profile from Google (name, profile) while preserving role
            await updateUser(existingUser.id, {
              name: user.name || profile?.name || existingUser.name,
              profile: user.image || profile?.picture || existingUser.profile,
              emailVerified: false, // Admin will manually verify Google Auth accounts
              // Preserve existing role - don't overwrite it
            })

            await createOrUpdateAccount({
              userId: existingUser.id,
              provider: "google",
              providerAccountId: account.providerAccountId,
              accessToken: account.access_token,
              refreshToken: account.refresh_token,
              expiresAt: account.expires_at,
              tokenType: account.token_type,
              scope: account.scope,
            })

            if (normalizedLinkEmail) {
              cookieStore.set("mentor_link_google_email", "", { path: "/", maxAge: 0 })
            }
          } else {
            if (normalizedLinkEmail) {
              cookieStore.set("mentor_link_google_error", "email_mismatch", {
                path: "/",
                maxAge: 180,
                sameSite: "lax",
              })
              cookieStore.set("mentor_link_google_email", "", { path: "/", maxAge: 0 })
              return false
            }
            // Create new user and account
            const newUser = await createUser({
              email: user.email!,
              name: user.name || profile?.name || null,
              profile: user.image || profile?.picture || null,
              emailVerified: false, // Admin will manually verify Google Auth accounts
            })

            // Log account creation
            await createActivityLog({
              type: "user_created",
              description: `Account created via Google OAuth: ${user.email}`,
              userId: newUser.id,
              userEmail: user.email!,
              performedBy: user.email!,
              performedByName: user.name || profile?.name || null,
              metadata: {
                registrationMethod: "google_oauth",
                emailVerified: false,
              },
            }).catch(() => {
              // Silently fail - logging shouldn't break sign-in
            })

            await createOrUpdateAccount({
              userId: newUser.id,
              provider: "google",
              providerAccountId: account.providerAccountId,
              accessToken: account.access_token,
              refreshToken: account.refresh_token,
              expiresAt: account.expires_at,
              tokenType: account.token_type,
              scope: account.scope,
            })
          }

          return true
        } catch (error) {
          // Log generic error message only in development
          if (process.env.NODE_ENV === "development") {
            console.error("Authentication error: Invalid credentials or account issue")
          }
          return false
        }
      }

      // Credentials provider - already handled in authorize
      return true
    },
    async redirect({ url, baseUrl }) {
      const cookieStore = await cookies()
      const linkEmailCookie = cookieStore.get("mentor_link_google_email")?.value
      const linkError = cookieStore.get("mentor_link_google_error")?.value

      if (linkEmailCookie && url.includes("error=")) {
        cookieStore.set("mentor_link_google_email", "", { path: "/", maxAge: 0 })
        return `${baseUrl}/settings`
      }

      if (linkError === "email_mismatch") {
        return `${baseUrl}/settings`
      }

      if (linkError === "already_linked") {
        return `${baseUrl}/settings`
      }

      if (url.startsWith("/")) {
        return `${baseUrl}${url}`
      }
      return url
    },
    async jwt(params) {
      const { token, user, account, trigger, session } = params
      // Initial sign in - always fetch fresh data from database
      if (user) {
        // On initial login, always get fresh user data to ensure role is correct
        // This is especially important for Google OAuth where role might have changed
        let dbUser = null
        if (user.email) {
          dbUser = await getUserByEmail(user.email)
        } else if (user.id) {
          dbUser = await getUserById(user.id)
        }

        if (dbUser) {
          token.id = dbUser.id
          token.email = dbUser.email
          token.name = dbUser.name || user.name
          // Don't store picture in token to keep it small - fetch from DB when needed
          token.picture = null
          // Always use role from database - critical for admin accounts created by admins
          // Superadmin always gets admin role regardless of DB
          token.role = isSuperadminEmail(dbUser.email) ? "admin" : (dbUser.role || "user")
          // Include email verification status
          token.emailVerified = dbUser.emailVerified ?? false
          // Include ToS acceptance status
          token.tosAccepted = dbUser.tosAccepted ?? false
          // For admin users, OTP verification is required after initial login
          if (token.role === "admin") {
            token.otpVerified = false
          }
        } else if (user.email && isSuperadminEmail(user.email)) {
          // Superadmin with no DB record - use virtual identity
          token.id = user.id
          token.email = user.email
          token.name = user.name || "Super Administrator"
          token.picture = null
          token.role = "admin"
          token.emailVerified = true
          token.tosAccepted = true // Superadmin bypasses ToS
          token.otpVerified = false
        } else {
          // Fallback to user object if database lookup fails
          token.id = user.id
          token.email = user.email
          token.name = user.name
          // Don't store picture in token to keep it small
          token.picture = null
          token.role = (user as any).role || "user"
          token.emailVerified = false // Default to false if user not found in DB
          token.tosAccepted = false // Default to false
          if ((user as any).role === "admin") {
            token.otpVerified = false
          }
        }
        token.lastRefreshed = Date.now()
        // Store account provider for role refresh logic
        if (account?.provider) {
          (token as any).accountProvider = account.provider
        }
        return token
      }

      // Handle OTP verification update
      // When update() is called from client with { otpVerified: true }
      // The session parameter contains the update data
      if (trigger === "update") {
        if (token.role === "admin" && (session as any)?.otpVerified === true) {
          token.otpVerified = true
        }
        if ((session as any)?.tosAccepted === true) {
          token.tosAccepted = true
        }
        // Continue with rest of update logic below
      }

      // After initial login, use smart caching:
      // - Always refresh role (critical for admin access)
      // - Cache other user data for 2 minutes to reduce DB calls
      // - For Google OAuth, always refresh role on every request to catch role changes
      const now = Date.now()
      const lastRefreshed = (token.lastRefreshed as number) || 0
      const twoMinutes = 2 * 60 * 1000
      const isGoogleOAuth = (token as any).accountProvider === "google"
      // Always refresh role for Google OAuth or if cache expired or on update trigger
      const shouldRefreshRole = isGoogleOAuth || trigger === "update" || now - lastRefreshed > twoMinutes
      const shouldRefresh = trigger === "update" || now - lastRefreshed > twoMinutes

      if (shouldRefreshRole || !token.role) {
        // Always refresh role to ensure admin access works correctly
        // This is critical for accounts created by admins and then logged in via Google OAuth
        let dbUser = null
        if (token.email) {
          dbUser = await getUserByEmail(token.email as string)
        } else if (token.id) {
          dbUser = await getUserById(token.id as string)
        }

        if (dbUser) {
          // Always update role from database (critical for admin)
          // Superadmin always gets admin role regardless of DB
          token.role = isSuperadminEmail(dbUser.email) ? "admin" : (dbUser.role || "user")
          // Always refresh email verification status to ensure it's up to date
          token.emailVerified = dbUser.emailVerified ?? false
          // Always refresh ToS
          token.tosAccepted = dbUser.tosAccepted ?? false
          // Update other fields only if refreshing
          if (shouldRefresh) {
            token.id = dbUser.id
            token.name = dbUser.name || token.name
            // Don't store picture in token to keep it small - fetch from DB when needed
            token.picture = null
            token.lastRefreshed = now
          }
        }
      }

      return token
    },
    async session(params) {
      const { session, token } = params
      if (token && session.user) {
        // Use token data directly - JWT callback handles role refresh
        // This reduces database calls while ensuring role is always fresh
        session.user.id = token.id as string
        session.user.email = token.email as string
        session.user.name = token.name as string
        session.user.image = token.picture as string
          // Role is always refreshed in JWT callback, so it's safe to use from token
          ; (session.user as any).role = token.role || "user"
          // Include email verification status for all users
          ; (session.user as any).emailVerified = (token as any).emailVerified ?? false
          // Include ToS status
          ; (session.user as any).tosAccepted = (token as any).tosAccepted ?? false
        // Include OTP verification status for admin users
        if (token.role === "admin") {
          ; (session.user as any).otpVerified = (token as any).otpVerified || false
        }
      }

      return session
    },
  },
  events: {
    async signOut(params) {
      const { token, session } = params as { token?: any; session?: any }
      // Clear OAuth tokens from database on logout
      // Try to get user ID from token first, then from session
      const userId = token?.id || session?.user?.id

      if (userId) {
        try {
          await clearUserTokens(userId as string)
        } catch (error) {
          // Silently fail - logout should still succeed even if token cleanup fails
          // Only log generic message in development
          if (process.env.NODE_ENV === "development") {
            console.error("Logout cleanup error: Token cleanup failed")
          }
        }
      }
    },
  },
  pages: {
    signIn: "/",
    error: "/",
  },
  session: {
    strategy: "jwt",
    // Session expires when browser closes (session cookie)
    // Remove maxAge to make it a session cookie that expires on browser close
  },
  cookies: {
    sessionToken: {
      name: `${process.env.NODE_ENV === "production" ? "__Secure-" : ""}authjs.session-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        // No maxAge = session cookie (expires when browser closes)
      },
    },
    callbackUrl: {
      name: `${process.env.NODE_ENV === "production" ? "__Secure-" : ""}authjs.callback-url`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        // No maxAge = session cookie
      },
    },
    csrfToken: {
      name: `${process.env.NODE_ENV === "production" ? "__Host-" : ""}authjs.csrf-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        // No maxAge = session cookie
      },
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
  // Trust host to reduce CSRF warnings for auth routes
  // CSRF protection is still enforced, but warnings are reduced for trusted hosts
  trustHost: true,
  // Suppress verbose error logging
  debug: false,
  // Custom logger to suppress authentication errors in production
  logger: {
    error(code: unknown, ...message: unknown[]) {
      // Suppress CallbackRouteError and other auth errors in production
      // These errors are expected for invalid credentials and shouldn't be logged
      if (process.env.NODE_ENV === "production") {
        return // Silently ignore errors in production
      }
      // Only log generic message in development
      // Convert code to string safely
      let codeStr: string
      if (typeof code === "string") {
        codeStr = code
      } else {
        // Handle Error objects and other types
        const errorObj = code as Error | { message?: string; name?: string } | null
        if (errorObj && typeof errorObj === "object" && "message" in errorObj) {
          codeStr = errorObj.message || errorObj.name || String(code)
        } else {
          codeStr = String(code)
        }
      }

      if (codeStr === "CallbackRouteError" || codeStr.includes("CallbackRoute")) {
        console.error("[auth][error] Authentication failed: Invalid credentials")
      } else {
        console.error(`[auth][error] ${codeStr}`, ...message)
      }
    },
    warn(code: unknown, ...message: unknown[]) {
      // Suppress warnings in production
      if (process.env.NODE_ENV === "production") {
        return
      }
      let codeStr: string
      if (typeof code === "string") {
        codeStr = code
      } else {
        const errorObj = code as Error | { message?: string; name?: string } | null
        if (errorObj && typeof errorObj === "object" && "message" in errorObj) {
          codeStr = errorObj.message || errorObj.name || String(code)
        } else {
          codeStr = String(code)
        }
      }
      console.warn(`[auth][warn] ${codeStr}`, ...message)
    },
    debug(code: unknown, ...message: unknown[]) {
      // Suppress debug logs
      if (process.env.NODE_ENV === "production") {
        return
      }
      // Only log in development if needed
      // const codeStr = typeof code === "string" ? code : String(code)
      // console.debug(`[auth][debug] ${codeStr}`, ...message)
    },
  },
}

// Export the auth instance for use in middleware and server components
export const { auth, handlers, signIn, signOut } = NextAuth(authOptions)
