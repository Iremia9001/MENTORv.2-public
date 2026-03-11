import type React from "react"
import { redirect } from "next/navigation"
import { auth } from "@/lib/auth/config"
import AppLayoutClient from "@/components/app-layout-client"

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()

  if (!session?.user?.id) {
    // Not authenticated - redirect to login
    redirect("/")
  }

  // Ensure user has accepted Terms of Service (crucial for Google OAuth signups)
  if (!(session.user as any).tosAccepted) {
    // Note: superadmins have tosAccepted set to true automatically
    redirect("/accept-terms")
  }

  return <AppLayoutClient>{children}</AppLayoutClient>
}
