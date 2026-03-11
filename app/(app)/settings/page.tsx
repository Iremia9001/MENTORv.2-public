"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Separator } from "@/components/ui/separator"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useMemo, useRef, useState, useEffect } from "react"
import { User, Mail, Lock, Bell, Moon, LogOut, Trash2, Info, Eye, EyeOff } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Slider } from "@/components/ui/slider"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { useTheme } from "@/components/theme-provider"
import { useSession, signIn } from "next-auth/react"
import { useUser } from "@/contexts/user-context"
import { safeSignOut } from "@/lib/auth/logout"
import { AvatarImage } from "@/components/ui/avatar"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { sanitizePassword } from "@/lib/password-security"
import { sanitizeName, sanitizeUserText } from "@/lib/text-security"
import Script from "next/script"

export default function SettingsPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { data: session } = useSession()
  const { profile, isLoading: profileLoading, refreshProfile } = useUser()
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [image, setImage] = useState<string | null>(null)
  const [notifications, setNotifications] = useState(true)
  const [emailDigest, setEmailDigest] = useState(false)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [hasPassword, setHasPassword] = useState(false)
  const [isGoogleLinked, setIsGoogleLinked] = useState(false)
  const [otpEnabled, setOtpEnabled] = useState(false)
  const [isOtpConfirmOpen, setIsOtpConfirmOpen] = useState(false)
  const [otpConfirmPassword, setOtpConfirmPassword] = useState("")
  const [otpPendingAction, setOtpPendingAction] = useState<"enable" | "disable" | null>(null)
  const [isUpdatingOtp, setIsUpdatingOtp] = useState(false)
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false)
  const [isDisableConfirmOpen, setIsDisableConfirmOpen] = useState(false)
  const [disablePasswordCurrent, setDisablePasswordCurrent] = useState("")
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false)
  const [isEnablePasswordOpen, setIsEnablePasswordOpen] = useState(false)
  const [trashAutoDeleteDays, setTrashAutoDeleteDays] = useState(30)
  const [trashDeletionMode, setTrashDeletionMode] = useState<"timed" | "manual" | "immediate">("timed")
  const [isSavingTrashPrefs, setIsSavingTrashPrefs] = useState(false)
  const [similarityThreshold, setSimilarityThreshold] = useState(0.8)
  const [lenienceThreshold, setLenienceThreshold] = useState(0.35)
  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false)
  const [deleteAccountPassword, setDeleteAccountPassword] = useState("")
  const [deleteAccountConfirm, setDeleteAccountConfirm] = useState("")
  const [deleteAccountOtp, setDeleteAccountOtp] = useState("")
  const [deleteAccountMode, setDeleteAccountMode] = useState<"password" | "otp">("otp")
  const [isSendingDeleteOtp, setIsSendingDeleteOtp] = useState(false)
  const [deleteOtpSent, setDeleteOtpSent] = useState(false)
  const [isDeletingAccount, setIsDeletingAccount] = useState(false)
  const [showDisablePassword, setShowDisablePassword] = useState(false)
  const [showChangePasswordCurrent, setShowChangePasswordCurrent] = useState(false)
  const [showChangePasswordNew, setShowChangePasswordNew] = useState(false)
  const [showChangePasswordConfirm, setShowChangePasswordConfirm] = useState(false)
  const [showEnablePasswordNew, setShowEnablePasswordNew] = useState(false)
  const [showEnablePasswordConfirm, setShowEnablePasswordConfirm] = useState(false)
  const [showDeleteAccountPassword, setShowDeleteAccountPassword] = useState(false)
  const [showOtpConfirmPassword, setShowOtpConfirmPassword] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const { toast } = useToast()
  const { theme, setTheme } = useTheme()
  const deleteAccountConfirmPhrase = "CONFIRM DELETION"
  const unsavedPromptTitle = "Leave without saving?"
  const unsavedPromptDescription = "You have unsaved changes that will be lost."
  const savedSnapshotRef = useRef<{
    name: string
    trashDeletionMode: "timed" | "manual" | "immediate"
    trashAutoDeleteDays: number
    notifications: boolean
    emailDigest: boolean
    similarityThreshold: number
    lenienceThreshold: number
    theme: string
  } | null>(null)
  const [isUnsavedPromptOpen, setIsUnsavedPromptOpen] = useState(false)
  const [pendingNavigationHref, setPendingNavigationHref] = useState<string | null>(null)
  const lastPathRef = useRef("")
  const [saveCounter, setSaveCounter] = useState(0)
  const pathname = usePathname()
  const search = useSearchParams()

  const updateSavedSnapshot = (overrides?: Partial<{
    name: string
    trashDeletionMode: "timed" | "manual" | "immediate"
    trashAutoDeleteDays: number
    notifications: boolean
    emailDigest: boolean
    similarityThreshold: number
    lenienceThreshold: number
    theme: string
  }>) => {
    const base = savedSnapshotRef.current ?? {
      name: name || "",
      trashDeletionMode: trashDeletionMode || "timed",
      trashAutoDeleteDays: trashAutoDeleteDays || 30,
      notifications,
      emailDigest,
      similarityThreshold,
      lenienceThreshold,
      theme: theme || "light",
    }
    savedSnapshotRef.current = {
      ...base,
      ...overrides,
      name: overrides?.name ?? base.name,
      trashDeletionMode: overrides?.trashDeletionMode ?? base.trashDeletionMode,
    } as any
  }

  // Sync profile data to local state
  useEffect(() => {
    if (profile) {
      const nextName = profile.name || profile.email?.split("@")[0] || ""
      const nextEmail = profile.email || ""
      const nextImage = profile.profile || null
      const nextTrashDays = profile.trashAutoDeleteDays
      const nextTrashMode = profile.trashDeletionMode ?? (profile.trashAutoDeleteEnabled ? "timed" : "manual")

      setName(nextName)
      setEmail(nextEmail)
      setImage(nextImage)
      setHasPassword(profile.hasPassword)
      setIsGoogleLinked(profile.providers.includes("google"))
      setOtpEnabled(profile.otpEnabled ?? false)
      setTrashAutoDeleteDays(nextTrashDays)
      setTrashDeletionMode(nextTrashMode)
      setNotifications(profile.notifications ?? true)
      setEmailDigest(profile.emailDigest ?? false)
      setSimilarityThreshold(profile.quizSimilarityThreshold ?? 0.8)
      setLenienceThreshold(profile.quizLenienceThreshold ?? 0.35)

      savedSnapshotRef.current = {
        name: nextName,
        trashDeletionMode: nextTrashMode,
        trashAutoDeleteDays: nextTrashDays,
        notifications: profile.notifications ?? true,
        emailDigest: profile.emailDigest ?? false,
        similarityThreshold: profile.quizSimilarityThreshold ?? 0.8,
        lenienceThreshold: profile.quizLenienceThreshold ?? 0.35,
        theme: theme || "light",
      }
    } else if (session?.user) {
      const sessionUser = session.user as any
      const nextName = sessionUser.name || sessionUser.email?.split("@")[0] || ""
      const nextEmail = sessionUser.email || ""
      const nextImage = sessionUser.image || null
      const nextTrashDays = 30
      const nextTrashMode: "timed" = "timed"

      setName(nextName)
      setEmail(nextEmail)
      setImage(nextImage)
      setHasPassword((prev) => (sessionUser.hasPassword !== undefined ? Boolean(sessionUser.hasPassword) : prev))
      setIsGoogleLinked(Array.isArray(sessionUser.providers) && sessionUser.providers.includes("google"))
      setOtpEnabled(Boolean(sessionUser.otpEnabled))
      setTrashAutoDeleteDays(nextTrashDays)
      setTrashDeletionMode(nextTrashMode)
      setNotifications(true)
      setEmailDigest(false)
      setSimilarityThreshold(0.8)
      setLenienceThreshold(0.35)
      savedSnapshotRef.current = {
        name: nextName,
        trashDeletionMode: nextTrashMode,
        trashAutoDeleteDays: nextTrashDays,
        notifications: true,
        emailDigest: false,
        similarityThreshold: 0.8,
        lenienceThreshold: 0.35,
        theme: theme || "light",
      }
    }
  }, [profile, session, theme])

  useEffect(() => {
    const query = search?.toString()
    lastPathRef.current = query ? `${pathname}?${query}` : pathname
  }, [pathname, search])

  useEffect(() => {
    const match = document.cookie.match(/(?:^|; )mentor_link_google_error=([^;]+)/)
    if (!match) return

    const value = decodeURIComponent(match[1])
    if (value === "email_mismatch") {
      toast({
        title: "Google link failed",
        description: "The selected Google account must match your current email.",
        variant: "destructive",
      })
    } else if (value === "already_linked") {
      toast({
        title: "Google link failed",
        description: "This Google account is already linked to another user.",
        variant: "destructive",
      })
    }

    document.cookie = "mentor_link_google_error=; Max-Age=0; Path=/; SameSite=Lax"
  }, [toast])

  useEffect(() => {
    const linkError = searchParams.get("linkError")
    if (!linkError) return

    if (linkError === "email_mismatch") {
      toast({
        title: "Google link failed",
        description: "The selected Google account must match your current email.",
        variant: "destructive",
      })
    } else if (linkError === "already_linked") {
      toast({
        title: "Google link failed",
        description: "This Google account is already linked to another user.",
        variant: "destructive",
      })
    }

    router.replace("/settings")
  }, [searchParams, router, toast])

  const hasUnsavedChanges = useMemo(() => {
    const saved = savedSnapshotRef.current
    if (!saved) return false

    const nameChanged = name !== saved.name
    const themeChanged = theme !== saved.theme
    const notificationsChanged = notifications !== saved.notifications
    const emailChanged = emailDigest !== saved.emailDigest
    const similarityChanged = similarityThreshold !== saved.similarityThreshold
    const lenienceChanged = lenienceThreshold !== saved.lenienceThreshold
    const trashChanged =
      trashDeletionMode !== saved.trashDeletionMode ||
      (trashDeletionMode === "timed" && trashAutoDeleteDays !== saved.trashAutoDeleteDays)
    const passwordDirty = Boolean(
      currentPassword ||
      newPassword ||
      confirmPassword ||
      disablePasswordCurrent,
    )

    return nameChanged || themeChanged || notificationsChanged || emailChanged || similarityChanged || lenienceChanged || trashChanged || passwordDirty
  }, [
    name,
    theme,
    notifications,
    emailDigest,
    similarityThreshold,
    lenienceThreshold,
    trashDeletionMode,
    trashAutoDeleteDays,
    currentPassword,
    newPassword,
    confirmPassword,
    disablePasswordCurrent,
    saveCounter,
  ])

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges) return
      event.preventDefault()
      event.returnValue = ""
    }

    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => window.removeEventListener("beforeunload", handleBeforeUnload)
  }, [hasUnsavedChanges])

  useEffect(() => {
    if (!hasUnsavedChanges) return

    const handleLinkClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return
      if (event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return

      const target = event.target as HTMLElement | null
      const anchor = target?.closest("a") as HTMLAnchorElement | null
      if (!anchor) return
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return

      const href = anchor.getAttribute("href")
      if (!href || href.startsWith("#")) return

      event.preventDefault()
      event.stopPropagation()
      setPendingNavigationHref(href)
      setIsUnsavedPromptOpen(true)
    }

    document.addEventListener("click", handleLinkClick, true)
    return () => document.removeEventListener("click", handleLinkClick, true)
  }, [hasUnsavedChanges])

  useEffect(() => {
    if (!hasUnsavedChanges) return

    const handlePopState = () => {
      const targetUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
      const currentUrl = lastPathRef.current || "/settings"

      if (targetUrl === currentUrl) return

      window.history.pushState(null, "", currentUrl)
      setPendingNavigationHref(targetUrl)
      setIsUnsavedPromptOpen(true)
    }

    window.addEventListener("popstate", handlePopState)
    return () => window.removeEventListener("popstate", handlePopState)
  }, [hasUnsavedChanges])

  const handleUnsavedPromptClose = () => {
    setIsUnsavedPromptOpen(false)
    setPendingNavigationHref(null)
  }

  const handleUnsavedPromptConfirm = () => {
    const destination = pendingNavigationHref
    handleUnsavedPromptClose()
    if (!destination) return

    if (destination.startsWith("/")) {
      router.push(destination)
      return
    }

    window.location.assign(destination)
  }

  const handleSavePreferences = async () => {
    if (!session?.user?.email) {
      toast({
        title: "Error",
        description: "You must be logged in to update preferences.",
        variant: "destructive",
      })
      return
    }

    const effectiveAutoDeleteEnabled = trashDeletionMode === "timed"

    setIsSavingTrashPrefs(true)
    try {
      const response = await fetch("/api/admin/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          trashDeletionMode,
          trashAutoDeleteEnabled: effectiveAutoDeleteEnabled,
          trashAutoDeleteDays: effectiveAutoDeleteEnabled ? trashAutoDeleteDays : undefined,
          notifications,
          emailDigest,
          quizSimilarityThreshold: similarityThreshold,
          quizLenienceThreshold: lenienceThreshold,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || "Failed to update preferences")
      }

      // Update the "saved" snapshot immediately so navigation won't still be considered dirty.
      savedSnapshotRef.current = {
        name,
        notifications,
        emailDigest,
        similarityThreshold,
        lenienceThreshold,
        trashDeletionMode,
        trashAutoDeleteDays,
        theme,
      }
      setIsUnsavedPromptOpen(false)
      setPendingNavigationHref(null)

      setSaveCounter(prev => prev + 1)
      await refreshProfile()
      toast({
        title: "Preferences updated",
        description: "Your settings have been saved.",
      })
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "An error occurred"
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsSavingTrashPrefs(false)
    }
  }


  const handleDeleteOtpSend = async () => {
    setIsSendingDeleteOtp(true)
    try {
      const isDevelopment = process.env.NODE_ENV === "development"
      if (!turnstileToken && !isDevelopment) {
        toast({
          title: "Verification required",
          description: "Wait for the security check to complete.",
          variant: "destructive",
        })
        return
      }

      const response = await fetch("/api/auth/delete-account-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ turnstileToken }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || "Failed to send delete OTP")
      }

      setDeleteOtpSent(true)
      toast({
        title: "Code sent",
        description: "Check your email for the deletion verification code.",
      })
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to send code",
        variant: "destructive",
      })
    } finally {
      setIsSendingDeleteOtp(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (deleteAccountMode === "password" && !deleteAccountPassword) {
      toast({
        title: "Missing password",
        description: "Enter your password.",
        variant: "destructive",
      })
      return
    }

    if (deleteAccountMode === "otp" && !deleteAccountOtp) {
      toast({
        title: "Missing code",
        description: "Enter your verification code",
        variant: "destructive",
      })
      return
    }

    if (!deleteAccountConfirm || deleteAccountConfirm.trim() !== deleteAccountConfirmPhrase) {
      toast({
        title: "Confirmation text mismatch",
        description: "Type CONFIRM DELETION to proceed.",
        variant: "destructive",
      })
      return
    }

    setIsDeletingAccount(true)
    try {
      const response = await fetch("/api/auth/delete-account", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          password: deleteAccountMode === "password" ? deleteAccountPassword.trim() : undefined,
          otp: deleteAccountMode === "otp" ? deleteAccountOtp.trim() : undefined,
          confirmText: deleteAccountConfirm.trim(),
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || "Failed to delete account")
      }

      toast({
        title: "Account deleted",
        description: "Your account has been permanently deleted.",
      })

      await safeSignOut({ redirect: true, callbackUrl: "/" })
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "An error occurred"
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsDeletingAccount(false)
    }
  }

  const handleDeleteAccountOpenChange = (open: boolean) => {
    setIsDeleteAccountOpen(open)
    if (!open) {
      setDeleteAccountPassword("")
      setDeleteAccountConfirm("")
      setDeleteAccountOtp("")
      setDeleteOtpSent(false)
      setDeleteAccountMode("otp")
      setShowDeleteAccountPassword(false)
    } else {
      // Reset mode explicitly upon opening
      setDeleteAccountMode(hasPassword ? "password" : "otp")
      setDeleteOtpSent(false)
    }
  }

  const handleSaveProfile = async () => {
    if (!session?.user?.email) {
      toast({
        title: "Error",
        description: "You must be logged in to update your profile.",
        variant: "destructive",
      })
      return
    }

    try {
      // Update user profile in database
      const response = await fetch("/api/admin/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: name?.trim(),
          // Note: Email changes require verification, so we keep the original email
        }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || "Failed to update profile")
      }

      // Refresh profile data after update
      await refreshProfile()

      updateSavedSnapshot({ name })
      setSaveCounter(prev => prev + 1)

      toast({
        title: "Success!",
        description: "Your profile has been updated.",
      })
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "An error occurred"
      toast({
        title: "Error",
        description: `Failed to update profile: ${errorMessage}`,
        variant: "destructive",
      })
    }
  }

  const resetPasswordFields = () => {
    setCurrentPassword("")
    setNewPassword("")
    setConfirmPassword("")
  }

  const getPasswordRuleErrors = (value: string) => {
    const errors: string[] = []

    if (value.length < 12) {
      errors.push("Password must be at least 12 characters.")
    }

    if (value.length > 20) {
      errors.push("Password must be at most 20 characters.")
    }

    if (!/[A-Z]/.test(value)) {
      errors.push("Add at least one uppercase letter.")
    }

    if (!/[a-z]/.test(value)) {
      errors.push("Add at least one lowercase letter.")
    }

    if (!/[0-9]/.test(value)) {
      errors.push("Add at least one number.")
    }

    if (!/[^A-Za-z0-9]/.test(value)) {
      errors.push("Add at least one special character.")
    }

    return errors
  }

  const handleEnablePassword = async () => {
    if (isUpdatingPassword || hasPassword) return

    if (!newPassword || !confirmPassword) {
      toast({
        title: "Password required",
        description: "Enter and confirm a new password to enable password sign-in.",
        variant: "destructive",
      })
      return
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: "Password mismatch",
        description: "New password and confirmation do not match.",
        variant: "destructive",
      })
      return
    }

    const ruleErrors = getPasswordRuleErrors(newPassword.trim())
    if (ruleErrors.length > 0) {
      toast({
        title: "Password requirements",
        description: ruleErrors.join(" "),
        variant: "destructive",
      })
      return
    }

    setIsUpdatingPassword(true)
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "enable",
          newPassword: newPassword.trim(),
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Failed to update password settings")
      }

      setHasPassword(Boolean(data.hasPassword))
      resetPasswordFields()
      toast({
        title: "Password settings updated",
        description: data.message || "Your password settings have been updated.",
      })
      setIsEnablePasswordOpen(false)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "An error occurred"
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsUpdatingPassword(false)
    }
  }

  const handleDisablePassword = async () => {
    if (isUpdatingPassword || !hasPassword) return

    if (!disablePasswordCurrent) {
      toast({
        title: "Current password required",
        description: "Enter your current password to disable password sign-in.",
        variant: "destructive",
      })
      return
    }

    setIsUpdatingPassword(true)
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "disable",
          currentPassword: disablePasswordCurrent.trim(),
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Failed to update password settings")
      }

      setHasPassword(Boolean(data.hasPassword))
      resetPasswordFields()
      toast({
        title: "Password settings updated",
        description: data.message || "Your password settings have been updated.",
      })
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "An error occurred"
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsUpdatingPassword(false)
      setIsDisableConfirmOpen(false)
      setDisablePasswordCurrent("")
    }
  }

  const handleDisablePasswordOpenChange = (open: boolean) => {
    setIsDisableConfirmOpen(open)
    if (!open) {
      setDisablePasswordCurrent("")
      setShowDisablePassword(false)
    }
  }

  const handleChangePasswordOpenChange = (open: boolean) => {
    setIsChangePasswordOpen(open)
    if (!open) {
      resetPasswordFields()
      setShowChangePasswordCurrent(false)
      setShowChangePasswordNew(false)
      setShowChangePasswordConfirm(false)
    }
  }

  const handleEnablePasswordOpenChange = (open: boolean) => {
    setIsEnablePasswordOpen(open)
    if (!open) {
      resetPasswordFields()
      setShowEnablePasswordNew(false)
      setShowEnablePasswordConfirm(false)
    }
  }

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast({
        title: "Missing fields",
        description: "Fill in your current password and the new password fields.",
        variant: "destructive",
      })
      return
    }

    const ruleErrors = getPasswordRuleErrors(newPassword.trim())
    if (ruleErrors.length > 0) {
      toast({
        title: "Password requirements",
        description: ruleErrors.join(" "),
        variant: "destructive",
      })
      return
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: "Password mismatch",
        description: "New password and confirmation do not match.",
        variant: "destructive",
      })
      return
    }

    setIsUpdatingPassword(true)
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "change",
          currentPassword: currentPassword.trim(),
          newPassword: newPassword.trim(),
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || "Failed to change password")
      }

      resetPasswordFields()
      toast({
        title: "Password updated",
        description: data.message || "Your password has been updated successfully.",
      })
      setIsChangePasswordOpen(false)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "An error occurred"
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsUpdatingPassword(false)
    }
  }

  const handleOtpToggle = (nextEnabled: boolean) => {
    if (!hasPassword) {
      toast({
        title: "Password required",
        description: "Enable password sign-in before turning on login OTP.",
        variant: "destructive",
      })
      return
    }

    const action = nextEnabled ? "enable" : "disable"
    setOtpPendingAction(action)
    setIsOtpConfirmOpen(true)
  }

  const handleOtpConfirmOpenChange = (open: boolean) => {
    setIsOtpConfirmOpen(open)
    if (!open) {
      setOtpConfirmPassword("")
      setOtpPendingAction(null)
      setShowOtpConfirmPassword(false)
    }
  }

  const handleLinkGoogleAccount = async () => {
    if (email) {
      const encodedEmail = encodeURIComponent(email)
      document.cookie = `mentor_link_google_email=${encodedEmail}; Max-Age=300; Path=/; SameSite=Lax`
    }
    await signIn("google", { callbackUrl: "/settings" })
  }

  const handleConfirmOtpUpdate = async () => {
    if (!otpPendingAction) return

    if (!otpConfirmPassword) {
      toast({
        title: "Password required",
        description: "Enter your current password to continue.",
        variant: "destructive",
      })
      return
    }

    setIsUpdatingOtp(true)
    try {
      const response = await fetch("/api/auth/otp-settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: otpPendingAction,
          password: otpConfirmPassword.trim(),
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || "Failed to update OTP settings")
      }

      setOtpEnabled(Boolean(data.otpEnabled))
      await refreshProfile()
      toast({
        title: "Security updated",
        description: data.otpEnabled
          ? "Login OTP is now enabled."
          : "Login OTP is now disabled.",
      })
      handleOtpConfirmOpenChange(false)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "An error occurred"
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setIsUpdatingOtp(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight text-balance">Settings</h2>
        <p className="text-muted-foreground mt-2">Manage your account settings and preferences</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>Your account information</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <Avatar className="h-16 w-16">
              {image && <AvatarImage src={image} alt={name || email} />}
              <AvatarFallback className="text-lg bg-primary text-primary-foreground">
                {name
                  ? name
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .toUpperCase()
                    .slice(0, 2)
                  : email
                    ? email
                      .split("@")[0]
                      .slice(0, 2)
                      .toUpperCase()
                    : "US"}
              </AvatarFallback>
            </Avatar>
            <div className="text-center">
              <p className="font-semibold text-sm">{name || email || "Loading..."}</p>
              <p className="text-xs text-muted-foreground">{email || "Loading..."}</p>
            </div>
            <Button variant="outline" size="sm" className="w-full bg-transparent" disabled>
              Change Photo
            </Button>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Personal Information</CardTitle>
              <CardDescription>Update your personal details</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Full Name</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="name"
                    value={name || ""}
                    onChange={(e) => setName(sanitizeName(e.target.value))}
                    className="pl-9"
                    placeholder={profileLoading ? "Loading..." : "Enter your name"}
                    disabled={profileLoading}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    value={email || ""}
                    className="pl-9"
                    placeholder={profileLoading ? "Loading..." : "Enter your email"}
                    disabled={true}
                    title="Email cannot be changed"
                  />
                </div>
                {isGoogleLinked && (
                  <p className="text-xs text-muted-foreground">Email is managed by Google.</p>
                )}
              </div>
              <Button onClick={handleSaveProfile}>Save Changes</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Security</CardTitle>
              <CardDescription>Manage your password and security settings</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label className="text-base flex items-center gap-2">
                  <Lock className="h-4 w-4" />
                  Password Sign-In
                </Label>
                <p className="text-sm text-muted-foreground">
                  {hasPassword ? "Password sign-in is enabled." : "Password sign-in is disabled."}
                </p>
                {isGoogleLinked && (
                  <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="relative flex h-6 w-6 items-center justify-center">
                      <span className="absolute inline-flex h-full w-full rounded-full bg-primary/10 animate-pulse" />
                      <svg className="relative h-4 w-4" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                      </svg>
                    </span>
                    <span>Google linked</span>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  {isGoogleLinked
                    ? "Use Google to sign in anytime. Enable a password if you want email and password sign-in too. Disabling password leaves Google-only access."
                    : "Enable a password to sign in with email and password. If you link Google later, both methods will work."}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {hasPassword ? (
                  <>
                    <Button onClick={() => setIsChangePasswordOpen(true)} disabled={isUpdatingPassword}>
                      Change Password
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setIsDisableConfirmOpen(true)}
                      disabled={isUpdatingPassword}
                    >
                      Disable Password
                    </Button>
                  </>
                ) : (
                  <Button
                    onClick={() => setIsEnablePasswordOpen(true)}
                    disabled={isUpdatingPassword}
                  >
                    Enable Password
                  </Button>
                )}
              </div>
              {!isGoogleLinked && hasPassword && (
                <div className="pt-2">
                  <Button
                    variant="outline"
                    onClick={handleLinkGoogleAccount}
                    disabled={isUpdatingPassword}
                    className="flex items-center gap-2"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                    </svg>
                    Link Google account
                  </Button>
                  <p className="text-xs text-muted-foreground mt-2">
                    Linking lets you sign in with Google while keeping your password.
                  </p>
                </div>
              )}
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="login-otp" className="text-base flex items-center gap-2">
                    <Lock className="h-4 w-4" />
                    Login OTP
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    {otpEnabled
                      ? "Login OTP is enabled."
                      : "Login OTP is disabled."}
                  </p>
                  {!hasPassword && (
                    <p className="text-xs text-muted-foreground">
                      Enable password sign-in to use login OTP.
                    </p>
                  )}
                </div>
                <Switch
                  id="login-otp"
                  checked={otpEnabled}
                  onCheckedChange={handleOtpToggle}
                  disabled={isUpdatingOtp || !hasPassword}
                />
              </div>
            </CardContent>
          </Card>

          <Dialog open={isDisableConfirmOpen} onOpenChange={handleDisablePasswordOpenChange}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Disable Password Sign-In?</DialogTitle>
                <DialogDescription>
                  Disabling password sign-in removes your password from this account. You will only be able to sign in with Google.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={(e) => { e.preventDefault(); handleDisablePassword(); }}>
                <div className="space-y-2">
                  <Label htmlFor="disable-password-current">Current Password</Label>
                  <div className="relative">
                    <Input
                      id="disable-password-current"
                      type={showDisablePassword ? "text" : "password"}
                      value={disablePasswordCurrent}
                      onChange={(e) => setDisablePasswordCurrent(sanitizePassword(e.target.value))}
                      minLength={12}
                      maxLength={20}
                      autoComplete="current-password"
                      disabled={isUpdatingPassword}
                      className="pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                      onClick={() => setShowDisablePassword(!showDisablePassword)}
                      tabIndex={-1}
                    >
                      {showDisablePassword ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="text-sm text-muted-foreground mt-4">
                  Make sure your Google account remains accessible before continuing.
                </div>
                <DialogFooter className="mt-4">
                  <Button type="button" variant="outline" onClick={() => handleDisablePasswordOpenChange(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="destructive" disabled={isUpdatingPassword}>
                    Disable Password
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={isChangePasswordOpen} onOpenChange={handleChangePasswordOpenChange}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Change Password</DialogTitle>
                <DialogDescription>
                  Enter your current password and choose a new one.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={(e) => { e.preventDefault(); handleChangePassword(); }}>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="change-password-current">Current Password</Label>
                    <div className="relative">
                      <Input
                        id="change-password-current"
                        type={showChangePasswordCurrent ? "text" : "password"}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(sanitizePassword(e.target.value))}
                        minLength={12}
                        maxLength={20}
                        autoComplete="current-password"
                        disabled={isUpdatingPassword}
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                        onClick={() => setShowChangePasswordCurrent(!showChangePasswordCurrent)}
                        tabIndex={-1}
                      >
                        {showChangePasswordCurrent ? (
                          <EyeOff className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <Eye className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="change-password-new">New Password</Label>
                    <div className="relative">
                      <Input
                        id="change-password-new"
                        type={showChangePasswordNew ? "text" : "password"}
                        value={newPassword}
                        onChange={(e) => setNewPassword(sanitizePassword(e.target.value))}
                        minLength={12}
                        maxLength={20}
                        pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{12,20}"
                        title="12-20 characters with uppercase, lowercase, number, and special character"
                        autoComplete="new-password"
                        disabled={isUpdatingPassword}
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                        onClick={() => setShowChangePasswordNew(!showChangePasswordNew)}
                        tabIndex={-1}
                      >
                        {showChangePasswordNew ? (
                          <EyeOff className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <Eye className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Use 12-20 characters with uppercase, lowercase, a number, and a special character.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="change-password-confirm">Confirm New Password</Label>
                    <div className="relative">
                      <Input
                        id="change-password-confirm"
                        type={showChangePasswordConfirm ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(sanitizePassword(e.target.value))}
                        minLength={12}
                        maxLength={20}
                        autoComplete="new-password"
                        disabled={isUpdatingPassword}
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                        onClick={() => setShowChangePasswordConfirm(!showChangePasswordConfirm)}
                        tabIndex={-1}
                      >
                        {showChangePasswordConfirm ? (
                          <EyeOff className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <Eye className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
                <DialogFooter className="mt-4">
                  <Button type="button" variant="outline" onClick={() => handleChangePasswordOpenChange(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isUpdatingPassword}>
                    {isUpdatingPassword ? "Updating..." : "Update Password"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={isEnablePasswordOpen} onOpenChange={handleEnablePasswordOpenChange}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Enable Password</DialogTitle>
                <DialogDescription>
                  Create a password to sign in with email and password.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={(e) => { e.preventDefault(); handleEnablePassword(); }}>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="enable-password-new">New Password</Label>
                    <div className="relative">
                      <Input
                        id="enable-password-new"
                        type={showEnablePasswordNew ? "text" : "password"}
                        value={newPassword}
                        onChange={(e) => setNewPassword(sanitizePassword(e.target.value))}
                        minLength={12}
                        maxLength={20}
                        pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{12,20}"
                        title="12-20 characters with uppercase, lowercase, number, and special character"
                        autoComplete="new-password"
                        disabled={isUpdatingPassword}
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                        onClick={() => setShowEnablePasswordNew(!showEnablePasswordNew)}
                        tabIndex={-1}
                      >
                        {showEnablePasswordNew ? (
                          <EyeOff className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <Eye className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Use 12-20 characters with uppercase, lowercase, a number, and a special character.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="enable-password-confirm">Confirm New Password</Label>
                    <div className="relative">
                      <Input
                        id="enable-password-confirm"
                        type={showEnablePasswordConfirm ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(sanitizePassword(e.target.value))}
                        minLength={12}
                        maxLength={20}
                        autoComplete="new-password"
                        disabled={isUpdatingPassword}
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                        onClick={() => setShowEnablePasswordConfirm(!showEnablePasswordConfirm)}
                        tabIndex={-1}
                      >
                        {showEnablePasswordConfirm ? (
                          <EyeOff className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <Eye className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
                <DialogFooter className="mt-4">
                  <Button type="button" variant="outline" onClick={() => handleEnablePasswordOpenChange(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isUpdatingPassword}>
                    {isUpdatingPassword ? "Enabling..." : "Enable Password"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={isOtpConfirmOpen} onOpenChange={handleOtpConfirmOpenChange}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {otpPendingAction === "enable" ? "Enable Login OTP?" : "Disable Login OTP?"}
                </DialogTitle>
                <DialogDescription>
                  {otpPendingAction === "enable"
                    ? "Require a one-time code when signing in."
                    : "Stop requiring a one-time code when signing in."}
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={(e) => { e.preventDefault(); handleConfirmOtpUpdate(); }}>
                <div className="space-y-2">
                  <Label htmlFor="otp-confirm-password">Current Password</Label>
                  <div className="relative">
                    <Input
                      id="otp-confirm-password"
                      type={showOtpConfirmPassword ? "text" : "password"}
                      value={otpConfirmPassword}
                      onChange={(e) => setOtpConfirmPassword(sanitizePassword(e.target.value))}
                      minLength={12}
                      maxLength={20}
                      autoComplete="current-password"
                      disabled={isUpdatingOtp}
                      className="pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                      onClick={() => setShowOtpConfirmPassword(!showOtpConfirmPassword)}
                      tabIndex={-1}
                    >
                      {showOtpConfirmPassword ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                </div>
                <DialogFooter className="mt-4">
                  <Button type="button" variant="outline" onClick={() => handleOtpConfirmOpenChange(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isUpdatingOtp}>
                    {isUpdatingOtp
                      ? "Updating..."
                      : otpPendingAction === "enable"
                        ? "Enable OTP"
                        : "Disable OTP"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={isUnsavedPromptOpen} onOpenChange={setIsUnsavedPromptOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{unsavedPromptTitle}</DialogTitle>
                <DialogDescription>{unsavedPromptDescription}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={handleUnsavedPromptClose}>
                  Stay
                </Button>
                <Button variant="destructive" onClick={handleUnsavedPromptConfirm}>
                  Leave
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Card>
            <CardHeader>
              <CardTitle>Preferences</CardTitle>
              <CardDescription>Customize your experience</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="dark-mode" className="text-base flex items-center gap-2">
                    <Moon className="h-4 w-4" />
                    Dark Mode
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    {theme === "dark" ? "Dark mode is On" : "Dark mode is Off"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">{theme === "dark" ? "On" : "Off"}</span>
                  <Switch
                    id="dark-mode"
                    checked={theme === "dark"}
                    onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
                  />
                </div>
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="notifications" className="text-base flex items-center gap-2">
                    <Bell className="h-4 w-4" />
                    Push Notifications
                  </Label>
                  <p className="text-sm text-muted-foreground">Receive notifications about your progress</p>
                </div>
                <Switch id="notifications" checked={notifications} onCheckedChange={setNotifications} />
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="email-digest" className="text-base flex items-center gap-2">
                    <Mail className="h-4 w-4" />
                    Email Digest
                  </Label>
                  <p className="text-sm text-muted-foreground">Receive weekly summary emails</p>
                </div>
                <Switch id="email-digest" checked={emailDigest} onCheckedChange={setEmailDigest} />
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="quiz-similarity" className="text-base flex items-center gap-2">
                    Quiz Identification Similarity
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Info className="h-4 w-4 text-muted-foreground cursor-help" />
                        </TooltipTrigger>
                        <TooltipContent className="max-w-[300px] p-3">
                          <p className="font-semibold mb-1">Typo Lenience</p>
                          <p className="text-xs">Controls how forgiving the AI is with typos. <span className="font-medium">Lower values are more forgiving.</span></p>
                          <p className="text-xs mt-1 italic">Example (80%): "Mactin" accepted as correct for "Mactan".</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </Label>
                  <p className="text-sm text-muted-foreground">Adjust how much typo you allow (0-100%)</p>
                </div>
                <div className="w-[180px] flex items-center gap-4">
                  <Slider
                    id="quiz-similarity"
                    min={0}
                    max={1}
                    step={0.01}
                    value={[similarityThreshold]}
                    onValueChange={(val) => setSimilarityThreshold(val[0])}
                  />
                  <span className="text-sm font-medium w-10">{Math.round(similarityThreshold * 100)}%</span>
                </div>
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="quiz-lenience" className="text-base flex items-center gap-2">
                    Quiz Identification Lenience
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Info className="h-4 w-4 text-muted-foreground cursor-help" />
                        </TooltipTrigger>
                        <TooltipContent className="max-w-[300px] p-3">
                          <p className="font-semibold mb-1">Partial Answer Lenience</p>
                          <p className="text-xs">Controls lenience for incomplete but correct answers. <span className="font-medium">Lower values are more forgiving.</span></p>
                          <p className="text-xs mt-1 italic">Example (35%): "Magellan" accepted for "Ferdinand Magellan".</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </Label>
                  <p className="text-sm text-muted-foreground">Ratio of user answer vs full answer (0-100%)</p>
                </div>
                <div className="w-[180px] flex items-center gap-4">
                  <Slider
                    id="quiz-lenience"
                    min={0}
                    max={1}
                    step={0.01}
                    value={[lenienceThreshold]}
                    onValueChange={(val) => setLenienceThreshold(val[0])}
                  />
                  <span className="text-sm font-medium w-10">{Math.round(lenienceThreshold * 100)}%</span>
                </div>
              </div>

              <Separator />

              {profile?.role !== "admin" && profile?.role !== "superadmin" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <Label htmlFor="trash-deletion-mode" className="text-base flex items-center gap-2">
                        <Trash2 className="h-4 w-4" />
                        Trash Deletion Mode
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        Control how items are removed when moved to trash.
                      </p>
                    </div>
                    <Select
                      value={trashDeletionMode}
                      onValueChange={(value) => {
                        const nextMode = value as "timed" | "manual" | "immediate"
                        setTrashDeletionMode(nextMode)
                      }}
                    >
                      <SelectTrigger id="trash-deletion-mode" className="w-[220px]">
                        <SelectValue placeholder="Select mode" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="timed">Timed Auto-Delete</SelectItem>
                        <SelectItem value="manual">Keep Items Indefinitely</SelectItem>
                        <SelectItem value="immediate">Immediate Delete</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {trashDeletionMode === "immediate" && (
                    <p className="text-sm text-muted-foreground">
                      Items will be permanently deleted immediately without going to Trash.
                    </p>
                  )}

                  {trashDeletionMode === "timed" && (
                    <div className="flex items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <Label htmlFor="trash-retention" className="text-base">
                          Trash retention
                        </Label>
                        <p className="text-sm text-muted-foreground">
                          Choose how long items stay in trash.
                        </p>
                      </div>
                      <Select
                        value={String(trashAutoDeleteDays)}
                        onValueChange={(value) => setTrashAutoDeleteDays(Number(value))}
                      >
                        <SelectTrigger id="trash-retention" className="w-[160px]">
                          <SelectValue placeholder="Select duration" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1">1 day</SelectItem>
                          <SelectItem value="7">7 days</SelectItem>
                          <SelectItem value="30">30 days</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end">
                <Button onClick={handleSavePreferences} disabled={isSavingTrashPrefs}>
                  {isSavingTrashPrefs ? "Saving..." : "Save Preferences"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="border-destructive/50">
        <CardHeader>
          <CardTitle className="text-destructive">Danger Zone</CardTitle>
          <CardDescription>Irreversible actions for your account</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">


          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label className="text-base">Delete Account</Label>
              <p className="text-sm text-muted-foreground">Permanently delete your account and data</p>
            </div>
            <Button variant="destructive" onClick={() => setIsDeleteAccountOpen(true)}>
              Delete Account
            </Button>
          </div>

        </CardContent>
      </Card>

      <Dialog open={isDeleteAccountOpen} onOpenChange={handleDeleteAccountOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete account</DialogTitle>
            <DialogDescription>
              This permanently deletes your account and cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Your profile, notes (including archived and trash), summaries, and chat sessions will be deleted.
              Export anything you want to keep before continuing.
            </p>

            {hasPassword && (
              <div className="flex justify-end mb-2">
                <Button
                  variant="link"
                  onClick={() => {
                    setDeleteAccountMode(deleteAccountMode === "password" ? "otp" : "password")
                    setDeleteAccountOtp("")
                    setDeleteAccountPassword("")
                  }}
                  className="h-auto p-0 text-xs"
                >
                  {deleteAccountMode === "password" ? "Use OTP instead" : "Use Password instead"}
                </Button>
              </div>
            )}

            <form onSubmit={(e) => { e.preventDefault(); handleDeleteAccount(); }}>
              {deleteAccountMode === "password" ? (
                <div className="space-y-2">
                  <Label htmlFor="delete-account-password">Password</Label>
                  <div className="relative">
                    <Input
                      id="delete-account-password"
                      type={showDeleteAccountPassword ? "text" : "password"}
                      value={deleteAccountPassword}
                      onChange={(e) => setDeleteAccountPassword(sanitizePassword(e.target.value))}
                      minLength={12}
                      maxLength={20}
                      autoComplete="current-password"
                      className="pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                      onClick={() => setShowDeleteAccountPassword(!showDeleteAccountPassword)}
                      tabIndex={-1}
                    >
                      {showDeleteAccountPassword ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="delete-account-otp">Verification Code (via Email)</Label>
                  <div className="flex gap-2">
                    <Input
                      id="delete-account-otp"
                      value={deleteAccountOtp}
                      onChange={(e) => {
                        const value = e.target.value.replace(/\D/g, "").slice(0, 6)
                        setDeleteAccountOtp(value)
                      }}
                      placeholder="123456"
                      className="flex-1 font-mono tracking-widest text-center"
                      maxLength={6}
                      disabled={!deleteOtpSent || isDeletingAccount || isSendingDeleteOtp}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleDeleteOtpSend}
                      disabled={isSendingDeleteOtp || isDeletingAccount}
                    >
                      {isSendingDeleteOtp ? "Sending..." : deleteOtpSent ? "Resend" : "Send Code"}
                    </Button>
                  </div>
                  {isDeleteAccountOpen && (
                    <Script
                      src="https://challenges.cloudflare.com/turnstile/v0/api.js"
                      async
                      defer
                      onLoad={() => {
                        setTimeout(() => {
                          if (window.turnstile) {
                            const container = document.getElementById("turnstile-container-delete")
                            if (container) {
                              window.turnstile.render(container, {
                                sitekey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
                                callback: (token: string) => setTurnstileToken(token),
                                "error-callback": () => setTurnstileToken(null),
                                theme: theme === "dark" ? "dark" : "light",
                              })
                            }
                          }
                        }, 100)
                      }}
                    />
                  )}
                  <div id="turnstile-container-delete" className="mt-2 text-center" />
                  <p className="text-xs text-muted-foreground mt-1">
                    We'll send a 6-digit verification code to your email.
                  </p>
                </div>
              )}

              <div className="space-y-2 mt-4">
                <Label htmlFor="delete-account-confirm">Type "CONFIRM DELETION"</Label>
                <Input
                  id="delete-account-confirm"
                  value={deleteAccountConfirm}
                  onChange={(e) => setDeleteAccountConfirm(sanitizeUserText(e.target.value))}
                  maxLength={30}
                  autoComplete="off"
                />
              </div>
              <DialogFooter className="mt-4">
                <Button type="button" variant="outline" onClick={() => setIsDeleteAccountOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={
                    isDeletingAccount ||
                    (deleteAccountMode === "password" ? !deleteAccountPassword.trim() : !deleteAccountOtp.trim()) ||
                    deleteAccountConfirm.trim() !== deleteAccountConfirmPhrase
                  }
                >
                  {isDeletingAccount ? "Deleting..." : "Delete Account"}
                </Button>
              </DialogFooter>
            </form>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
