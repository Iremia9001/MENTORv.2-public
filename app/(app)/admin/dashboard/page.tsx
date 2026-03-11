"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Users, UserCheck, UserX, Clock, ArrowRight, CheckCircle2, XCircle, Shield, ShieldOff, Search, Key, UserPlus, UserMinus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Skeleton } from "@/components/ui/skeleton"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth/client"
import { Loader2 } from "lucide-react"

// Stats will be fetched from API

// Chart data will be fetched from API
const chartConfig = {
  users: {
    label: "Users",
    color: "hsl(var(--chart-1))",
  },
}

export default function AdminDashboardPage() {
  const { user } = useAuth()
  const [isLoading, setIsLoading] = useState(true)
  const [recentActivity, setRecentActivity] = useState<any[]>([])
  const [isLoadingActivity, setIsLoadingActivity] = useState(true)
  const [stats, setStats] = useState([
    {
      title: "Total Users",
      value: "0",
      icon: Users,
      trend: "",
      trendUp: true,
    },
    {
      title: "Pending Verifications",
      value: "0",
      icon: Clock,
      trend: "",
      trendUp: true,
    },
    {
      title: "Verified Accounts",
      value: "0",
      icon: UserCheck,
      trend: "",
      trendUp: true,
    },
    {
      title: "Rejected Accounts",
      value: "0",
      icon: UserX,
      trend: "",
      trendUp: false,
    },
  ])
  const [isLoadingStats, setIsLoadingStats] = useState(true)
  const [chartData, setChartData] = useState<{ month: string; users: number }[]>([])
  const [isLoadingChart, setIsLoadingChart] = useState(true)

  // Get professional greeting based on time of day
  const getProfessionalGreeting = (): string => {
    const hour = new Date().getHours()
    if (hour < 12) {
      return "Good morning"
    } else if (hour < 17) {
      return "Good afternoon"
    } else {
      return "Good evening"
    }
  }

  // Get admin first name or title
  const getAdminDisplayName = (): string => {
    if (user?.name) {
      // Extract first name only
      const firstName = user.name.trim().split(/\s+/)[0]
      return firstName
    } else if (user?.email) {
      // Use email prefix as fallback
      const emailPrefix = user.email.split("@")[0]
      return emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1)
    }
    return "Administrator"
  }

  const greeting = getProfessionalGreeting()
  const adminDisplayName = getAdminDisplayName()

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 1000)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    const fetchStats = async () => {
      try {
        setIsLoadingStats(true)
        // Add cache-busting to ensure fresh data
        const response = await fetch(`/api/admin/stats?t=${Date.now()}`, {
          cache: "no-store",
        })
        if (response.ok) {
          const data = await response.json()
          setStats([
            {
              title: "Total Users",
              value: data.totalUsers?.toLocaleString() || "0",
              icon: Users,
              trend: "",
              trendUp: true,
            },
            {
              title: "Pending Verifications",
              value: data.pendingVerifications?.toLocaleString() || "0",
              icon: Clock,
              trend: "",
              trendUp: true,
            },
            {
              title: "Verified Accounts",
              value: data.verifiedAccounts?.toLocaleString() || "0",
              icon: UserCheck,
              trend: "",
              trendUp: true,
            },
            {
              title: "Rejected Accounts",
              value: data.rejectedAccounts?.toLocaleString() || "0",
              icon: UserX,
              trend: "",
              trendUp: false,
            },
          ])
          
          // Update chart data if provided
          if (data.chartData) {
            setChartData(data.chartData)
            setIsLoadingChart(false)
          }
        } else {
          console.error("Failed to fetch stats:", response.status, response.statusText)
        }
      } catch (error) {
        console.error("Failed to fetch stats:", error)
      } finally {
        setIsLoadingStats(false)
      }
    }
    fetchStats()
    
    // Refresh stats every 30 seconds
    const interval = setInterval(fetchStats, 30000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const fetchActivity = async (showLoading = true) => {
      try {
        if (showLoading) {
          setIsLoadingActivity(true)
        }
        const response = await fetch(`/api/admin/activity-logs?limit=7&t=${Date.now()}`, {
          cache: "no-store",
        })
        if (response.ok) {
          const data = await response.json()
          setRecentActivity(data.logs || [])
        }
      } catch (error) {
        console.error("Failed to fetch activity logs:", error)
      } finally {
        if (showLoading) {
          setIsLoadingActivity(false)
        }
      }
    }
    
    // Initial fetch
    fetchActivity(true)
    
    // Real-time polling: fetch activity every 5 seconds
    const intervalId = setInterval(() => {
      // Only poll if page is visible (not in background tab)
      if (document.visibilityState === "visible") {
        fetchActivity(false)
      }
    }, 5000) // Poll every 5 seconds

    // Cleanup interval on unmount
    return () => clearInterval(intervalId)
  }, [])

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-4 rounded-full" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-8 w-16 mb-2" />
                <Skeleton className="h-3 w-32" />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-32" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-[300px] w-full" />
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      <div>
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-balance">
          {greeting}, {adminDisplayName}
        </h2>
        <p className="text-muted-foreground mt-2">Welcome to the Administrator Dashboard. Manage your platform, users, and system settings.</p>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.title}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {isLoadingStats ? (
                  <Skeleton className="h-8 w-16 mb-2" />
                ) : (
                  <>
                    <div className="text-2xl font-bold">{stat.value}</div>
                    {stat.trend && (
                      <p className={`text-xs ${stat.trendUp ? "text-green-600" : "text-red-600"}`}>
                        {stat.trend} from last month
                      </p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Chart and Recent Activity Side by Side */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Chart */}
        <Card>
          <CardHeader>
            <CardTitle>User Growth</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoadingChart || chartData.length === 0 ? (
              <div className="h-[360px] flex items-center justify-center">
                <Skeleton className="h-[360px] w-full" />
              </div>
            ) : (
              <ChartContainer config={chartConfig} className="h-[360px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="fillUsers" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--color-users)" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="var(--color-users)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} className="text-xs" />
                    <YAxis tickLine={false} axisLine={false} tickMargin={8} className="text-xs" />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Area
                      type="monotone"
                      dataKey="users"
                      stroke="var(--color-users)"
                      fill="url(#fillUsers)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

         {/* Recent Activity */}
         <Card className="flex flex-col">
           <CardHeader className="flex flex-row items-center justify-between pb-1 -mb-4">
             <CardTitle className="text-base">Recent Activity</CardTitle>
             <Button variant="ghost" size="sm" asChild className="h-7 text-xs">
               <Link href="/admin/logs">
                 View All
                 <ArrowRight className="ml-1 h-3 w-3" />
               </Link>
             </Button>
           </CardHeader>
           <CardContent className="p-6 pt-0">
             {isLoadingActivity ? (
               <div className="flex items-center justify-center h-[360px]">
                 <Loader2 className="h-4 w-4 animate-spin inline mr-2" />
                 <span className="text-sm text-muted-foreground">Loading activity...</span>
               </div>
             ) : recentActivity.length === 0 ? (
               <div className="flex items-center justify-center h-[360px] text-muted-foreground">
                 <span className="text-sm">No recent activity</span>
               </div>
             ) : (
               <div className="flex flex-col">
                 <Table>
                   <TableHeader>
                     <TableRow>
                       <TableHead className="h-8 text-xs">Action</TableHead>
                       <TableHead className="h-8 text-xs">User</TableHead>
                       <TableHead className="h-8 text-right text-xs">Time</TableHead>
                     </TableRow>
                   </TableHeader>
                   <TableBody>
                     {recentActivity.slice(0, 9).map((activity) => {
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

                      const getStatus = (type: string) => {
                        if (type.includes("approved") || type.includes("activated") || type.includes("added")) {
                          return "success"
                        }
                        if (type.includes("rejected") || type.includes("deactivated") || type.includes("removed")) {
                          return type.includes("deactivated") ? "disabled" : "rejected"
                        }
                        return "info"
                      }

                      const getActivityIcon = (type: string) => {
                        switch (type) {
                          case "verification_approved":
                            return <CheckCircle2 className="h-3 w-3 text-green-600 shrink-0" />
                          case "verification_rejected":
                            return <XCircle className="h-3 w-3 text-red-600 shrink-0" />
                          case "user_created":
                            return <UserPlus className="h-3 w-3 text-blue-600 shrink-0" />
                          case "user_activated":
                            return <UserCheck className="h-3 w-3 text-green-600 shrink-0" />
                          case "user_deactivated":
                            return <UserX className="h-3 w-3 text-red-600 shrink-0" />
                          case "user_deleted":
                            return <UserMinus className="h-3 w-3 text-destructive shrink-0" />
                          case "admin_added":
                            return <Shield className="h-3 w-3 text-blue-600 shrink-0" />
                          case "admin_removed":
                            return <ShieldOff className="h-3 w-3 text-orange-600 shrink-0" />
                          case "search_query":
                            return <Search className="h-3 w-3 text-purple-600 shrink-0" />
                          case "forgot_password_request":
                          case "forgot_password_otp_failed":
                          case "forgot_password_otp_success":
                            return <Key className="h-3 w-3 text-orange-600 shrink-0" />
                          case "security_alert":
                            return <Shield className="h-3 w-3 text-red-600 shrink-0" />
                          default:
                            return null
                        }
                      }

                      const getActivityBadge = (type: string) => {
                        switch (type) {
                          case "verification_approved":
                            return <Badge className="bg-green-100 text-green-800 hover:bg-green-100 text-[10px] px-1.5 py-0 h-4">Approved</Badge>
                          case "verification_rejected":
                            return <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">Rejected</Badge>
                          case "user_created":
                            return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100 text-[10px] px-1.5 py-0 h-4">User Created</Badge>
                          case "user_activated":
                            return <Badge className="bg-green-100 text-green-800 hover:bg-green-100 text-[10px] px-1.5 py-0 h-4">Activated</Badge>
                          case "user_deactivated":
                            return <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">Deactivated</Badge>
                          case "user_deleted":
                            return <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">Deleted</Badge>
                          case "admin_added":
                            return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100 text-[10px] px-1.5 py-0 h-4">Admin Added</Badge>
                          case "admin_removed":
                            return <Badge variant="outline" className="border-orange-500 text-orange-700 text-[10px] px-1.5 py-0 h-4">Admin Removed</Badge>
                          case "search_query":
                            return <Badge className="bg-purple-100 text-purple-800 hover:bg-purple-100 text-[10px] px-1.5 py-0 h-4">Search</Badge>
                          case "forgot_password_request":
                            return <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100 text-[10px] px-1.5 py-0 h-4">Request</Badge>
                          case "forgot_password_otp_failed":
                            return <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">Failed</Badge>
                          case "forgot_password_otp_success":
                            return <Badge className="bg-green-100 text-green-800 hover:bg-green-100 text-[10px] px-1.5 py-0 h-4">Success</Badge>
                          case "security_alert":
                            return <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">Alert</Badge>
                          default:
                            return <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">{type}</Badge>
                        }
                      }

                      const getActionName = (type: string) => {
                        if (type === "verification_approved") return "Account Approved"
                        if (type === "verification_rejected") return "Account Rejected"
                        if (type === "user_created") return "User Created"
                        if (type === "user_activated") return "User Activated"
                        if (type === "user_deactivated") return "User Deactivated"
                        if (type === "user_deleted") return "User Deleted"
                        if (type === "admin_added") return "Admin Added"
                        if (type === "admin_removed") return "Admin Removed"
                        if (type === "search_query") return "Search Query"
                        if (type === "forgot_password_request") return "Forgot Password"
                        if (type === "forgot_password_otp_failed") return "Forgot Password"
                        if (type === "forgot_password_otp_success") return "Forgot Password"
                        if (type === "security_alert") return "Security Alert"
                        return type
                      }

                      return (
                        <TableRow key={activity.id} className="h-10">
                          <TableCell className="py-1.5">
                            <div className="flex items-center gap-1.5">
                              {getActivityIcon(activity.type)}
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <span className="text-xs font-medium truncate">{getActionName(activity.type)}</span>
                                {getActivityBadge(activity.type)}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="py-1.5 text-xs text-muted-foreground truncate max-w-[100px]">
                            {activity.userEmail || activity.userId || "—"}
                          </TableCell>
                          <TableCell className="py-1.5 text-right text-xs text-muted-foreground">
                            {formatTime(activity.createdAt)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
