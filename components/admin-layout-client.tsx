"use client"

import type React from "react"
import { AdminSidebar } from "@/components/admin-sidebar"
import { SidebarInset, SidebarTrigger } from "@/components/ui/sidebar"
import { useSidebar } from "@/components/ui/sidebar"
import { useEffect, useState, useRef } from "react"
import { QuizProvider } from "@/contexts/quiz-context"
import { UserProvider } from "@/contexts/user-context"
import { useAuth } from "@/lib/auth/client"
import { useRouter, usePathname } from "next/navigation"
import { useSession } from "next-auth/react"
import { safeSignOut } from "@/lib/auth/logout"
import { Search, Loader2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { FileText, User, History } from "lucide-react"
import { globalSearchData } from "@/lib/search-data"

export default function AdminLayoutClient({ children }: { children: React.ReactNode }) {
  const [isMounted, setIsMounted] = useState(false)
  const [isAdminSessionChecked, setIsAdminSessionChecked] = useState(false)
  const { isAuthenticated, isLoading } = useAuth()
  const { data: session, status } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const { open, isMobile } = useSidebar()
  const [searchQuery, setSearchQuery] = useState("")
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)
  const [realUsers, setRealUsers] = useState<any[]>([])
  const [realLogs, setRealLogs] = useState<any[]>([])
  const [isLoadingSearchData, setIsLoadingSearchData] = useState(false)

  useEffect(() => {
    setIsMounted(true)
  }, [])

  // Auto-logout admin accounts when browser is closed/reopened
  // Uses a localStorage heartbeat so new tabs within the same browser session
  // don't trigger logout, but a browser close+reopen does.
  useEffect(() => {
    if (!isMounted || status === "loading") return
    if (!isAuthenticated || !session) return

    const userRole = (session?.user as any)?.role || "user"
    if (userRole !== "admin") {
      setIsAdminSessionChecked(true)
      return
    }

    const ADMIN_SESSION_KEY = "mentor.adminSessionActive"
    const ADMIN_HEARTBEAT_KEY = "mentor.adminTabHeartbeat"
    const HEARTBEAT_INTERVAL_MS = 3000
    const HEARTBEAT_STALE_MS = 10000

    const isSessionActive = sessionStorage.getItem(ADMIN_SESSION_KEY)

    if (!isSessionActive) {
      // sessionStorage flag is missing — could be a new tab OR a browser reopen
      const otpVerified = (session?.user as any)?.otpVerified
      if (otpVerified === true) {
        // Check if another admin tab is alive via localStorage heartbeat
        const lastHeartbeat = localStorage.getItem(ADMIN_HEARTBEAT_KEY)
        const heartbeatAge = lastHeartbeat ? Date.now() - Number(lastHeartbeat) : Infinity

        if (heartbeatAge > HEARTBEAT_STALE_MS) {
          // No recent heartbeat — browser was closed and reopened, sign out
          localStorage.removeItem(ADMIN_HEARTBEAT_KEY)
          localStorage.setItem("mentor.adminAutoLogout", "1")
          safeSignOut({ redirect: true, callbackUrl: "/" })
          return
        }
        // Recent heartbeat — another tab is active, this is just a new tab
      }
    }

    // Mark this tab's session as active
    sessionStorage.setItem(ADMIN_SESSION_KEY, "1")
    setIsAdminSessionChecked(true)

    // Write heartbeat periodically so sibling tabs and future tabs can detect us
    const writeHeartbeat = () => localStorage.setItem(ADMIN_HEARTBEAT_KEY, String(Date.now()))
    writeHeartbeat()
    const heartbeatTimer = setInterval(writeHeartbeat, HEARTBEAT_INTERVAL_MS)

    return () => clearInterval(heartbeatTimer)
  }, [isMounted, isAuthenticated, session, status])

  useEffect(() => {
    if (!isSearchOpen || searchQuery.length === 0) return

    let cancelled = false
    const fetchSearchData = async () => {
      try {
        setIsLoadingSearchData(true)
        const [usersResponse, logsResponse] = await Promise.all([
          fetch("/api/admin/users?limit=100", { cache: "no-store" }),
          fetch("/api/admin/activity-logs?limit=50", { cache: "no-store" }),
        ])

        if (cancelled) return

        if (usersResponse.ok) {
          const usersData = await usersResponse.json()
          setRealUsers(usersData.users || [])
        }

        if (logsResponse.ok) {
          const logsData = await logsResponse.json()
          setRealLogs(logsData.logs || [])
        }
      } catch (error) {
        // Silently fail - search will work with empty data
      } finally {
        if (!cancelled) {
          setIsLoadingSearchData(false)
        }
      }
    }

    const timeoutId = setTimeout(fetchSearchData, 300)
    return () => {
      cancelled = true
      clearTimeout(timeoutId)
    }
  }, [isSearchOpen, searchQuery])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  useEffect(() => {
    if (isMounted && status !== "loading") {
      if (!isAuthenticated || !session) {
        const timer = setTimeout(() => {
          router.push("/")
        }, 500)
        return () => clearTimeout(timer)
      }

      const userRole = (session?.user as any)?.role || "user"
      const otpVerified = (session?.user as any)?.otpVerified

      if (userRole === "admin" && otpVerified !== true) {
        if (!pathname?.startsWith("/admin/verify-otp")) {
          const timer = setTimeout(() => {
            router.push("/admin/verify-otp")
          }, 500)
          return () => clearTimeout(timer)
        }
      }

      if (userRole !== "admin") {
        fetch("/api/auth/debug-role")
          .then((res) => res.json())
          .then((data) => {
            const dbRoleByEmail = data.database?.byEmail?.role
            const dbRoleById = data.database?.byId?.role

            if (dbRoleByEmail === "admin" || dbRoleById === "admin") {
              fetch("/api/auth/session", { cache: "no-store" })
                .then(() => {
                  window.location.reload()
                })
                .catch(() => {
                  const timer = setTimeout(() => {
                    router.push("/dashboard")
                  }, 500)
                  return () => clearTimeout(timer)
                })
            } else {
              const timer = setTimeout(() => {
                router.push("/dashboard")
              }, 500)
              return () => clearTimeout(timer)
            }
          })
          .catch(() => {
            const timer = setTimeout(() => {
              router.push("/dashboard")
            }, 500)
            return () => clearTimeout(timer)
          })
      }
    }
  }, [isMounted, isAuthenticated, isLoading, session, status, router])

  const showAuthLoading = !isMounted || isLoading || status === "loading" || !isAdminSessionChecked
  const userRole = (session?.user as any)?.role || "user"
  const otpVerified = (session?.user as any)?.otpVerified

  if (!showAuthLoading && (userRole !== "admin" || (userRole === "admin" && otpVerified !== true))) {
    return null
  }

  // Filter search results with real data (truncated for brevity)
  const filteredResults = {
    pages: globalSearchData.pages.filter((p) =>
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.subtitle.toLowerCase().includes(searchQuery.toLowerCase())
    ),
    users: realUsers
      .filter((u) => {
        const query = searchQuery.toLowerCase()
        const name = (u.name || "").toLowerCase()
        const email = (u.email || "").toLowerCase()
        return name.includes(query) || email.includes(query)
      })
      .slice(0, 5)
      .map((u) => ({
        id: u.id,
        title: u.name || u.email || "Unknown User",
        subtitle: `${u.email} - ${u.role === "admin" ? "Admin" : u.emailVerified ? "Verified" : "Pending"}`,
        href: `/admin/accounts?tab=users&search=${encodeURIComponent(u.email)}`,
      })),
    logs: realLogs
      .filter((l) => {
        const query = searchQuery.toLowerCase()
        const description = (l.description || "").toLowerCase()
        const type = (l.type || "").toLowerCase()
        const userEmail = (l.userEmail || "").toLowerCase()
        return description.includes(query) || type.includes(query) || userEmail.includes(query)
      })
      .slice(0, 5)
      .map((l) => ({
        id: l.id,
        title: l.type?.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()) || "Activity",
        subtitle: `${l.description || ""} ${l.userEmail ? `- ${l.userEmail}` : ""}`,
        href: `/admin/logs?filter=${l.type || "all"}`,
      })),
  }

  const hasResults =
    searchQuery.length > 0 &&
    (filteredResults.users.length > 0 || filteredResults.pages.length > 0 || filteredResults.logs.length > 0)

  if (showAuthLoading) {
    return (
      <div
        className="fixed inset-0 flex items-center justify-center bg-background text-muted-foreground z-50"
        aria-live="polite"
        aria-busy="true"
      >
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
          <p>Loading...</p>
        </div>
      </div>
    )
  }

  return (
    <UserProvider>
      <QuizProvider>
        <div className="hidden md:block">
          <AdminSidebar />
        </div>

        <SidebarInset className="md:ml-0">
          <div className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background px-4">
            {isMobile && <SidebarTrigger className="size-7" />}
            {isMounted && !open && <h1 className="text-lg font-semibold">MENTOR</h1>}
            <div className="ml-auto flex items-center gap-4">{/* search UI omitted for brevity */}</div>
          </div>
          <main className="flex flex-1 flex-col gap-4 p-4 md:p-6 lg:p-8">
            {children}
          </main>
        </SidebarInset>
      </QuizProvider>
    </UserProvider>
  )
}
