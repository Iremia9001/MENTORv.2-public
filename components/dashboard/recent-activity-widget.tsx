"use client"

import { useState, useEffect } from "react"
import { Badge } from "@/components/ui/badge"
import { Loader2, Shield, Key, UserCheck, UserX, ShieldCheck } from "lucide-react"
import { useSession } from "next-auth/react"

interface ActivityLog {
  id: string
  type: string
  description: string
  userEmail?: string | null
  createdAt: string
}

export function RecentActivityWidget() {
  const { data: session } = useSession()
  const [activities, setActivities] = useState<ActivityLog[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const fetchActivity = async (showLoading = true) => {
      if (!session?.user?.email) {
        setIsLoading(false)
        return
      }

      try {
        if (showLoading) {
          setIsLoading(true)
        }
        // Fetch activities related to the current user (admin-only endpoint)
        const response = await fetch(`/api/admin/activity-logs?limit=50&t=${Date.now()}`, {
          cache: "no-store",
        })
        if (response.ok) {
          const data = await response.json()
          // Filter to show only activities related to current user
          const userEmail = session.user.email?.toLowerCase()
          const filtered = (data.logs || []).filter(
            (log: ActivityLog) => log.userEmail?.toLowerCase() === userEmail
          )
          setActivities(filtered.slice(0, 5))
        } else if (response.status === 403 || response.status === 401) {
          // User is not admin, don't show activity logs
          setActivities([])
        }
      } catch (error) {
        console.error("Failed to fetch activity:", error)
        // Silently fail - activity logs are optional
      } finally {
        if (showLoading) {
          setIsLoading(false)
        }
      }
    }

    // Initial fetch
    fetchActivity(true)
    
    // Real-time polling: fetch activity every 10 seconds (less frequent for user dashboard)
    const intervalId = setInterval(() => {
      // Only poll if page is visible (not in background tab)
      if (document.visibilityState === "visible" && session?.user?.email) {
        fetchActivity(false)
      }
    }, 10000) // Poll every 10 seconds

    // Cleanup interval on unmount
    return () => clearInterval(intervalId)
  }, [session])

  const formatTime = (dateString: string) => {
    try {
      const date = new Date(dateString)
      const now = new Date()
      const diffMs = now.getTime() - date.getTime()
      const diffMins = Math.floor(diffMs / 60000)
      const diffHours = Math.floor(diffMs / 3600000)
      const diffDays = Math.floor(diffMs / 86400000)

      if (diffMins < 1) return "Just now"
      if (diffMins < 60) return `${diffMins}m ago`
      if (diffHours < 24) return `${diffHours}h ago`
      if (diffDays < 7) return `${diffDays}d ago`
      return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
    } catch {
      return "N/A"
    }
  }

  const getActivityText = (type: string) => {
    if (type === "verification_approved") return "Account verified"
    if (type === "verification_rejected") return "Verification rejected"
    if (type === "user_activated") return "Account activated"
    if (type === "user_deactivated") return "Account deactivated"
    if (type === "admin_added") return "Admin access granted"
    if (type === "forgot_password_request") return "Forgot password"
    if (type === "forgot_password_otp_failed") return "Forgot password"
    if (type === "forgot_password_otp_success") return "Forgot password"
    if (type === "security_alert") return "Security alert"
    return type
  }

  const getActivityIcon = (type: string) => {
    if (type === "verification_approved") return <UserCheck className="h-4 w-4 text-green-600" />
    if (type === "verification_rejected") return <UserX className="h-4 w-4 text-red-600" />
    if (type === "user_activated") return <UserCheck className="h-4 w-4 text-green-600" />
    if (type === "user_deactivated") return <UserX className="h-4 w-4 text-red-600" />
    if (type === "admin_added") return <ShieldCheck className="h-4 w-4 text-blue-600" />
    if (type === "forgot_password_request") return <Key className="h-4 w-4 text-orange-600" />
    if (type === "forgot_password_otp_failed") return <Key className="h-4 w-4 text-orange-600" />
    if (type === "forgot_password_otp_success") return <Key className="h-4 w-4 text-orange-600" />
    if (type === "security_alert") return <Shield className="h-4 w-4 text-red-600" />
    return <Shield className="h-4 w-4 text-gray-600" />
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-4 w-4 animate-spin mr-2" />
        <span className="text-sm text-muted-foreground">Loading activity...</span>
      </div>
    )
  }

  if (activities.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-muted-foreground">No recent activity</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {activities.map((activity) => (
        <div key={activity.id} className="flex items-center justify-between p-3 border rounded-lg">
          <div className="flex items-center gap-3 flex-1">
            {getActivityIcon(activity.type)}
            <div className="flex-1">
              <p className="text-sm font-medium">{getActivityText(activity.type)}</p>
              <p className="text-xs text-muted-foreground mt-1">{activity.description}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs">
              {formatTime(activity.createdAt)}
            </Badge>
          </div>
        </div>
      ))}
    </div>
  )
}

