"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { useToast } from "@/hooks/use-toast"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  UserPlus,
  UserMinus,
  UserCheck,
  XCircle,
  Shield,
  CheckCircle2,
  Clock,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  Activity,
} from "lucide-react"
import { exportActivityLogs } from "@/lib/export-utils"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface ActivityLog {
  id: string
  type: string
  description: string
  userId?: string
  userEmail?: string
  performedBy: string
  performedByName?: string | null
  createdAt: string
}

const ITEMS_PER_PAGE = 15

export default function ActivityLogsPage() {
  const { toast } = useToast()
  const [logs, setLogs] = useState<ActivityLog[]>([])
  const [allLogs, setAllLogs] = useState<ActivityLog[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [filter, setFilter] = useState<string>("all")
  const [currentPage, setCurrentPage] = useState(1)
  const fetchTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const filterTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  // Memoized fetch function to prevent duplicate calls
  const fetchLogs = useCallback(async () => {
    // Clear any pending fetch
    if (fetchTimeoutRef.current) {
      clearTimeout(fetchTimeoutRef.current)
    }

    // Debounce fetch by 100ms
    fetchTimeoutRef.current = setTimeout(async () => {
      try {
        setIsLoading(true)
        const response = await fetch(`/api/admin/activity-logs?limit=1000&t=${Date.now()}`, {
          cache: "no-store",
        })

        if (!response.ok) {
          throw new Error("Failed to fetch activity logs")
        }

        const data = await response.json()
        setAllLogs(data.logs || [])
      } catch (error) {
        console.error("Failed to fetch activity logs:", error)
        toast({
          title: "Error",
          description: "Failed to load activity logs. Please try again.",
          variant: "destructive",
        })
      } finally {
        setIsLoading(false)
      }
    }, 100)
  }, [toast])

  // Fetch all logs on mount (only once)
  useEffect(() => {
    // Execute immediately on mount (no debounce for initial load)
    const performFetch = async () => {
      try {
        setIsLoading(true)
        const response = await fetch(`/api/admin/activity-logs?limit=1000&t=${Date.now()}`, {
          cache: "no-store",
        })

        if (!response.ok) {
          throw new Error("Failed to fetch activity logs")
        }

        const data = await response.json()
        setAllLogs(data.logs || [])
      } catch (error) {
        console.error("Failed to fetch activity logs:", error)
        toast({
          title: "Error",
          description: "Failed to load activity logs. Please try again.",
          variant: "destructive",
        })
      } finally {
        setIsLoading(false)
      }
    }
    
    performFetch()

    return () => {
      if (fetchTimeoutRef.current) {
        clearTimeout(fetchTimeoutRef.current)
      }
    }
  }, [toast]) // Only re-run if toast changes (unlikely)

  // Debounced filter application
  useEffect(() => {
    // Clear any pending filter
    if (filterTimeoutRef.current) {
      clearTimeout(filterTimeoutRef.current)
    }

    // Debounce filter by 150ms
    filterTimeoutRef.current = setTimeout(() => {
      if (filter === "all") {
        setLogs(allLogs)
      } else {
        setLogs(allLogs.filter((log) => log.type === filter))
      }
      setCurrentPage(1) // Reset to first page when filter changes
    }, 150)

    return () => {
      if (filterTimeoutRef.current) {
        clearTimeout(filterTimeoutRef.current)
      }
    }
  }, [filter, allLogs])

  // Calculate pagination
  const totalPages = Math.ceil(logs.length / ITEMS_PER_PAGE)
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
  const endIndex = startIndex + ITEMS_PER_PAGE
  const paginatedLogs = logs.slice(startIndex, endIndex)

  const handlePrevious = useCallback(() => {
    setCurrentPage((prev) => {
      if (prev > 1) {
        return prev - 1
      }
      return prev
    })
  }, [])

  const handleNext = useCallback(() => {
    setCurrentPage((prev) => {
      if (prev < totalPages) {
        return prev + 1
      }
      return prev
    })
  }, [totalPages])

  const handleExport = useCallback(async () => {
    try {
      // Check if there are logs to export for the current filter
      if (logs.length === 0) {
        toast({
          title: "No Data to Export",
          description: `There are no ${filter === "all" ? "activity logs" : filter.replace(/_/g, " ").toLowerCase() + " logs"} to export.`,
          variant: "destructive",
        })
        return
      }

      // Export filtered logs based on current tab
      await exportActivityLogs(logs)
      toast({
        title: "Export Successful",
        description: `${filter === "all" ? "All activity logs" : filter.replace(/_/g, " ").toLowerCase() + " logs"} have been exported to Excel.`,
      })
    } catch (error) {
      console.error("Export error:", error)
      toast({
        title: "Export Failed",
        description: "Failed to export activity logs. Please try again.",
        variant: "destructive",
      })
    }
  }, [logs, filter, toast])

  const getActivityIcon = (type: string) => {
    if (type?.includes("approved")) return <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
    if (type?.includes("rejected")) return <XCircle className="h-3.5 w-3.5 text-red-600" />
    if (type?.includes("created") || type?.includes("invitation")) return <UserPlus className="h-3.5 w-3.5 text-blue-600" />
    if (type?.includes("removed") || type?.includes("deleted")) return <UserMinus className="h-3.5 w-3.5 text-red-600" />
    if (type?.includes("verification")) return <UserCheck className="h-3.5 w-3.5 text-purple-600" />
    if (type?.includes("role")) return <Shield className="h-3.5 w-3.5 text-amber-600" />
    return <Clock className="h-3.5 w-3.5 text-muted-foreground" />
  }

  const formatTime = (dateString: string) => {
    try {
      const date = new Date(dateString)
      return date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    } catch {
      return "N/A"
    }
  }

  const getActionName = (type: string) => {
    if (!type) return "Activity"
    return type
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c: string) => c.toUpperCase())
  }

  // Memoize filter options to prevent recalculation on every render
  const filterOptions = useMemo(() => {
    // Use allLogs for counts, not filtered logs
    return [
      { value: "all", label: "All", icon: Activity, count: allLogs.length },
      { value: "user_created", label: "Created", icon: UserPlus, count: allLogs.filter(l => l.type === "user_created").length },
      { value: "user_removed", label: "Removed", icon: UserMinus, count: allLogs.filter(l => l.type === "user_removed").length },
      { value: "verification_approved", label: "Approved", icon: CheckCircle2, count: allLogs.filter(l => l.type === "verification_approved").length },
      { value: "verification_rejected", label: "Rejected", icon: XCircle, count: allLogs.filter(l => l.type === "verification_rejected").length },
      { value: "admin_invitation", label: "Invitations", icon: Shield, count: allLogs.filter(l => l.type === "admin_invitation").length },
    ]
  }, [allLogs])

  // Memoize debounced filter handler
  const handleFilterChange = useCallback((value: string) => {
    // Clear any pending filter change
    if (filterTimeoutRef.current) {
      clearTimeout(filterTimeoutRef.current)
    }
    
    // Debounce filter change by 200ms
    filterTimeoutRef.current = setTimeout(() => {
      setFilter(value)
    }, 200)
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Activity Logs</h2>
        <p className="text-muted-foreground mt-2">View all system activities and administrative actions.</p>
      </div>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-2xl font-semibold tracking-tight">Activity Logs</CardTitle>
                <p className="text-sm text-muted-foreground mt-1">Monitor system events and administrative actions</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExport}
                disabled={isLoading || logs.length === 0}
                className="gap-2"
              >
                <Download className="h-4 w-4" />
                Export
              </Button>
            </div>
            <div className="flex items-center gap-3 border-t pt-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Filter className="h-4 w-4" />
                <span className="font-medium">Filter by type:</span>
              </div>
              <div className="flex-1 w-full overflow-x-auto">
                <Tabs value={filter} onValueChange={handleFilterChange} className="w-full">
                  <TabsList className="inline-flex h-9 items-center justify-start rounded-lg bg-muted p-1 text-muted-foreground">
                    {filterOptions.map((option) => {
                      const Icon = option.icon
                      const isActive = filter === option.value
                      return (
                        <TabsTrigger
                          key={option.value}
                          value={option.value}
                          className="relative gap-1.5 px-3 py-1.5 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm transition-all whitespace-nowrap"
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-medium">{option.label}</span>
                          {option.count > 0 && (
                            <span className={`ml-1 px-1.5 py-0.5 text-xs rounded-full font-semibold min-w-[1.5rem] text-center ${
                              isActive 
                                ? "bg-primary/10 text-primary" 
                                : "bg-muted-foreground/10 text-muted-foreground"
                            }`}>
                              {option.count}
                            </span>
                          )}
                        </TabsTrigger>
                      )
                    })}
                  </TabsList>
                </Tabs>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <p className="text-sm text-muted-foreground">Loading activity logs...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className="flex items-center justify-center py-8">
              <p className="text-sm text-muted-foreground">No activity logs found.</p>
            </div>
          ) : (
            <>
              <div className="w-full">
                <table className="w-full table-fixed border-collapse text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left font-medium p-2 text-xs uppercase text-muted-foreground w-[15%]">Action</th>
                      <th className="text-left font-medium p-2 text-xs uppercase text-muted-foreground w-[35%]">Description</th>
                      <th className="text-left font-medium p-2 text-xs uppercase text-muted-foreground w-[18%]">User</th>
                      <th className="text-left font-medium p-2 text-xs uppercase text-muted-foreground w-[18%]">Performed By</th>
                      <th className="text-right font-medium p-2 text-xs uppercase text-muted-foreground w-[14%]">Date & Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedLogs.map((log) => (
                      <tr key={log.id} className="border-b hover:bg-muted/50">
                        <td className="p-2 w-[15%]">
                          <div className="flex items-center gap-2 min-w-0">
                            {getActivityIcon(log.type)}
                            <span className="text-xs font-medium truncate">{getActionName(log.type)}</span>
                          </div>
                        </td>
                        <td className="p-2 w-[35%]">
                          <span className="text-xs text-muted-foreground truncate block">{log.description}</span>
                        </td>
                        <td className="p-2 w-[18%]">
                          <span className="text-xs text-muted-foreground truncate block">
                            {log.userEmail || log.userId || "—"}
                          </span>
                        </td>
                        <td className="p-2 w-[18%]">
                          <span className="text-xs text-muted-foreground truncate block">
                            {log.performedByName || log.performedBy || "—"}
                          </span>
                        </td>
                        <td className="p-2 text-right w-[14%]">
                          <span className="text-xs text-muted-foreground truncate block">{formatTime(log.createdAt)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t px-4 py-3">
                  <div className="text-sm text-muted-foreground">
                    Page {currentPage} of {totalPages} ({logs.length} total logs)
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handlePrevious}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4 mr-1" />
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleNext}
                      disabled={currentPage === totalPages}
                    >
                      Next
                      <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}