"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { Spinner } from "@/components/ui/spinner"
import { useToast } from "@/hooks/use-toast"
import { useRateLimitCountdown } from "@/hooks/use-rate-limit-countdown"
import { Mail, RefreshCw } from "lucide-react"
import Image from "next/image"
import { BackgroundCarousel } from "@/components/login/background-carousel"
import { maskEmail } from "@/lib/email-mask"
import { safeSignOut } from "@/lib/auth/logout"

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: Record<string, unknown>) => string
      reset: (widgetId: string) => void
      remove: (widgetId: string) => void
    }
  }
}

const ADMIN_OTP_SENT_STORAGE_KEY = "mentor.adminOtpSentAt"
const ADMIN_OTP_SENT_COOLDOWN_MS = 2 * 60 * 1000

function parseLockedUntil(value: unknown): Date | null {
  if (!value) return null
  if (value instanceof Date) return value
  const parsed = typeof value === "string" ? new Date(value) : null
  return parsed && !isNaN(parsed.getTime()) ? parsed : null
}

function formatLockoutMessage(lockedUntil: Date | null): string {
  if (!lockedUntil) return "Please try again later."
  const ms = Math.max(0, lockedUntil.getTime() - Date.now())
  const minutes = Math.ceil(ms / 60000)
  return minutes > 0
    ? `Too many attempts. Please try again after ${minutes} minute${minutes === 1 ? "" : "s"}.`
    : "Please try again."
}

export default function AdminOTPVerificationPage() {
  const router = useRouter()
  const { data: session, status, update } = useSession()
  const [otp, setOtp] = useState("")
  const [isVerifying, setIsVerifying] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [error, setError] = useState("")
  const [lockedUntil, setLockedUntil] = useState<Date | null>(null)
  const [lockoutSecondsRemaining, setLockoutSecondsRemaining] = useState<number>(0)
  const { toast } = useToast()
  const hasSentInitialOTP = useRef(false)
  const hasAutoVerified = useRef(false)
  const [isVerified, setIsVerified] = useState(false)
  const otpInputContainerRef = useRef<HTMLDivElement | null>(null)
  const isLocked = lockedUntil !== null && Date.now() < lockedUntil.getTime()
  const [showResendTurnstile, setShowResendTurnstile] = useState(false)
  const [resendTurnstileToken, setResendTurnstileToken] = useState<string | null>(null)
  const [isResendTurnstileReady, setIsResendTurnstileReady] = useState(false)
  const resendTurnstileContainerRef = useRef<HTMLDivElement | null>(null)
  const resendTurnstileWidgetIdRef = useRef<string | null>(null)
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const rateLimitCountdown = useRateLimitCountdown()

  const focusOtpInput = useCallback(() => {
    const otpInput = otpInputContainerRef.current?.querySelector("input")
    if (otpInput instanceof HTMLElement) {
      otpInput.focus()
      otpInput.select()
    }
  }, [])

  const handleVerify = useCallback(async () => {
    if (otp.length !== 6) {
      setError("Please enter a 6-digit OTP")
      return
    }

    // Prevent multiple verification attempts
    if (isVerifying) {
      return
    }

    setIsVerifying(true)
    setError("")

    try {
      const response = await fetch("/api/auth/verify-admin-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ otp }),
      })

      const data = await response.json()

      if (!response.ok) {
        const errorMsg = data.error || "Invalid OTP"
        rateLimitCountdown.handleRateLimitFromResponse(data, response.status)
        const parsed = parseLockedUntil(data.lockedUntil)
        if (parsed && (response.status === 429 || response.status === 423)) {
          setLockedUntil(parsed)
          setError(formatLockoutMessage(parsed))
        } else {
          setError(errorMsg)
        }
        setOtp("")
        hasAutoVerified.current = false
        setTimeout(() => focusOtpInput(), 50)
        toast({
          title: "Verification Failed",
          description: errorMsg,
          variant: "destructive",
        })
        setIsVerifying(false)
        return
      }

      try {
        if (typeof window !== "undefined") {
          sessionStorage.removeItem(ADMIN_OTP_SENT_STORAGE_KEY)
          // Mark this browser session as active for auto-logout feature
          sessionStorage.setItem("mentor.adminSessionActive", "1")
        }
      } catch {
        /* ignore */
      }

      // Mark as verified and update session
      setIsVerified(true)

      // Update session to mark OTP as verified
      try {
        await update({ otpVerified: true })
      } catch (updateError) {
        console.error("Failed to update session:", updateError)
      }

      toast({
        title: "Success!",
        description: "OTP verified successfully. Redirecting...",
      })

      // Redirect will happen via useEffect when isVerified changes
    } catch (error) {
      console.error("Error verifying OTP:", error)
      const errorMsg = "An error occurred. Please try again."
      setError(errorMsg)
      setOtp("")
      hasAutoVerified.current = false
      setTimeout(() => focusOtpInput(), 50)
      toast({
        title: "Error",
        description: errorMsg,
        variant: "destructive",
      })
      setIsVerifying(false)
    }
  }, [otp, isVerifying, update, toast])

  const sendOTP = useCallback(async (isResend = false) => {
    if (!session?.user?.email) return

    if (isResend && !showResendTurnstile) {
      setShowResendTurnstile(true)
      return
    }

    if (isResend && turnstileSiteKey && !resendTurnstileToken) {
      toast({
        title: "Verification required",
        description: "Please complete the verification challenge.",
        variant: "destructive",
      })
      return
    }

    setIsResending(true)
    setError("")

    try {
      const response = await fetch("/api/auth/admin-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          isResend,
          turnstileToken: isResend ? resendTurnstileToken : null,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        rateLimitCountdown.handleRateLimitFromResponse(data, response.status)
        const errorMsg = data.error || "Failed to send OTP"
        const parsed = parseLockedUntil(data.lockedUntil)
        if (parsed && (response.status === 429 || response.status === 423)) {
          setLockedUntil(parsed)
          setError(formatLockoutMessage(parsed))
        } else {
          setError(errorMsg)
        }
        toast({
          title: "Error",
          description: errorMsg,
          variant: "destructive",
        })
        if (isResend) {
          setResendTurnstileToken(null)
          if (resendTurnstileWidgetIdRef.current && window.turnstile) {
            window.turnstile.reset(resendTurnstileWidgetIdRef.current)
          }
        }
        return
      }

      try {
        if (typeof window !== "undefined") {
          sessionStorage.setItem(ADMIN_OTP_SENT_STORAGE_KEY, String(Date.now()))
        }
      } catch {
        /* ignore */
      }
      checkAdminOtpStatus()
      toast({
        title: "OTP Sent",
        description: "Please check your email for the verification code",
      })
      if (isResend) {
        setShowResendTurnstile(false)
        setResendTurnstileToken(null)
        if (resendTurnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(resendTurnstileWidgetIdRef.current)
        }
      }
    } catch (error) {
      console.error("Error sending OTP:", error)
      const errorMsg = "Failed to send OTP. Please try again."
      setError(errorMsg)
      toast({
        title: "Error",
        description: errorMsg,
        variant: "destructive",
      })
      if (isResend) {
        setResendTurnstileToken(null)
        if (resendTurnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(resendTurnstileWidgetIdRef.current)
        }
      }
    } finally {
      setIsResending(false)
    }
  }, [session?.user?.email, toast, resendTurnstileToken, showResendTurnstile, turnstileSiteKey, rateLimitCountdown])

  useEffect(() => {
    if (!showResendTurnstile) {
      if (resendTurnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(resendTurnstileWidgetIdRef.current)
        resendTurnstileWidgetIdRef.current = null
      }
      setResendTurnstileToken(null)
      return
    }

    if (typeof window === "undefined") return

    if (window.turnstile) {
      setIsResendTurnstileReady(true)
      return
    }

    const existingScript = document.querySelector("script[data-turnstile]")
    if (existingScript) {
      existingScript.addEventListener("load", () => setIsResendTurnstileReady(true))
      return
    }

    const script = document.createElement("script")
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
    script.async = true
    script.defer = true
    script.setAttribute("data-turnstile", "true")
    script.onload = () => setIsResendTurnstileReady(true)
    document.body.appendChild(script)
  }, [showResendTurnstile])

  useEffect(() => {
    if (!showResendTurnstile) return
    if (!isResendTurnstileReady || !resendTurnstileContainerRef.current || !window.turnstile) return
    if (!turnstileSiteKey) return

    if (resendTurnstileWidgetIdRef.current) {
      window.turnstile.reset(resendTurnstileWidgetIdRef.current)
      setResendTurnstileToken(null)
      return
    }

    const widgetId = window.turnstile.render(resendTurnstileContainerRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => setResendTurnstileToken(token),
      "expired-callback": () => setResendTurnstileToken(null),
      "error-callback": () => setResendTurnstileToken(null),
    })

    resendTurnstileWidgetIdRef.current = widgetId
  }, [showResendTurnstile, isResendTurnstileReady, turnstileSiteKey])

  // Auto-verify when OTP is complete (skip when locked)
  useEffect(() => {
    if (isLocked) return
    if (otp.length === 6 && !isVerifying && !hasAutoVerified.current) {
      hasAutoVerified.current = true
      handleVerify()
    }
    // Reset auto-verify flag if OTP changes (user edits it)
    if (otp.length < 6) {
      hasAutoVerified.current = false
    }
  }, [otp, isVerifying, isLocked, handleVerify])

  // Redirect if not authenticated, not admin, or already verified
  useEffect(() => {
    if (status === "loading") return

    if (!session?.user) {
      router.replace("/")
      return
    }

    const userRole = (session.user as any)?.role
    const otpVerified = (session.user as any)?.otpVerified

    if (userRole !== "admin") {
      router.replace("/dashboard")
      return
    }

    if (otpVerified === true || isVerified) {
      router.replace("/admin/dashboard")
      return
    }
  }, [session, status, router, isVerified])

  const checkAdminOtpStatus = useCallback(async () => {
    if (status !== "authenticated" || !session?.user?.email) return
    try {
      const response = await fetch("/api/auth/admin-otp/status")
      if (response.ok) {
        const data = await response.json()
        // Update rate limit state
        if (data.isRateLimited && data.resetTime) {
          rateLimitCountdown.handleRateLimitFromResponse(data, 429)
        }
        // Update lockout state
        if (data.isLocked && data.lockedUntil) {
          const parsed = parseLockedUntil(data.lockedUntil)
          if (parsed) {
            setLockedUntil(parsed)
          }
        }
      }
    } catch (err) {
      // ignore check failures
    }
  }, [status, session?.user?.email, rateLimitCountdown.handleRateLimitFromResponse])

  // Send OTP on mount - only once, skip if recently sent (prevents resend on back/forward)
  useEffect(() => {
    if (status !== "authenticated" || !session?.user?.email) return

    checkAdminOtpStatus()

    if (hasSentInitialOTP.current) return
    try {
      const sentAt = typeof window !== "undefined" ? sessionStorage.getItem(ADMIN_OTP_SENT_STORAGE_KEY) : null
      const sentAtMs = sentAt ? parseInt(sentAt, 10) : 0
      if (sentAtMs && Date.now() - sentAtMs < ADMIN_OTP_SENT_COOLDOWN_MS) {
        hasSentInitialOTP.current = true
        return
      }
    } catch {
      /* ignore */
    }
    hasSentInitialOTP.current = true
    sendOTP()
  }, [status, session?.user?.email, sendOTP, rateLimitCountdown.handleRateLimitFromResponse])

  // Lockout countdown timer
  useEffect(() => {
    if (!lockedUntil || Date.now() >= lockedUntil.getTime()) {
      setLockoutSecondsRemaining(0)
      setLockedUntil(null)
      return
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((lockedUntil.getTime() - Date.now()) / 1000))
      setLockoutSecondsRemaining(remaining)
      if (remaining <= 0) {
        setLockedUntil(null)
      }
    }
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [lockedUntil])

  // Auto-focus OTP input when page loads
  useEffect(() => {
    if (status === "authenticated" && !isVerifying && !isLocked) {
      // Small delay to ensure DOM is ready
      const timer = setTimeout(() => {
        focusOtpInput()
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [status, isVerifying, isLocked, focusOtpInput])

  // Handle browser back button to safely logout
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      safeSignOut({ redirect: true, callbackUrl: "/" })
    }

    // Push a state so we can detect the back action
    window.history.pushState({ isOnVerifyAdminOtp: true }, "")
    window.addEventListener("popstate", handlePopState)

    return () => window.removeEventListener("popstate", handlePopState)
  }, [])


  // Show loading while checking session or if verified (redirecting)
  if (status === "loading" || isVerified) {
    return (
      <div className="min-h-screen w-screen flex items-center justify-center p-4 relative box-border overflow-hidden bg-black">
        <BackgroundCarousel />
        <div className="w-full max-w-[28rem] flex flex-col items-center relative z-10">
          <div className="bg-card rounded-2xl shadow-2xl p-8 border border-border w-full flex flex-col items-center justify-center gap-4">
            <Spinner className="size-8 text-primary" />
            <p className="text-foreground text-sm font-medium">Verifying and redirecting...</p>
          </div>
        </div>
      </div>
    )
  }

  // Don't render if not authenticated or not admin (redirects handled in useEffect)
  if (!session?.user || (session.user as any)?.role !== "admin") {
    return null
  }

  return (
    <div className="min-h-screen w-screen flex items-center justify-center p-4 relative box-border overflow-hidden bg-black">
      <BackgroundCarousel />
      <Card className="w-full max-w-md relative z-10">
        <CardHeader className="text-center space-y-4">
          <div className="flex justify-center">
            <Image src="/logo.png" alt="MENTOR Logo" width={64} height={64} className="mx-auto" />
          </div>
          <div>
            <CardTitle className="text-2xl">Admin Verification</CardTitle>
            <CardDescription className="mt-2">
              Enter the 6-digit code sent to your email
            </CardDescription>
            {session?.user?.email && (
              <p className="text-sm text-muted-foreground mt-2 flex items-center justify-center gap-2">
                <Mail className="h-4 w-4" />
                {maskEmail(session.user.email)}
              </p>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {error && (
            <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm text-center">
              {error}
            </div>
          )}

          <div className="flex justify-center">
            <div ref={otpInputContainerRef}>
              <InputOTP
                maxLength={6}
                value={otp}
                onChange={setOtp}
                disabled={isVerifying || isLocked}
                autoFocus
              >
                <InputOTPGroup>
                  <InputOTPSlot index={0} />
                  <InputOTPSlot index={1} />
                  <InputOTPSlot index={2} />
                  <InputOTPSlot index={3} />
                  <InputOTPSlot index={4} />
                  <InputOTPSlot index={5} />
                </InputOTPGroup>
              </InputOTP>
            </div>
          </div>

          <Button
            onClick={handleVerify}
            disabled={otp.length !== 6 || isVerifying || isLocked}
            className="w-full"
            size="lg"
          >
            {isVerifying ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Verifying...
              </>
            ) : (
              "Verify"
            )}
          </Button>

          <div className="text-center">
            {isLocked && (
              <p className="text-sm text-muted-foreground mb-2">
                Try again in {lockoutSecondsRemaining > 0 ? `${Math.floor(lockoutSecondsRemaining / 60)}:${(lockoutSecondsRemaining % 60).toString().padStart(2, "0")}` : "..."}
              </p>
            )}
            {rateLimitCountdown.isRateLimited && (
              <p className="text-sm text-muted-foreground mb-2">
                You can request again in {rateLimitCountdown.timerText || "..."}
              </p>
            )}
            <Button
              variant="ghost"
              onClick={() => sendOTP(true)}
              disabled={
                Boolean(
                  isResending ||
                  isLocked ||
                  rateLimitCountdown.isRateLimited ||
                  (showResendTurnstile && turnstileSiteKey && !resendTurnstileToken)
                )
              }
              className="text-sm"
            >
              {isResending ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Sending...
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Resend OTP
                </>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                await safeSignOut({ redirect: true, callbackUrl: "/" })
              }}
              className="mt-2 w-full text-sm"
              disabled={isVerifying || isResending}
            >
              Cancel Verification
            </Button>
          </div>

          {showResendTurnstile && (
            <div className="flex flex-col items-center gap-2">
              {turnstileSiteKey ? (
                <>
                  <div ref={resendTurnstileContainerRef} />
                  {!resendTurnstileToken && (
                    <p className="text-[10px] text-muted-foreground text-center">
                      Please solve the security check to resend code
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-destructive">Verification unavailable. Please try again later.</p>
              )}
            </div>
          )}

          <p className="text-xs text-center text-muted-foreground">
            The code will expire in 10 minutes. Check your spam folder if you don't see the email.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
