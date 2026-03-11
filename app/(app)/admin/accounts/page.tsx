"use client"

import type React from "react"

import { useState, useEffect, useCallback } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Shield, Plus, Trash2, Mail, Loader2, CheckSquare, Square, Search, Eye, UserMinus, UserCheck, UserPlus, Users, CheckCircle2, XCircle, Clock, Download, ChevronLeft, ChevronRight, Filter } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { useSession } from "next-auth/react"
import { exportUsers, exportAdmins } from "@/lib/export-utils"
import { sanitizeEmail } from "@/lib/email-security"
import { sanitizeSearchQuery, sanitizeUserText } from "@/lib/text-security"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"

interface AdminUser {
  id: string
  email: string
  name?: string | null
  emailVerified: boolean
  createdAt: string | null
  updatedAt: string | null
}

interface UserRow {
  id: string
  email: string
  role: string
  status: "Verified" | "Unverified"
  created: string
}

interface AdminInvitation {
  id: string
  email: string
  status: "pending" | "accepted" | "declined" | "approved" | "rejected"
  invitedBy: string
  invitedByName?: string | null
  expiresAt: string
  respondedAt?: string | null
  approvedAt?: string | null
  approvedBy?: string | null
  approvedByName?: string | null
  createdAt: string
  updatedAt: string
}

export default function AccountManagementPage() {
  const { toast } = useToast()
  const { data: session } = useSession()
  const searchParams = useSearchParams()
  const router = useRouter()
  
  // Get initial tab from query params, default to "users"
  const tabParam = searchParams.get("tab")
  const initialTab = (tabParam === "admins" || tabParam === "users") ? tabParam : "users"
  const [activeTab, setActiveTab] = useState<"users" | "admins">(initialTab)
  
  // Get search query from params
  const searchParam = searchParams.get("search") || ""
  
  // Admin management state
  const [newAdminEmail, setNewAdminEmail] = useState("")
  const [admins, setAdmins] = useState<AdminUser[]>([])
  const [adminsLoading, setAdminsLoading] = useState(true)
  const [adminsError, setAdminsError] = useState<string | null>(null)
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false)
  const [adminToRemove, setAdminToRemove] = useState<{ id: string; email: string } | null>(null)
  const [confirmText, setConfirmText] = useState("")
  const [removalReason, setRemovalReason] = useState("")
  const [customReason, setCustomReason] = useState("")
  const [isAddingAdmin, setIsAddingAdmin] = useState(false)
  const [confirmAddOpen, setConfirmAddOpen] = useState(false)
  const [emailToConfirm, setEmailToConfirm] = useState("")
  const [selectedAdmins, setSelectedAdmins] = useState<Set<string>>(new Set())
  const [confirmBulkRemoveOpen, setConfirmBulkRemoveOpen] = useState(false)
  
  // Invitation management state
  const [invitations, setInvitations] = useState<AdminInvitation[]>([])
  const [invitationsLoading, setInvitationsLoading] = useState(true)
  const [invitationsError, setInvitationsError] = useState<string | null>(null)
  const [approvingInvitation, setApprovingInvitation] = useState<string | null>(null)
  const [rejectingInvitation, setRejectingInvitation] = useState<string | null>(null)
  
  // User management state
  const [users, setUsers] = useState<UserRow[]>([])
  const [searchTerm, setSearchTerm] = useState(searchParam)
  const [filterTab, setFilterTab] = useState("all")
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null)
  const [isDetailsOpen, setIsDetailsOpen] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [userConfirmText, setUserConfirmText] = useState("")
  const [pendingAction, setPendingAction] = useState<"enable" | "disable" | "delete" | null>(null)
  const [usersLoading, setUsersLoading] = useState(true)
  const [usersError, setUsersError] = useState<string | null>(null)
  
  // Get current user's email
  const currentUserEmail = session?.user?.email?.toLowerCase() || null

  // Sort admins to show current user first
  const sortAdminsForDisplay = (list: AdminUser[], current: string | null) => {
    if (!current) return list
    const currentLower = current
    return [...list].sort((a, b) => {
      const aIsCurrent = a.email?.toLowerCase() === currentLower
      const bIsCurrent = b.email?.toLowerCase() === currentLower
      if (aIsCurrent && !bIsCurrent) return -1
      if (!aIsCurrent && bIsCurrent) return 1
      return 0
    })
  }

  // Fetch admin users
  const fetchAdmins = useCallback(async (showLoading = false) => {
    try {
      if (showLoading) {
        setAdminsLoading(true)
      }
      setAdminsError(null)
      const response = await fetch("/api/admin/admins")
      
      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("Not authenticated")
        } else if (response.status === 403) {
          throw new Error("Unauthorized. Admin access required.")
        } else {
          throw new Error("Failed to fetch admin users")
        }
      }

      const data = await response.json()
      const adminsFromApi: AdminUser[] = data.admins || []
      setAdmins(sortAdminsForDisplay(adminsFromApi, currentUserEmail))
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      setAdminsError(errorMessage)
      if (showLoading) {
        toast({
          title: "Error",
          description: `Failed to load admin users: ${errorMessage}`,
          variant: "destructive",
        })
      }
    } finally {
      if (showLoading) {
        setAdminsLoading(false)
      }
    }
  }, [toast, currentUserEmail])

  // Fetch admin invitations
  const fetchInvitations = useCallback(async (showLoading = false) => {
    try {
      if (showLoading) {
        setInvitationsLoading(true)
      }
      setInvitationsError(null)
      const response = await fetch("/api/admin/invitations")
      
      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("Not authenticated")
        } else if (response.status === 403) {
          throw new Error("Unauthorized. Admin access required.")
        } else {
          throw new Error("Failed to fetch admin invitations")
        }
      }

      const data = await response.json()
      const invitationsFromApi: AdminInvitation[] = (data.invitations || []).map((inv: any) => ({
        id: inv.id,
        email: inv.email,
        status: inv.status,
        invitedBy: inv.invitedBy,
        invitedByName: inv.invitedByName || null,
        expiresAt: inv.expiresAt,
        respondedAt: inv.respondedAt || null,
        approvedAt: inv.approvedAt || null,
        approvedBy: inv.approvedBy || null,
        approvedByName: inv.approvedByName || null,
        createdAt: inv.createdAt,
        updatedAt: inv.updatedAt,
      }))
      setInvitations(invitationsFromApi)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      setInvitationsError(errorMessage)
      if (showLoading) {
        toast({
          title: "Error",
          description: `Failed to load invitations: ${errorMessage}`,
          variant: "destructive",
        })
      }
    } finally {
      if (showLoading) {
        setInvitationsLoading(false)
      }
    }
  }, [toast])

  // Fetch users
  const fetchUsers = useCallback(async (showLoading = false) => {
    try {
      if (showLoading) {
        setUsersLoading(true)
      }
      setUsersError(null)

      const response = await fetch(`/api/admin/users?t=${Date.now()}`, {
        cache: "no-store",
      })
      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("Not authenticated")
        } else if (response.status === 403) {
          throw new Error("Unauthorized. Admin access required.")
        } else {
          throw new Error("Failed to fetch users")
        }
      }

      const data = await response.json()
      const usersFromApi = (data.users || []) as {
        id: string
        email: string
        name?: string | null
        role: string
        emailVerified: boolean
        verificationRejected?: boolean
        createdAt: string | null
        updatedAt?: string | null
      }[]

      const mapped: UserRow[] = usersFromApi.map((u) => ({
        id: u.id,
        email: u.email,
        role: u.role || "user",
        status: u.emailVerified ? "Verified" : "Unverified",
        created: u.createdAt
          ? new Date(u.createdAt).toLocaleDateString("en-US", {
              year: "numeric",
              month: "short",
              day: "numeric",
            })
          : "N/A",
      }))

      setUsers(mapped)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      setUsersError(errorMessage)
      if (showLoading) {
        toast({
          title: "Error",
          description: `Failed to load users: ${errorMessage}`,
          variant: "destructive",
        })
      }
    } finally {
      if (showLoading) {
        setUsersLoading(false)
      }
    }
  }, [toast])

  // Initial fetch on mount
  useEffect(() => {
    if (activeTab === "admins") {
      fetchAdmins(true)
      fetchInvitations(true)
    } else {
      fetchUsers(true)
    }
  }, [activeTab, fetchAdmins, fetchUsers, fetchInvitations])

  // Real-time polling
  useEffect(() => {
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        if (activeTab === "admins") {
          fetchAdmins(false)
          fetchInvitations(false)
        } else {
          fetchUsers(false)
        }
      }
    }, 5000)

    return () => clearInterval(intervalId)
  }, [activeTab, fetchAdmins, fetchUsers, fetchInvitations])

  // Handle tab change
  const handleTabChange = (value: string) => {
    const newTab = value as "users" | "admins"
    setActiveTab(newTab)
    
    // Update URL without triggering a reload
    const params = new URLSearchParams(searchParams.toString())
    params.set("tab", newTab)
    router.push(`/admin/accounts?${params.toString()}`, { scroll: false })
    
    if (newTab === "admins") {
      if (admins.length === 0) {
        fetchAdmins(true)
      }
      if (invitations.length === 0) {
        fetchInvitations(true)
      }
    } else if (newTab === "users" && users.length === 0) {
      fetchUsers(true)
    }
  }
  
  // Initialize search term from query params on mount
  useEffect(() => {
    if (searchParam && initialTab === "users") {
      setSearchTerm(sanitizeSearchQuery(searchParam))
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Admin management handlers
  const handleAddAdminClick = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newAdminEmail) return
    setEmailToConfirm(newAdminEmail.trim().toLowerCase())
    setConfirmAddOpen(true)
  }

  const handleConfirmAddAdmin = async () => {
    if (!emailToConfirm) return

    try {
      setIsAddingAdmin(true)
      setConfirmAddOpen(false)
      
      const response = await fetch("/api/admin/admins", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: emailToConfirm }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || "Failed to add admin")
      }

      const data = await response.json()

      toast({
        title: "Admin Added",
        description: data.message || `Admin privileges granted to ${emailToConfirm}.`,
      })

      await fetchAdmins(false)
      await fetchInvitations(false)
      setNewAdminEmail("")
      setEmailToConfirm("")
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      toast({
        title: "Error",
        description: `Failed to add admin: ${errorMessage}`,
        variant: "destructive",
      })
    } finally {
      setIsAddingAdmin(false)
    }
  }

  const handleRemoveAdminClick = (id: string, email: string) => {
    if (currentUserEmail && email.toLowerCase() === currentUserEmail) {
      toast({
        title: "Cannot Remove Yourself",
        description: "You cannot remove your own admin role.",
        variant: "destructive",
      })
      return
    }

    setAdminToRemove({ id, email })
    setConfirmText("")
    setConfirmRemoveOpen(true)
  }

  const handleConfirmRemove = async () => {
    if (!adminToRemove) return

    if (confirmText !== "CONFIRM") {
      toast({
        title: "Invalid confirmation",
        description: 'Please type "CONFIRM" (uppercase) to proceed.',
        variant: "destructive",
      })
      return
    }

    // Validate reason
    const finalReason = removalReason === "other" ? customReason.trim() : removalReason
    if (!finalReason) {
      toast({
        title: "Reason Required",
        description: "Please select or provide a reason for removing admin access.",
        variant: "destructive",
      })
      return
    }

    const { id, email } = adminToRemove

    try {
      setAdminsLoading(true)
      setConfirmRemoveOpen(false)
      setConfirmText("")

      const response = await fetch(`/api/admin/admins/${id}`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ reason: finalReason }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || "Failed to remove admin role")
      }

      const data = await response.json()
      
      toast({
        title: "Admin Role Removed",
        description: data.message || `Admin access removed from ${email}. Account remains active.`,
      })

      await fetchAdmins(false)
      await fetchInvitations(false)
      
      // Reset form
      setRemovalReason("")
      setCustomReason("")
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      toast({
        title: "Error",
        description: `Failed to remove admin role: ${errorMessage}`,
        variant: "destructive",
      })
    } finally {
      setAdminsLoading(false)
      setAdminToRemove(null)
    }
  }

  // Handle approve invitation
  const handleApproveInvitation = async (invitationId: string, email: string) => {
    try {
      setApprovingInvitation(invitationId)
      const response = await fetch(`/api/admin/invitations/${invitationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "approve" }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || "Failed to approve invitation")
      }

      toast({
        title: "Invitation Approved",
        description: `Admin access granted to ${email}.`,
      })

      await fetchInvitations(false)
      await fetchAdmins(false)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      toast({
        title: "Error",
        description: `Failed to approve invitation: ${errorMessage}`,
        variant: "destructive",
      })
    } finally {
      setApprovingInvitation(null)
    }
  }

  // Handle reject invitation
  const handleRejectInvitation = async (invitationId: string, email: string) => {
    try {
      setRejectingInvitation(invitationId)
      const response = await fetch(`/api/admin/invitations/${invitationId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "reject" }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || "Failed to reject invitation")
      }

      toast({
        title: "Invitation Rejected",
        description: `Admin invitation for ${email} has been rejected.`,
      })

      await fetchInvitations(false)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      toast({
        title: "Error",
        description: `Failed to reject invitation: ${errorMessage}`,
        variant: "destructive",
      })
    } finally {
      setRejectingInvitation(null)
    }
  }

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "N/A"
    try {
      const date = new Date(dateString)
      return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    } catch {
      return "N/A"
    }
  }

  const handleSelectAdmin = (adminId: string) => {
    const admin = admins.find((a) => a.id === adminId)
    if (!admin) return
    
    if (currentUserEmail && admin.email.toLowerCase() === currentUserEmail) {
      toast({
        title: "Cannot Select Yourself",
        description: "You cannot select your own admin role for deletion.",
        variant: "destructive",
      })
      return
    }

    setSelectedAdmins((prev) => {
      const newSet = new Set(prev)
      if (newSet.has(adminId)) {
        newSet.delete(adminId)
      } else {
        newSet.add(adminId)
      }
      return newSet
    })
  }

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const selectableAdmins = admins.filter(
        (admin) => !currentUserEmail || admin.email.toLowerCase() !== currentUserEmail
      )
      setSelectedAdmins(new Set(selectableAdmins.map((admin) => admin.id)))
    } else {
      setSelectedAdmins(new Set())
    }
  }

  const handleBulkRemoveClick = () => {
    if (selectedAdmins.size === 0) return
    
    const remainingCount = admins.length - selectedAdmins.size
    if (remainingCount === 0) {
      toast({
        title: "Cannot Remove All Admins",
        description: "At least one administrator must remain.",
        variant: "destructive",
      })
      setSelectedAdmins(new Set())
      return
    }

    setConfirmBulkRemoveOpen(true)
  }

  const handleConfirmBulkRemove = async () => {
    if (selectedAdmins.size === 0) return

    const adminIds = Array.from(selectedAdmins)

    try {
      setAdminsLoading(true)
      setConfirmBulkRemoveOpen(false)

      const removePromises = adminIds.map((id) =>
        fetch(`/api/admin/admins/${id}`, {
          method: "DELETE",
        })
      )

      const results = await Promise.allSettled(removePromises)
      const failures = results.filter((result) => result.status === "rejected")

      if (failures.length > 0) {
        throw new Error(`Failed to remove ${failures.length} admin(s)`)
      }

      const successCount = adminIds.length
      toast({
        title: "Admins Removed",
        description: `Successfully removed admin access from ${successCount} account(s).`,
      })

      setSelectedAdmins(new Set())
      await fetchAdmins(false)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      toast({
        title: "Error",
        description: `Failed to remove admins: ${errorMessage}`,
        variant: "destructive",
      })
    } finally {
      setAdminsLoading(false)
    }
  }

  // User management handlers
  const filteredUsers = users.filter((user) => {
    const matchesSearch = user.email.toLowerCase().includes(searchTerm.toLowerCase())
    return matchesSearch
  })

  const handleDeleteUser = (user: UserRow) => {
    setSelectedUser(user)
    setPendingAction("delete")
    setUserConfirmText("")
    setIsConfirmOpen(true)
  }

  const confirmDeleteUser = async () => {
    if (userConfirmText !== "DELETE") {
      toast({
        title: "Invalid confirmation",
        description: "Please type 'DELETE' (uppercase) to proceed.",
        variant: "destructive",
      })
      return
    }

    if (!selectedUser) return

    try {
      const response = await fetch(`/api/admin/users/${selectedUser.id}`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || "Failed to delete user")
      }

      setUsers((prevUsers) =>
        prevUsers.filter((user) => user.id !== selectedUser.id)
      )

      toast({
        title: "User Deleted",
        description: `Account ${selectedUser.email} has been permanently deleted. A notification email has been sent to the user.`,
      })

      await fetchUsers(false)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      toast({
        title: "Error",
        description: `Failed to delete user: ${errorMessage}`,
        variant: "destructive",
      })
    } finally {
      setIsConfirmOpen(false)
      setUserConfirmText("")
      setPendingAction(null)
      setSelectedUser(null)
    }
  }

  const confirmToggleStatus = async () => {
    if (userConfirmText !== "CONFIRM") {
      toast({
        title: "Invalid confirmation",
        description: "Please type 'CONFIRM' (uppercase) to proceed.",
        variant: "destructive",
      })
      return
    }

    if (!selectedUser) return

    const newStatus: "Verified" | "Unverified" = selectedUser.status === "Verified" ? "Unverified" : "Verified"
    const isActive = newStatus === "Verified"

    try {
      const response = await fetch(`/api/admin/users/${selectedUser.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          active: isActive,
        }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || "Failed to update user status")
      }

      setUsers((prevUsers) =>
        prevUsers.map((user) =>
          user.id === selectedUser.id ? { ...user, status: newStatus } : user
        )
      )

      const updatedUser: UserRow = { ...selectedUser, status: newStatus }
      setSelectedUser(updatedUser)

      toast({
        title: `User ${newStatus === "Verified" ? "Verified" : "Unverified"}`,
        description: `Account for ${selectedUser.email} has been ${newStatus === "Verified" ? "verified" : "unverified"}.`,
      })

      await fetchUsers(false)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An error occurred"
      toast({
        title: "Error",
        description: `Failed to update user status: ${errorMessage}`,
        variant: "destructive",
      })
    } finally {
      setIsConfirmOpen(false)
      setUserConfirmText("")
      setPendingAction(null)
    }
  }

  const handleViewDetails = (user: UserRow) => {
    setSelectedUser(user)
    setIsDetailsOpen(true)
  }

  const selectableAdmins = admins.filter(
    (admin) => !currentUserEmail || admin.email.toLowerCase() !== currentUserEmail
  )
  const allSelected = selectableAdmins.length > 0 && selectedAdmins.size === selectableAdmins.length


  // Pagination state for users table
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [userStatusFilter, setUserStatusFilter] = useState("all") // all, verified, unverified

  // Filter users by status
  const statusFilteredUsers = userStatusFilter === "all"
    ? filteredUsers
    : filteredUsers.filter(u => userStatusFilter === "verified" ? u.status === "Verified" : u.status === "Unverified")

  // Calculate total pages for filtered users
  const totalPages = Math.ceil(statusFilteredUsers.length / pageSize)
  const paginatedUsers = statusFilteredUsers.slice((currentPage - 1) * pageSize, (currentPage - 1) * pageSize + pageSize)

  // Reset to first page when filter/search changes
  useEffect(() => {
    setCurrentPage(1)
  }, [filterTab, searchTerm, userStatusFilter])

  const handlePrevious = () => setCurrentPage((prev) => (prev > 1 ? prev - 1 : prev))
  const handleNext = () => setCurrentPage((prev) => (prev < totalPages ? prev + 1 : prev))
  const handlePageSizeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setPageSize(Number(e.target.value))
    setCurrentPage(1)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl font-bold tracking-tight">Account Management</h2>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="users">
            <Users className="h-4 w-4 mr-2" />
            Users
          </TabsTrigger>
          <TabsTrigger value="admins">
            <Shield className="h-4 w-4 mr-2" />
            Admins
          </TabsTrigger>
        </TabsList>

        <TabsContent value="users" className="space-y-6 mt-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle>User Management</CardTitle>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      // Fetch all users for export (to get latest data)
                      const response = await fetch(`/api/admin/users?t=${Date.now()}`, {
                        cache: "no-store",
                      })
                      if (!response.ok) throw new Error("Failed to fetch users")
                      const data = await response.json()
                      const usersForExport = data.users || []
                      await exportUsers(usersForExport)
                      toast({
                        title: "Export Successful",
                        description: "User accounts have been exported to Excel.",
                      })
                    } catch (error) {
                      console.error("Export error:", error)
                      toast({
                        title: "Export Failed",
                        description: "Failed to export user accounts. Please try again.",
                        variant: "destructive",
                      })
                    }
                  }}
                  disabled={usersLoading}
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export All
                </Button>
                <div className="relative w-64">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by email..."
                    className="pl-8"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(sanitizeSearchQuery(e.target.value))}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent>

              {usersLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  <span className="ml-2 text-sm text-muted-foreground">Loading users...</span>
                </div>
              ) : usersError ? (
                <div className="py-8 text-center">
                  <p className="text-sm text-destructive">{usersError}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => window.location.reload()}
                  >
                    Retry
                  </Button>
                </div>
              ) : (
                <>
                  {/* Improved filter UI beside All Users tab */}
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-2 bg-muted rounded-lg px-2 py-1">
                        <Filter className="h-4 w-4 text-muted-foreground" />
                        <span className="font-medium text-sm">Status:</span>
                        <button
                          type="button"
                          className={`px-3 py-1 rounded-lg text-sm font-medium transition-all flex items-center gap-1 ${userStatusFilter === "all" ? "bg-primary text-primary-foreground shadow-sm" : "bg-transparent text-muted-foreground hover:bg-muted/50"}`}
                          onClick={() => setUserStatusFilter("all")}
                        >
                          All
                          <span className={`ml-1 px-1.5 py-0.5 text-xs rounded-full font-semibold min-w-[1.5rem] text-center ${userStatusFilter === "all" ? "bg-white text-primary border border-primary" : "bg-muted-foreground/10 text-muted-foreground"}`}>{filteredUsers.length}</span>
                        </button>
                        <button
                          type="button"
                          className={`px-3 py-1 rounded-lg text-sm font-medium transition-all flex items-center gap-1 ${userStatusFilter === "verified" ? "bg-primary text-primary-foreground shadow-sm" : "bg-transparent text-muted-foreground hover:bg-muted/50"}`}
                          onClick={() => setUserStatusFilter("verified")}
                        >
                          Verified
                          <span className={`ml-1 px-1.5 py-0.5 text-xs rounded-full font-semibold min-w-[1.5rem] text-center ${userStatusFilter === "verified" ? "bg-white text-primary border border-primary" : "bg-muted-foreground/10 text-muted-foreground"}`}>{filteredUsers.filter(u => u.status === "Verified").length}</span>
                        </button>
                        <button
                          type="button"
                          className={`px-3 py-1 rounded-lg text-sm font-medium transition-all flex items-center gap-1 ${userStatusFilter === "unverified" ? "bg-primary text-primary-foreground shadow-sm" : "bg-transparent text-muted-foreground hover:bg-muted/50"}`}
                          onClick={() => setUserStatusFilter("unverified")}
                        >
                          Unverified
                          <span className={`ml-1 px-1.5 py-0.5 text-xs rounded-full font-semibold min-w-[1.5rem] text-center ${userStatusFilter === "unverified" ? "bg-white text-primary border border-primary" : "bg-muted-foreground/10 text-muted-foreground"}`}>{filteredUsers.filter(u => u.status === "Unverified").length}</span>
                        </button>
                      </div>
                    </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>User ID</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedUsers.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                            No users found
                          </TableCell>
                        </TableRow>
                      ) : (
                        paginatedUsers.map((user) => {
                          const isCurrentUser = currentUserEmail && user.email.toLowerCase() === currentUserEmail
                          return (
                            <TableRow 
                              key={user.id}
                              className={isCurrentUser ? "bg-blue-50 hover:bg-blue-100" : ""}
                            >
                              <TableCell className="font-medium">{user.id}</TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  {user.email}
                                  {isCurrentUser && (
                                    <Badge variant="outline" className="text-xs">You</Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                <Badge variant={user.status === "Verified" ? "default" : "secondary"}>
                                  {user.status}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-2">
                                  <Button variant="ghost" size="icon" onClick={() => handleViewDetails(user)}>
                                    <Eye className="h-4 w-4" />
                                    <span className="sr-only">View Details</span>
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="text-destructive hover:text-destructive hover:bg-destructive/5"
                                    onClick={() => handleDeleteUser(user)}
                                    disabled={isCurrentUser}
                                    title={isCurrentUser ? "Cannot delete your own account" : "Delete User"}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                    <span className="sr-only">Delete User</span>
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          )
                        })
                      )}
                    </TableBody>
                  </Table>
                  {/* Activity Logs style pagination controls below the table */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between border-t px-4 py-3 mt-2">
                      <div className="text-sm text-muted-foreground">
                        Page {currentPage} of {totalPages} ({statusFilteredUsers.length} total users)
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
        </TabsContent>

        <TabsContent value="admins" className="space-y-6 mt-6">
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Add New Admin</CardTitle>
                <CardDescription>Enter an email address to grant administrator privileges.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAddAdminClick} className="space-y-4">
                  <div className="space-y-2">
                    <label htmlFor="email" className="text-sm font-medium">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="email"
                        type="email"
                        placeholder="user@example.com"
                        className="pl-8"
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(sanitizeEmail(e.target.value))}
                        required
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button 
                      type="submit" 
                      size="sm"
                      className="text-sm font-medium" 
                      disabled={isAddingAdmin}
                    >
                      {isAddingAdmin ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          Adding...
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5 mr-1.5" />
                          Add Admin
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card className="md:col-span-1">
              <CardHeader>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <Shield className="h-5 w-5 text-primary" />
                    Active Administrators
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          // Fetch all admins for export
                          const response = await fetch("/api/admin/admins")
                          if (!response.ok) throw new Error("Failed to fetch admins")
                          const data = await response.json()
                          const adminsForExport = (data.admins || []).map((a: any) => ({
                            id: a.id,
                            email: a.email,
                            name: a.name,
                            role: "admin",
                            emailVerified: a.emailVerified || false,
                            verificationRejected: false,
                            createdAt: a.createdAt,
                            updatedAt: a.updatedAt,
                          }))
                          await exportAdmins(adminsForExport)
                          toast({
                            title: "Export Successful",
                            description: "Admin accounts have been exported to Excel.",
                          })
                        } catch (error) {
                          console.error("Export error:", error)
                          toast({
                            title: "Export Failed",
                            description: "Failed to export admin accounts. Please try again.",
                            variant: "destructive",
                          })
                        }
                      }}
                      disabled={adminsLoading || admins.length === 0}
                    >
                      <Download className="h-4 w-4 mr-2" />
                      Export All
                    </Button>
                    {selectedAdmins.size > 0 && (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={handleBulkRemoveClick}
                        className="text-sm font-medium"
                      >
                        <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                        Remove Selected ({selectedAdmins.size})
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {adminsLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    <span className="ml-2 text-sm text-muted-foreground">Loading admin users...</span>
                  </div>
                ) : adminsError ? (
                  <div className="py-8 text-center">
                    <p className="text-sm text-destructive">{adminsError}</p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={() => window.location.reload()}
                    >
                      Retry
                    </Button>
                  </div>
                ) : admins.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="text-sm text-muted-foreground">No admin users found in the database.</p>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">
                          <Checkbox
                            checked={allSelected}
                            onCheckedChange={handleSelectAll}
                            className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                            disabled={selectableAdmins.length === 0 || adminsLoading}
                          />
                        </TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Date Added</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {admins.map((admin) => {
                        const isCurrentUser = currentUserEmail !== null && admin.email.toLowerCase() === currentUserEmail
                        const isSelected = selectedAdmins.has(admin.id)
                        const canSelect = !isCurrentUser && admins.length > 1

                        return (
                          <TableRow 
                            key={admin.id}
                            className={isSelected ? "bg-muted/50" : ""}
                          >
                            <TableCell>
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={() => handleSelectAdmin(admin.id)}
                                disabled={!canSelect || adminsLoading}
                                className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                              />
                            </TableCell>
                            <TableCell className="font-medium">{admin.email}</TableCell>
                            <TableCell>{admin.name || "—"}</TableCell>
                            <TableCell>{formatDate(admin.createdAt)}</TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                                onClick={() => handleRemoveAdminClick(admin.id, admin.email)}
                                disabled={
                                  adminsLoading || 
                                  admins.length === 1 || 
                                  isCurrentUser
                                }
                                title={
                                  adminsLoading
                                    ? "Processing..."
                                    : admins.length === 1
                                    ? "Cannot remove the last admin"
                                    : isCurrentUser
                                    ? "You cannot remove your own admin role"
                                    : "Remove Admin Role"
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span className="sr-only">Remove Admin</span>
                              </Button>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Admin Invitations Table */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5 text-primary" />
                Admin Invitations
              </CardTitle>
              <CardDescription>
                Track admin invitations and approve or reject accepted requests.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {invitationsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  <span className="ml-2 text-sm text-muted-foreground">Loading invitations...</span>
                </div>
              ) : invitationsError ? (
                <div className="py-8 text-center">
                  <p className="text-sm text-destructive">{invitationsError}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => fetchInvitations(true)}
                  >
                    Retry
                  </Button>
                </div>
              ) : invitations.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm text-muted-foreground">No admin invitations found.</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Email</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Invited By</TableHead>
                      <TableHead>Date Sent</TableHead>
                      <TableHead>Responded</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invitations.map((invitation) => {
                      const isExpired = new Date(invitation.expiresAt) < new Date()
                      const statusConfig = {
                        pending: { label: "Pending", variant: "secondary" as const, icon: Clock },
                        accepted: { label: "Accepted", variant: "default" as const, icon: CheckCircle2 },
                        declined: { label: "Declined", variant: "secondary" as const, icon: XCircle },
                        approved: { label: "Approved", variant: "default" as const, icon: CheckCircle2 },
                        rejected: { label: "Rejected", variant: "destructive" as const, icon: XCircle },
                      }
                      const statusInfo = statusConfig[invitation.status]
                      const StatusIcon = statusInfo.icon

                      return (
                        <TableRow key={invitation.id}>
                          <TableCell className="font-medium">{invitation.email}</TableCell>
                          <TableCell>
                            <Badge variant={statusInfo.variant} className="flex items-center gap-1 w-fit">
                              <StatusIcon className="h-3 w-3" />
                              {statusInfo.label}
                              {isExpired && invitation.status === "pending" && (
                                <span className="ml-1 text-xs">(Expired)</span>
                              )}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm">
                              <div>{invitation.invitedByName || invitation.invitedBy}</div>
                              <div className="text-xs text-muted-foreground">{invitation.invitedBy}</div>
                            </div>
                          </TableCell>
                          <TableCell>
                            {formatDate(invitation.createdAt)}
                          </TableCell>
                          <TableCell>
                            {invitation.respondedAt ? formatDate(invitation.respondedAt) : "—"}
                          </TableCell>
                          <TableCell className="text-right">
                            {invitation.status === "accepted" ? (
                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleApproveInvitation(invitation.id, invitation.email)}
                                  disabled={approvingInvitation === invitation.id || rejectingInvitation === invitation.id}
                                  className="text-green-600 hover:text-green-600 hover:bg-green-50"
                                >
                                  {approvingInvitation === invitation.id ? (
                                    <>
                                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                      Approving...
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                                      Approve
                                    </>
                                  )}
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleRejectInvitation(invitation.id, invitation.email)}
                                  disabled={approvingInvitation === invitation.id || rejectingInvitation === invitation.id}
                                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                >
                                  {rejectingInvitation === invitation.id ? (
                                    <>
                                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                      Rejecting...
                                    </>
                                  ) : (
                                    <>
                                      <XCircle className="h-3.5 w-3.5 mr-1.5" />
                                      Reject
                                    </>
                                  )}
                                </Button>
                              </div>
                            ) : invitation.status === "approved" ? (
                              <div className="text-sm text-muted-foreground">
                                Approved by {invitation.approvedByName || invitation.approvedBy}
                                {invitation.approvedAt && (
                                  <div className="text-xs">{formatDate(invitation.approvedAt)}</div>
                                )}
                              </div>
                            ) : invitation.status === "rejected" ? (
                              <div className="text-sm text-muted-foreground">
                                Rejected by {invitation.approvedByName || invitation.approvedBy}
                                {invitation.approvedAt && (
                                  <div className="text-xs">{formatDate(invitation.approvedAt)}</div>
                                )}
                              </div>
                            ) : (
                              <span className="text-sm text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* User Confirmation Dialog */}
      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete User Account</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="text-sm text-foreground">
              <p>Are you sure you want to permanently delete the account for <strong>{selectedUser?.email}</strong>? This action cannot be undone.</p>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-semibold text-destructive">Deleted data includes:</p>
              <ul className="text-sm ml-4 list-disc text-foreground space-y-1">
                <li>User profile and credentials</li>
                <li>All notes and study materials</li>
                <li>All quizzes and results</li>
                <li>All chat sessions</li>
                <li>All other associated data</li>
              </ul>
            </div>
            <div className="text-sm font-semibold">Type "DELETE" (uppercase) to confirm:</div>
          </div>
          <div className="py-4">
            <Input
              placeholder="Type 'DELETE' here"
              value={userConfirmText}
              onChange={(e) => setUserConfirmText(sanitizeSearchQuery(e.target.value).toUpperCase())}
              style={{ textTransform: "uppercase" }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && userConfirmText === "DELETE") {
                  confirmDeleteUser()
                }
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setIsConfirmOpen(false)
              setUserConfirmText("")
              setPendingAction(null)
              setSelectedUser(null)
            }}>
              Cancel
            </Button>
            <Button
              onClick={confirmDeleteUser}
              disabled={userConfirmText !== "DELETE"}
              variant="destructive"
            >
              Delete User
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* User Details Modal */}
      <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>User Details</DialogTitle>
            <DialogDescription>Detailed information for user account.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <span className="text-sm font-medium text-muted-foreground">User ID:</span>
              <span className="col-span-3 text-sm font-semibold">{selectedUser?.id}</span>
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <span className="text-sm font-medium text-muted-foreground">Email:</span>
              <span className="col-span-3 text-sm">{selectedUser?.email}</span>
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <span className="text-sm font-medium text-muted-foreground">Status:</span>
              <Badge className="w-fit" variant={selectedUser?.status === "Verified" ? "default" : "secondary"}>
                {selectedUser?.status}
              </Badge>
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <span className="text-sm font-medium text-muted-foreground">Created:</span>
              <span className="col-span-3 text-sm">{selectedUser?.created}</span>
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setIsDetailsOpen(false)}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Admin Bulk Remove Dialog */}
      <AlertDialog open={confirmBulkRemoveOpen} onOpenChange={(open) => {
        setConfirmBulkRemoveOpen(open)
        if (!open) {
          setConfirmText("")
        }
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Multiple Admin Roles</AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <div>
                Are you sure you want to remove admin access from <strong>{selectedAdmins.size}</strong> account(s)?
              </div>
              <div className="bg-muted/50 border rounded-lg p-3 max-h-48 overflow-y-auto">
                <div className="text-xs font-semibold text-muted-foreground mb-2">Selected accounts:</div>
                <ul className="space-y-1 text-sm">
                  {admins
                    .filter((admin) => selectedAdmins.has(admin.id))
                    .map((admin) => (
                      <li key={admin.id} className="flex items-center gap-2">
                        <Mail className="h-3 w-3 text-muted-foreground" />
                        {admin.email}
                      </li>
                    ))}
                </ul>
              </div>
              <div className="text-sm">
                The accounts will remain active, but these users will lose administrator privileges and will no longer have access to admin features.
              </div>
              <div className="text-sm font-semibold">
                Type "CONFIRM" (uppercase) to proceed:
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-4">
            <Input
              placeholder="Type 'CONFIRM' here"
              value={confirmText}
              onChange={(e) => setConfirmText(sanitizeSearchQuery(e.target.value).toUpperCase())}
              style={{ textTransform: "uppercase" }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && confirmText === "CONFIRM") {
                  handleConfirmBulkRemove()
                }
              }}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setConfirmText("")
            }}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmBulkRemove}
              disabled={confirmText !== "CONFIRM"}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Remove {selectedAdmins.size} Admin{selectedAdmins.size > 1 ? "s" : ""}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Admin Add Dialog */}
      <AlertDialog open={confirmAddOpen} onOpenChange={(open) => {
        setConfirmAddOpen(open)
        if (!open) {
          setEmailToConfirm("")
        }
      }}>
        <AlertDialogContent className="sm:max-w-[550px]">
          <AlertDialogHeader className="pb-4">
            <AlertDialogTitle className="flex items-center gap-2 text-xl">
              <Mail className="h-5 w-5 text-primary" />
              Confirm Email Address
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base pt-2">
              Please verify the email address twice to ensure you're granting admin privileges to the correct account.
            </AlertDialogDescription>
          </AlertDialogHeader>
          
          <div className="space-y-4 py-2">
            <div className="bg-muted/50 border-2 border-border rounded-lg p-5 space-y-3">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Email to receive admin invitation:
              </div>
              <div className="flex items-center gap-3">
                <div className="flex-shrink-0 w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                  <Mail className="h-5 w-5 text-primary" />
                </div>
                <div className="text-lg font-semibold text-foreground break-all">
                  {emailToConfirm}
                </div>
              </div>
            </div>

            <div className="bg-primary/5 border-2 border-primary/20 rounded-lg p-5 space-y-3">
              <div className="text-xs font-semibold text-primary uppercase tracking-wide">
                Confirm this is the correct email:
              </div>
              <div className="flex items-center gap-3">
                <div className="flex-shrink-0 w-12 h-12 rounded-full bg-primary flex items-center justify-center">
                  <Mail className="h-5 w-5 text-primary-foreground" />
                </div>
                <div className="text-lg font-bold text-primary break-all">
                  {emailToConfirm}
                </div>
              </div>
            </div>

            <div className="pt-2 pb-2 space-y-2">
              <div className="text-sm font-medium text-foreground">
                Both email addresses above match?
              </div>
              <div className="text-xs text-muted-foreground leading-relaxed">
                An admin invitation email will be sent to this address. Double-check to prevent sending privileges to the wrong account.
              </div>
            </div>
          </div>
          
          <AlertDialogFooter className="gap-3 pt-6 sm:flex-row sm:justify-end">
            <AlertDialogCancel 
              onClick={() => {
                setEmailToConfirm("")
              }}
              className="w-full sm:w-auto"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmAddAdmin}
              className="bg-primary text-primary-foreground hover:bg-primary/90 w-full sm:w-auto"
            >
              <Mail className="h-4 w-4 mr-2" />
              Yes, Send Invitation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Admin Remove Dialog */}
      <AlertDialog open={confirmRemoveOpen} onOpenChange={(open) => {
        setConfirmRemoveOpen(open)
        if (!open) {
          setConfirmText("")
          setRemovalReason("")
          setCustomReason("")
          setAdminToRemove(null)
        }
      }}>
        <AlertDialogContent className="max-w-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Admin Role</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove admin access from <strong>{adminToRemove?.email}</strong>?
              <br />
              <br />
              The account will remain active, but the user will lose administrator privileges and will no longer have access to admin features.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="removal-reason">Reason for Removal *</Label>
              <Select value={removalReason} onValueChange={setRemovalReason}>
                <SelectTrigger id="removal-reason">
                  <SelectValue placeholder="Select a reason" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unauthorized_access_attempt">Unauthorized Access Attempt</SelectItem>
                  <SelectItem value="misuse_of_administrative_privileges">Misuse of Administrative Privileges</SelectItem>
                  <SelectItem value="violation_of_security_policy">Violation of Security Policy</SelectItem>
                  <SelectItem value="inactivity_or_no_longer_needed">Inactivity or No Longer Needed</SelectItem>
                  <SelectItem value="other">Other (Please specify)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            {removalReason && removalReason !== "other" && (
              <div className="space-y-2">
                <Label>Details</Label>
                <div className="bg-muted/50 border rounded-lg p-4">
                  <p className="text-sm text-muted-foreground">
                    {removalReason === "unauthorized_access_attempt" && "Tried to access or do something they were not allowed to do."}
                    {removalReason === "misuse_of_administrative_privileges" && "Used admin powers in a way that did not follow the rules or intended purpose."}
                    {removalReason === "violation_of_security_policy" && "Broke security rules or did something that put the system at risk."}
                    {removalReason === "inactivity_or_no_longer_needed" && "No longer needs admin access due to job changes, not being active, or organization changes."}
                  </p>
                </div>
              </div>
            )}
            
            {removalReason === "other" && (
              <div className="space-y-2">
                <Label htmlFor="custom-reason">Custom Reason *</Label>
                <Textarea
                  id="custom-reason"
                  placeholder="Please provide the reason for removing admin access..."
                  value={customReason}
                  onChange={(e) => setCustomReason(sanitizeUserText(e.target.value))}
                  rows={4}
                  className="resize-none"
                />
              </div>
            )}
            
            <div className="space-y-2">
              <Label htmlFor="confirm-text">Confirmation</Label>
              <Input
                id="confirm-text"
                placeholder="Type 'CONFIRM' here"
                value={confirmText}
                onChange={(e) => setConfirmText(sanitizeSearchQuery(e.target.value).toUpperCase())}
                style={{ textTransform: "uppercase" }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && confirmText === "CONFIRM" && removalReason && (removalReason !== "other" || customReason.trim())) {
                    handleConfirmRemove()
                  }
                }}
              />
              <p className="text-xs text-muted-foreground">
                Type "CONFIRM" (uppercase) to proceed with the removal.
              </p>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setConfirmText("")
              setRemovalReason("")
              setCustomReason("")
              setAdminToRemove(null)
            }}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmRemove}
              disabled={confirmText !== "CONFIRM" || !removalReason || (removalReason === "other" && !customReason.trim())}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Remove Admin Role
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
