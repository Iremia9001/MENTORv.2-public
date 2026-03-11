"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useToast } from "@/hooks/use-toast"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
// Added icons for view details, verification status, and ID Preview
import { CheckCircle2, XCircle, AlertCircle, Eye } from "lucide-react"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { sanitizeUserText } from "@/lib/text-security"

// Enhanced mock data with ID images and verification details
const verificationRequests = [
  {
    id: "USR-001",
    name: "John Doe",
    email: "john.doe@example.com",
    date: "2024-03-20",
    status: "Pending",
    idImage: "/student-id-card-preview.jpg",
    idType: "Student ID",
    aiVerification: {
      status: "verified",
      confidence: 95,
      checks: {
        studentIdFound: true,
        imageClarity: true,
        schoolVisible: true,
        contentReadable: true,
      },
    },
  },
  {
    id: "USR-002",
    name: "Jane Smith",
    email: "jane.smith@example.com",
    date: "2024-03-19",
    status: "Approved",
    idImage: "/placeholder.svg?key=puhid",
    idType: "Passport",
    aiVerification: {
      status: "verified",
      confidence: 98,
      checks: {
        studentIdFound: true,
        imageClarity: true,
        schoolVisible: true,
        contentReadable: true,
      },
    },
  },
  {
    id: "USR-003",
    name: "Mike Wilson",
    email: "mike.wilson@example.com",
    date: "2024-03-18",
    status: "Pending",
    idImage: "/placeholder.svg?key=bt1fg",
    idType: "National ID",
    aiVerification: {
      status: "warning",
      confidence: 72,
      checks: {
        studentIdFound: true,
        imageClarity: true,
        schoolVisible: true,
        contentReadable: true,
      },
    },
  },
  {
    id: "USR-004",
    name: "Sarah Johnson",
    email: "sarah.j@example.com",
    date: "2024-03-17",
    status: "Rejected",
    idImage: "/placeholder.svg?key=95054",
    idType: "Driver's License",
    aiVerification: {
      status: "failed",
      confidence: 45,
      checks: {
        studentIdFound: true,
        imageClarity: true,
        schoolVisible: true,
        contentReadable: true,
      },
    },
  },
  {
    id: "USR-005",
    name: "Alex Brown",
    email: "alex.brown@example.com",
    date: "2024-03-16",
    status: "Pending",
    idImage: "/placeholder.svg?key=t1xb4",
    idType: "State ID",
    aiVerification: {
      status: "verified",
      confidence: 89,
      checks: {
        studentIdFound: true,
        imageClarity: true,
        schoolVisible: true,
        contentReadable: true,
      },
    },
  },
]

export default function VerificationPage() {
  const { toast } = useToast()
  const [selectedUser, setSelectedUser] = useState<any>(null)
  const [isApproveModalOpen, setIsApproveModalOpen] = useState(false)
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false)
  // Added state for details modal
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false)
  const [requests, setRequests] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<"pending" | "approved" | "rejected">("pending")
  const [realTimeConfidence, setRealTimeConfidence] = useState<number | null>(null)
  // Rejection reason state
  const [rejectionReason, setRejectionReason] = useState("")
  const [customRejectionReason, setCustomRejectionReason] = useState("")
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  // Refs to prevent duplicate calls
  const isFetchingRef = useRef(false)

  // Fetch verification requests from the database
  const fetchVerificationRequests = useCallback(async (showLoading = false) => {
    // Prevent duplicate calls
    if (isFetchingRef.current && !showLoading) {
      return
    }

    if (isFetchingRef.current && !showLoading) return
    
    try {
      isFetchingRef.current = true
      if (showLoading) {
        setIsLoading(true)
      }

      const response = await fetch(`/api/admin/users?t=${Date.now()}`, {
        cache: "no-store",
      })
    
      if (!response.ok) {
      // Check if response is JSON before parsing
      const contentType = response.headers.get("content-type")
      let errorMessage = "Failed to fetch verification requests"
      
      if (contentType && contentType.includes("application/json")) {
        try {
          const errorData = await response.json()
          errorMessage = errorData.error || errorMessage
        } catch (jsonError) {
          // If JSON parsing fails, use status-based message
          errorMessage = `Server error (${response.status})`
        }
      } else {
        errorMessage = `Server error (${response.status}): ${response.statusText || "Unknown error"}`
      }
      
      throw new Error(errorMessage)
    }

    const data = await response.json()
    const usersFromApi = (data.users || []) as {
      id: string
      email: string
      name?: string | null
      image?: string | null
      emailVerified: boolean
      verificationRejected?: boolean
      createdAt: string | null
    }[]

    // Map users to verification request format
    const mapped = usersFromApi.map((u) => ({
      id: u.id,
      name: u.name || u.email.split("@")[0],
      email: u.email,
      date: u.createdAt
        ? new Date(u.createdAt).toLocaleDateString("en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
          })
        : "N/A",
      status: u.emailVerified ? "Approved" : (u.verificationRejected ? "Rejected" : "Pending"),
      idImage: (u as any).image || "/placeholder.svg",
      idType: "Student ID",
      aiVerification: {
        status: u.emailVerified ? "verified" : "warning",
        confidence: u.emailVerified ? 95 : 72,
        checks: {
          studentIdFound: true,
          imageClarity: true,
          schoolVisible: true,
          contentReadable: true,
        },
      },
    }))

      setRequests(mapped)
    } catch (err) {
      console.error("Failed to fetch verification requests:", err)
      const errorMessage = err instanceof Error ? err.message : "Failed to fetch verification requests"
      
      // Only show toast on initial load to avoid spam
      if (showLoading) {
        toast({
          title: "Error",
          description: errorMessage,
          variant: "destructive",
        })
      }
      
      // Set empty array on error to show empty state
      setRequests([])
    } finally {
      isFetchingRef.current = false
      if (showLoading) {
        setIsLoading(false)
      }
    }
  }, [toast])

  // Initial fetch on mount
  useEffect(() => {
    fetchVerificationRequests(true)
  }, [fetchVerificationRequests])

  // Real-time polling: fetch verification requests every 5 seconds
  useEffect(() => {
    let intervalId: NodeJS.Timeout | null = null
    
    // Only start polling if page is visible
    const startPolling = () => {
      if (document.visibilityState === "visible") {
        intervalId = setInterval(() => {
          // Only poll if page is visible (not in background tab)
          if (document.visibilityState === "visible" && !isFetchingRef.current) {
            fetchVerificationRequests(false)
          }
        }, 5000) // Poll every 5 seconds
      }
    }
    
    startPolling()
    
    // Listen for visibility changes
    const handleVisibilityChange = () => {
      if (intervalId) {
        clearInterval(intervalId)
        intervalId = null
      }
      if (document.visibilityState === "visible") {
        startPolling()
      }
    }
    
    document.addEventListener("visibilitychange", handleVisibilityChange)

    // Cleanup interval on unmount
    return () => {
      if (intervalId) {
        clearInterval(intervalId)
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [fetchVerificationRequests])

  // Update selected user data in real-time when modal is open (optimized)
  useEffect(() => {
    if (!isDetailsModalOpen || !selectedUser) return

    let intervalId: NodeJS.Timeout | null = null
    let updateTimeoutRef: NodeJS.Timeout | null = null

    const updateSelectedUser = () => {
      // Clear any pending update
      if (updateTimeoutRef) {
        clearTimeout(updateTimeoutRef)
      }
      
      // Debounce update by 100ms
      updateTimeoutRef = setTimeout(() => {
        const updatedUser = requests.find((r) => r.id === selectedUser.id)
        if (updatedUser) {
          // Update confidence if it changed
          const newConfidence = updatedUser.aiVerification.confidence
          setRealTimeConfidence((prevConfidence) => {
            return prevConfidence !== newConfidence ? newConfidence : prevConfidence
          })
          // Update selectedUser if other data changed
          setSelectedUser((prevUser: any) => {
            if (
              updatedUser.status !== prevUser.status ||
              updatedUser.email !== prevUser.email ||
              updatedUser.name !== prevUser.name
            ) {
              return updatedUser
            }
            return prevUser
          })
        }
      }, 100)
    }

    // Update immediately
    updateSelectedUser()

    // Set up interval to update every 3 seconds (reduced from 2s) when modal is open
    // Only update if page is visible
    if (document.visibilityState === "visible") {
      intervalId = setInterval(() => {
        if (document.visibilityState === "visible" && isDetailsModalOpen) {
          updateSelectedUser()
        }
      }, 3000) // Update every 3 seconds (reduced frequency)
    }
    
    // Listen for visibility changes
    const handleVisibilityChange = () => {
      if (intervalId) {
        clearInterval(intervalId)
        intervalId = null
      }
      if (document.visibilityState === "visible" && isDetailsModalOpen) {
        intervalId = setInterval(() => {
          if (document.visibilityState === "visible" && isDetailsModalOpen) {
            updateSelectedUser()
          }
        }, 3000)
      }
    }
    
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      if (intervalId) {
        clearInterval(intervalId)
      }
      if (updateTimeoutRef) {
        clearTimeout(updateTimeoutRef)
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [isDetailsModalOpen, selectedUser?.id, requests])

  const handleAction = (user: any, action: "approve" | "reject") => {
    setSelectedUser(user)
    if (action === "approve") {
      setIsApproveModalOpen(true)
    } else {
      setIsRejectModalOpen(true)
    }
  }

  // Added function to view user details and ID
  const handleViewDetails = (user: any) => {
    setSelectedUser(user)
    setRealTimeConfidence(user.aiVerification.confidence)
    setIsDetailsModalOpen(true)
  }

  const confirmAction = async (action: "approved" | "rejected") => {
    if (!selectedUser) return

    // Validate rejection reason
    if (action === "rejected") {
      const finalReason = rejectionReason === "other" ? customRejectionReason.trim() : rejectionReason
      if (!finalReason) {
        toast({
          title: "Reason Required",
          description: "Please select or provide a reason for rejecting the verification.",
          variant: "destructive",
        })
        return
      }
    }

    // Optimistic UI update - update immediately for better UX
    const userEmail = selectedUser.email
    const newStatus = action === "approved" ? "Approved" : "Rejected"
    
    // Optimistically update the requests list
    setRequests((prevRequests) => {
      return prevRequests.map((req) => {
        if (req.id === selectedUser.id || req.email === userEmail) {
          return {
            ...req,
            status: newStatus,
            aiVerification: {
              ...req.aiVerification,
              status: action === "approved" ? "verified" : "warning",
              confidence: action === "approved" ? 95 : 72,
            },
          }
        }
        return req
      })
    })

    // Close modals immediately
    setIsApproveModalOpen(false)
    setIsRejectModalOpen(false)
    setIsDetailsModalOpen(false)

    // Switch to appropriate tab immediately
    if (action === "approved") {
      setActiveTab("approved")
    } else {
      setActiveTab("rejected")
    }

    // Clear state immediately
    const savedUser = selectedUser
    setSelectedUser(null)
    setRejectionReason("")
    setCustomRejectionReason("")

    try {
      const finalReason = action === "rejected" 
        ? (rejectionReason === "other" ? customRejectionReason.trim() : rejectionReason)
        : undefined

      const response = await fetch(`/api/admin/verification/${savedUser.email}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: action === "approved" ? "approve" : "reject",
          reason: finalReason,
        }),
      })

      if (!response.ok) {
        // Rollback optimistic update on error
        setRequests((prevRequests) => {
          return prevRequests.map((req) => {
            if (req.id === savedUser.id || req.email === savedUser.email) {
              return {
                ...req,
                status: savedUser.status,
                aiVerification: savedUser.aiVerification,
              }
            }
            return req
          })
        })
        
        // Check if response is JSON before parsing
        const contentType = response.headers.get("content-type")
        let errorMessage = "Failed to process verification"
        
        if (contentType && contentType.includes("application/json")) {
          try {
            const data = await response.json()
            errorMessage = data.error || errorMessage
          } catch (jsonError) {
            // If JSON parsing fails, use default error message
            errorMessage = `Server error (${response.status})`
          }
        } else {
          // If response is not JSON (might be HTML error page), use status-based message
          errorMessage = `Server error (${response.status}): ${response.statusText || "Unknown error"}`
        }
        
        throw new Error(errorMessage)
      }

      toast({
        title: `Account ${action === "approved" ? "Approved" : "Rejected"}`,
        description: `User ${savedUser.email} has been ${action}. Email notification sent.`,
      })

      // Refresh in background (non-blocking)
      fetchVerificationRequests(false).catch((err: Error) => {
        console.error("Background refresh failed:", err)
      })
      
      return
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      toast({
        title: "Error",
        description: `Failed to ${action === "approved" ? "approve" : "reject"} account: ${errorMessage}`,
        variant: "destructive",
      })
    } finally {
      // Only clear state if action failed (success case handles it above)
      if (isApproveModalOpen || isRejectModalOpen) {
        setIsApproveModalOpen(false)
        setIsRejectModalOpen(false)
      }
      if (!isDetailsModalOpen) {
        setSelectedUser(null)
      }
      setRejectionReason("")
      setCustomRejectionReason("")
    }
  }

  // Helper function to get verification badge
  const getVerificationBadge = (status: string, confidence: number) => {
    if (status === "verified" && confidence >= 85) {
      return (
        <Badge className="bg-green-100 text-green-800 hover:bg-green-100">
          <CheckCircle2 className="h-3 w-3 mr-1" />
          Verified ({confidence}%)
        </Badge>
      )
    } else if (status === "warning" || (status === "verified" && confidence < 85)) {
      return (
        <Badge variant="outline" className="border-yellow-500 text-yellow-700">
          <AlertCircle className="h-3 w-3 mr-1" />
          Needs Review ({confidence}%)
        </Badge>
      )
    } else {
      return (
        <Badge variant="destructive">
          <XCircle className="h-3 w-3 mr-1" />
          Failed ({confidence}%)
        </Badge>
      )
    }
  }

  // Filter requests based on active tab
  const filteredRequests = requests.filter((request) => {
    if (activeTab === "pending") {
      return request.status === "Pending"
    } else if (activeTab === "approved") {
      return request.status === "Approved"
    } else {
      return request.status === "Rejected"
    }
  })

  // Pagination logic
  const totalPages = Math.ceil(filteredRequests.length / pageSize)
  const paginatedRequests = filteredRequests.slice((currentPage - 1) * pageSize, (currentPage - 1) * pageSize + pageSize)

  // Reset to first page when tab or filter changes
  useEffect(() => {
    setCurrentPage(1)
  }, [activeTab, requests])

  const handlePrevious = () => setCurrentPage((prev) => (prev > 1 ? prev - 1 : prev))
  const handleNext = () => setCurrentPage((prev) => (prev < totalPages ? prev + 1 : prev))
  const handlePageSizeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setPageSize(Number(e.target.value))
    setCurrentPage(1)
  }

  const pendingCount = requests.filter((r) => r.status === "Pending").length
  const approvedCount = requests.filter((r) => r.status === "Approved").length
  const rejectedCount = requests.filter((r) => r.status === "Rejected").length

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Account Verification Requests</CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as "pending" | "approved" | "rejected")} className="w-full">
            <TabsList className="mb-6">
              <TabsTrigger value="pending">
                Pending {pendingCount > 0 && `(${pendingCount})`}
              </TabsTrigger>
              <TabsTrigger value="approved">
                Approved {approvedCount > 0 && `(${approvedCount})`}
              </TabsTrigger>
              <TabsTrigger value="rejected">
                Rejected {rejectedCount > 0 && `(${rejectedCount})`}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="pending" className="mt-0">
              {isLoading && requests.length === 0 ? (
                <div className="flex items-center justify-center py-8">
                  <p className="text-sm text-muted-foreground">Loading verification requests...</p>
                </div>
              ) : filteredRequests.length === 0 ? (
                <div className="flex items-center justify-center py-8">
                  <p className="text-sm text-muted-foreground">No pending verification requests found.</p>
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>User ID</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Registration Date</TableHead>
                        <TableHead>AI Verification</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedRequests.map((request) => (
                        <TableRow key={request.id}>
                          <TableCell className="font-medium">{request.id}</TableCell>
                          <TableCell>{request.name}</TableCell>
                          <TableCell>{request.email}</TableCell>
                          <TableCell>{request.date}</TableCell>
                          <TableCell>
                            {getVerificationBadge(request.aiVerification.status, request.aiVerification.confidence)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                request.status === "Approved"
                                  ? "default"
                                  : request.status === "Rejected"
                                    ? "destructive"
                                    : "outline"
                              }
                            >
                              {request.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button variant="ghost" size="sm" onClick={() => handleViewDetails(request)}>
                                <Eye className="h-4 w-4 mr-1" />
                                View
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {/* Pagination controls below the table */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between border-t px-4 py-3 mt-2">
                      <div className="text-sm text-muted-foreground">
                        Page {currentPage} of {totalPages} ({filteredRequests.length} total requests)
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handlePrevious}
                          disabled={currentPage === 1}
                        >
                          Previous
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleNext}
                          disabled={currentPage === totalPages}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                  {/* Page size selector below pagination */}
                  <div className="flex items-center gap-2 mt-2">
                    <span>Show</span>
                    <select value={pageSize} onChange={handlePageSizeChange} className="border rounded px-2 py-1 text-sm">
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                    </select>
                    <span>per page</span>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="approved" className="mt-0">
              {isLoading && requests.length === 0 ? (
                <div className="flex items-center justify-center py-8">
                  <p className="text-sm text-muted-foreground">Loading verification requests...</p>
                </div>
              ) : filteredRequests.length === 0 ? (
                <div className="flex items-center justify-center py-8">
                  <p className="text-sm text-muted-foreground">No approved verification requests found.</p>
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>User ID</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Registration Date</TableHead>
                        <TableHead>AI Verification</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedRequests.map((request) => (
                        <TableRow key={request.id}>
                          <TableCell className="font-medium">{request.id}</TableCell>
                          <TableCell>{request.name}</TableCell>
                          <TableCell>{request.email}</TableCell>
                          <TableCell>{request.date}</TableCell>
                          <TableCell>
                            {getVerificationBadge(request.aiVerification.status, request.aiVerification.confidence)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                request.status === "Approved"
                                  ? "default"
                                  : request.status === "Rejected"
                                    ? "destructive"
                                    : "outline"
                              }
                            >
                              {request.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button variant="ghost" size="sm" onClick={() => handleViewDetails(request)}>
                                <Eye className="h-4 w-4 mr-1" />
                                View
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {/* Pagination controls below the table */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between border-t px-4 py-3 mt-2">
                      <div className="text-sm text-muted-foreground">
                        Page {currentPage} of {totalPages} ({filteredRequests.length} total requests)
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handlePrevious}
                          disabled={currentPage === 1}
                        >
                          Previous
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleNext}
                          disabled={currentPage === totalPages}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                  {/* Page size selector below pagination */}
                  <div className="flex items-center gap-2 mt-2">
                    <span>Show</span>
                    <select value={pageSize} onChange={handlePageSizeChange} className="border rounded px-2 py-1 text-sm">
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                    </select>
                    <span>per page</span>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="rejected" className="mt-0">
              {isLoading && requests.length === 0 ? (
                <div className="flex items-center justify-center py-8">
                  <p className="text-sm text-muted-foreground">Loading verification requests...</p>
                </div>
              ) : filteredRequests.length === 0 ? (
                <div className="flex items-center justify-center py-8">
                  <p className="text-sm text-muted-foreground">No rejected verification requests found.</p>
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>User ID</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Registration Date</TableHead>
                        <TableHead>AI Verification</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedRequests.map((request) => (
                        <TableRow key={request.id}>
                          <TableCell className="font-medium">{request.id}</TableCell>
                          <TableCell>{request.name}</TableCell>
                          <TableCell>{request.email}</TableCell>
                          <TableCell>{request.date}</TableCell>
                          <TableCell>
                            {getVerificationBadge(request.aiVerification.status, request.aiVerification.confidence)}
                          </TableCell>
                          <TableCell>
                            <Badge variant="destructive">
                              {request.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button variant="ghost" size="sm" onClick={() => handleViewDetails(request)}>
                                <Eye className="h-4 w-4 mr-1" />
                                View
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {/* Pagination controls below the table */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between border-t px-4 py-3 mt-2">
                      <div className="text-sm text-muted-foreground">
                        Page {currentPage} of {totalPages} ({filteredRequests.length} total requests)
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handlePrevious}
                          disabled={currentPage === 1}
                        >
                          Previous
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleNext}
                          disabled={currentPage === totalPages}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                  {/* Page size selector below pagination */}
                  <div className="flex items-center gap-2 mt-2">
                    <span>Show</span>
                    <select value={pageSize} onChange={handlePageSizeChange} className="border rounded px-2 py-1 text-sm">
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                    </select>
                    <span>per page</span>
                  </div>
                </>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* Added detailed view modal with ID image and AI verification */}
      <Dialog open={isDetailsModalOpen} onOpenChange={setIsDetailsModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Verification Details - {selectedUser?.id}</DialogTitle>
            <DialogDescription>Review uploaded ID and AI verification results</DialogDescription>
          </DialogHeader>

          {selectedUser && (
            <div className="space-y-6">
              {/* User Information */}
              <div>
                <h3 className="font-semibold mb-3">User Information</h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-muted-foreground">Full Name</p>
                    <p className="font-medium">{selectedUser.name}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Email</p>
                    <p className="font-medium">{selectedUser.email}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Registration Date</p>
                    <p className="font-medium">{selectedUser.date}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">ID Type</p>
                    <p className="font-medium">{selectedUser.idType}</p>
                  </div>
                </div>
              </div>

              <Separator />

              {/* ID Image Preview */}
              <div>
                <h3 className="font-semibold mb-3">Uploaded ID Document</h3>
                <div className="border rounded-lg overflow-hidden bg-muted/30">
                  <img
                    src={selectedUser.idImage || "/placeholder.svg"}
                    alt="User ID Document"
                    className="w-full h-auto"
                  />
                </div>
              </div>

              <Separator />

              {/* AI Verification Results */}
              <div>
                <h3 className="font-semibold mb-3">AI Verification Results</h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                    <span className="font-medium">Overall Confidence</span>
                    {getVerificationBadge(
                      selectedUser.aiVerification.status,
                      realTimeConfidence !== null ? realTimeConfidence : selectedUser.aiVerification.confidence
                    )}
                  </div>

                  <div className="grid gap-2">
                    <div className="flex items-center justify-between p-2 border rounded">
                      <span className="text-sm">Student ID Detected</span>
                      {selectedUser.aiVerification.checks.studentIdFound ? (
                        <CheckCircle2 className="h-4 w-4 text-green-600" />
                      ) : (
                        <XCircle className="h-4 w-4 text-destructive" />
                      )}
                    </div>
                    <div className="flex items-center justify-between p-2 border rounded">
                      <span className="text-sm">Image Clarity (Not Blurry)</span>
                      {selectedUser.aiVerification.checks.imageClarity ? (
                        <CheckCircle2 className="h-4 w-4 text-green-600" />
                      ) : (
                        <XCircle className="h-4 w-4 text-destructive" />
                      )}
                    </div>
                    <div className="flex items-center justify-between p-2 border rounded">
                      <span className="text-sm">School Information Visible</span>
                      {selectedUser.aiVerification.checks.schoolVisible ? (
                        <CheckCircle2 className="h-4 w-4 text-green-600" />
                      ) : (
                        <XCircle className="h-4 w-4 text-destructive" />
                      )}
                    </div>
                    <div className="flex items-center justify-between p-2 border rounded">
                      <span className="text-sm">Readable ID Content</span>
                      {selectedUser.aiVerification.checks.contentReadable ? (
                        <CheckCircle2 className="h-4 w-4 text-green-600" />
                      ) : (
                        <XCircle className="h-4 w-4 text-destructive" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setIsDetailsModalOpen(false)}>
              Close
            </Button>
            {selectedUser?.status === "Pending" && (
              <>
                <Button
                  variant="outline"
                  className="text-destructive hover:bg-destructive/10 bg-transparent"
                  onClick={() => {
                    setIsDetailsModalOpen(false)
                    handleAction(selectedUser, "reject")
                  }}
                >
                  Reject
                </Button>
                <Button
                  onClick={() => {
                    setIsDetailsModalOpen(false)
                    handleAction(selectedUser, "approve")
                  }}
                >
                  Approve
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Approve Modal */}
      <Dialog open={isApproveModalOpen} onOpenChange={setIsApproveModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Approval</DialogTitle>
            <DialogDescription>
              Are you sure you want to approve the account for{" "}
              <span className="font-semibold">{selectedUser?.email}</span>? This will grant them full access to the
              platform.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsApproveModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => confirmAction("approved")}>Confirm Approve</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Modal */}
      <Dialog 
        open={isRejectModalOpen} 
        onOpenChange={(open) => {
          setIsRejectModalOpen(open)
          if (!open) {
            setRejectionReason("")
            setCustomRejectionReason("")
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Confirm Rejection</DialogTitle>
            <DialogDescription>
              Are you sure you want to reject the account verification for{" "}
              <span className="font-semibold">{selectedUser?.email}</span>? This user will be notified of the decision and reason via email.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rejection-reason">Reason for Rejection *</Label>
              <Select value={rejectionReason} onValueChange={setRejectionReason}>
                <SelectTrigger id="rejection-reason">
                  <SelectValue placeholder="Select a reason" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="image_not_readable">ID Image Not Readable</SelectItem>
                  <SelectItem value="invalid_id_type">Invalid ID Type</SelectItem>
                  <SelectItem value="id_information_not_visible">ID Information Not Visible</SelectItem>
                  <SelectItem value="image_quality_issues">Image Quality Issues</SelectItem>
                  <SelectItem value="other">Other (Please specify)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            {rejectionReason && rejectionReason !== "other" && (
              <div className="space-y-2">
                <Label>Details</Label>
                <div className="bg-muted/50 border rounded-lg p-4">
                  <p className="text-sm text-muted-foreground">
                    {rejectionReason === "image_not_readable" && "The uploaded ID image is blurry, unclear, or cannot be read properly."}
                    {rejectionReason === "invalid_id_type" && "The uploaded document is not a valid student ID or acceptable identification document."}
                    {rejectionReason === "id_information_not_visible" && "Required information such as name, photo, or student ID number is not clearly visible."}
                    {rejectionReason === "image_quality_issues" && "The image quality is too poor, too dark, or has other technical issues that prevent verification."}
                  </p>
                </div>
              </div>
            )}
            
            {rejectionReason === "other" && (
              <div className="space-y-2">
                <Label htmlFor="custom-rejection-reason">Custom Reason *</Label>
                <Textarea
                  id="custom-rejection-reason"
                  placeholder="Please provide the reason for rejecting the verification..."
                  value={customRejectionReason}
                  onChange={(e) => setCustomRejectionReason(sanitizeUserText(e.target.value))}
                  rows={4}
                  className="resize-none"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => {
                setIsRejectModalOpen(false)
                setRejectionReason("")
                setCustomRejectionReason("")
              }}
            >
              Cancel
            </Button>
            <Button 
              variant="destructive" 
              onClick={() => confirmAction("rejected")}
              disabled={!rejectionReason || (rejectionReason === "other" && !customRejectionReason.trim())}
            >
              Confirm Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

