"use client"

import type React from "react"
import { AppSidebar } from "@/components/app-sidebar"
import { SidebarInset, SidebarTrigger } from "@/components/ui/sidebar"
import { AIChatBubble } from "@/components/ai-chat-bubble"
import { useEffect, useState } from "react"
import { useSidebar } from "@/components/ui/sidebar"
import { QuizProvider } from "@/contexts/quiz-context"
import { NotesProvider } from "@/contexts/notes-context"
import { UserProvider } from "@/contexts/user-context"
import { useAuth } from "@/lib/auth/client"
import { useRouter, usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

export default function AppLayoutClient({ children }: { children: React.ReactNode }) {
  const { open, isMobile } = useSidebar()
  const [isMounted, setIsMounted] = useState(false)
  const { isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const isAdminRoute = pathname?.startsWith("/admin")

  useEffect(() => {
    setIsMounted(true)
  }, [])

  // Redirect to login if not authenticated (client-side check as backup)
  useEffect(() => {
    if (isMounted && !isLoading && !isAuthenticated) {
      const timer = setTimeout(() => {
        if (!isAuthenticated) {
          router.push("/")
        }
      }, 500)
      return () => clearTimeout(timer)
    }
  }, [isMounted, isLoading, isAuthenticated, router])

  if (isAdminRoute) {
    return <>{children}</>
  }

  const showAuthLoading = !isMounted || isLoading || !isAuthenticated

  return (
    <UserProvider>
      <QuizProvider>
        <NotesProvider>
          <div className="hidden md:block">
            <AppSidebar />
          </div>

          <SidebarInset
            className={cn(
              "md:ml-0 min-w-0 max-w-full overflow-x-hidden",
              pathname === "/chat" && "h-svh max-h-svh overflow-hidden"
            )}
          >
            <div className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background px-4 min-w-0">
              {isMobile && <SidebarTrigger className="size-7 shrink-0" />}
              {isMounted && !open && <h1 className="text-lg font-semibold shrink-0">MENTOR</h1>}
            </div>
            <main
              className={cn(
                "flex flex-1 flex-col gap-4 p-4 md:p-6 lg:p-8 min-w-0 max-w-full overflow-x-hidden",
                pathname === "/chat" && "min-h-0 overflow-hidden"
              )}
            >
              {showAuthLoading ? (
                <div
                  className="flex items-center justify-center min-h-[40vh] text-muted-foreground"
                  aria-live="polite"
                  aria-busy="true"
                >
                  <div className="text-center">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
                    <p>Loading...</p>
                  </div>
                </div>
              ) : (
                children
              )}
            </main>
          </SidebarInset>
          <AIChatBubble />
        </NotesProvider>
      </QuizProvider>
    </UserProvider>
  )
}
