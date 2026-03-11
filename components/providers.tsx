"use client"

import { SessionProvider } from "next-auth/react"
import type { ReactNode } from "react"

export function AuthProvider({ children }: { children: ReactNode }) {
  // Note: Session cookies expire when browser closes, so no cleanup needed
  // Removing sendBeacon calls to /api/auth/signout to prevent CSRF warnings
  // NextAuth handles session cleanup automatically

  return <SessionProvider>{children}</SessionProvider>
}

