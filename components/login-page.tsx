"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import SignUpModal from "./modals/signup-modal"
import ForgotPasswordModal from "./modals/forgot-password-modal"
import { LoginContainer } from "./login/login-container"
import { useAuth } from "@/lib/auth/client"
import { useOtpLockout, parseLockedUntil, formatLockoutMessage } from "@/hooks/use-otp-lockout"
import { Spinner } from "./ui/spinner"
import { getRedirectPath } from "@/lib/auth/redirect-utils"
import { BackgroundCarousel } from "./login/background-carousel"
import { useToast } from "@/hooks/use-toast"
import { useRateLimitCountdown } from "@/hooks/use-rate-limit-countdown"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { maskEmail } from "@/lib/email-mask"

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: Record<string, unknown>) => string
      reset: (widgetId: string) => void
      remove: (widgetId: string) => void
    }
  }
}

export default function LoginPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { signIn, isAuthenticated, isLoading } = useAuth()
  const { toast } = useToast()
  const [showSignUp, setShowSignUp] = useState(false)
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isRedirecting, setIsRedirecting] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [isClientMounted, setIsClientMounted] = useState(false)
  const [showTurnstile, setShowTurnstile] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [isTurnstileUnavailable, setIsTurnstileUnavailable] = useState(false)
  const [turnstileResetKey, setTurnstileResetKey] = useState(0)
  const [linkCancelRedirecting, setLinkCancelRedirecting] = useState(false)
  const [lockoutUntil, setLockoutUntil] = useState<Date | null>(null)
  const [lockoutSeconds, setLockoutSeconds] = useState(0)
  const [failedLoginAttempts, setFailedLoginAttempts] = useState(0)
  const [isLoginOtpOpen, setIsLoginOtpOpen] = useState(false)
  const [loginOtp, setLoginOtp] = useState("")
  const [loginOtpError, setLoginOtpError] = useState("")
  const [isVerifyingLoginOtp, setIsVerifyingLoginOtp] = useState(false)
  const [isResendingLoginOtp, setIsResendingLoginOtp] = useState(false)
  const [showLoginOtpResendTurnstile, setShowLoginOtpResendTurnstile] = useState(false)
  const [loginOtpTurnstileToken, setLoginOtpTurnstileToken] = useState<string | null>(null)
  const [isLoginOtpTurnstileReady, setIsLoginOtpTurnstileReady] = useState(false)
  const loginOtpTurnstileContainerRef = useRef<HTMLDivElement | null>(null)
  const loginOtpTurnstileWidgetIdRef = useRef<string | null>(null)
  const loginOtpInputContainerRef = useRef<HTMLDivElement | null>(null)
  const hasAutoVerifiedLoginOtp = useRef(false)
  const hasFocusedLoginOtp = useRef(false)
  const lockoutCheckTimeoutRef = useRef<number | null>(null)
  const loginOtpLockout = useOtpLockout()
  const loginRateLimitCountdown = useRateLimitCountdown()
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

  const formatCountdown = useCallback((totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${minutes}:${seconds.toString().padStart(2, "0")}`
  }, [])

  const applyLockout = useCallback((payload?: { lockoutSeconds?: number; lockedUntil?: string | null }) => {
    if (!payload) return
    if (payload.lockoutSeconds && payload.lockoutSeconds > 0) {
      setLockoutUntil(new Date(Date.now() + payload.lockoutSeconds * 1000))
      return
    }
    if (payload.lockedUntil) {
      const parsed = new Date(payload.lockedUntil)
      if (!Number.isNaN(parsed.getTime())) {
        setLockoutUntil(parsed)
      }
    }
  }, [])

  const focusLoginOtpInput = useCallback(() => {
    const otpInput = loginOtpInputContainerRef.current?.querySelector("input")
    if (otpInput instanceof HTMLElement) {
      otpInput.focus()
      otpInput.select()
    }
  }, [])

  // Check for verification success or errors from URL params
  useEffect(() => {
    setIsClientMounted(true)
    try {
      const adminAutoLogout = localStorage.getItem("mentor.adminAutoLogout") === "1"
      if (adminAutoLogout) {
        localStorage.removeItem("mentor.adminAutoLogout")
        // Also remove signingOut flag so we don't show "Signing you out..." screen
        localStorage.removeItem("mentor.signingOut")
        // Delay toast so it appears after the page fully renders
        setTimeout(() => {
          toast({
            title: "Session expired",
            description: "You were automatically logged out for security because the browser was closed.",
          })
        }, 300)
      } else {
        const signingOutFlag = localStorage.getItem("mentor.signingOut") === "1"
        setIsSigningOut(signingOutFlag)
        if (signingOutFlag) {
          localStorage.removeItem("mentor.signingOut")
        }
      }
    } catch {
      // ignore storage errors
    }

    const verified = searchParams.get("verified")
    const errorParam = searchParams.get("error")

    if (errorParam) {
      const linkCookie = document.cookie.match(/(?:^|; )mentor_link_google_email=([^;]+)/)
      if (linkCookie) {
        document.cookie = "mentor_link_google_email=; Max-Age=0; Path=/; SameSite=Lax"
        setLinkCancelRedirecting(true)
        router.replace("/settings")
        return
      }
    }

    if (verified === "true") {
      toast({
        title: "Email Verified",
        description: "Email verified successfully! You can now sign in.",
      })
    } else if (errorParam) {
      toast({
        title: "Error",
        description: decodeURIComponent(errorParam),
        variant: "destructive",
      })
    }
  }, [searchParams, toast])

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated && !linkCancelRedirecting) {
      setIsRedirecting(true)
      getRedirectPath().then((path) => {
        router.push(path)
      })
    }
  }, [isAuthenticated, linkCancelRedirecting, router])

  const closeResetModal = () => {
    setShowForgotPassword(false)
    // Focus will be restored by LoginForm's useEffect when showSignUp becomes false
  }

  const completeSignIn = useCallback(async () => {
    const result = await signIn("credentials", {
      email,
      password,
      turnstileToken: showTurnstile ? turnstileToken ?? "" : "",
      redirect: false,
    })

    if (result?.error) {
      toast({
        title: "Login Failed",
        description: "Invalid email or password",
        variant: "destructive",
      })
      setShowTurnstile(true)
      setTurnstileToken(null)
      setTurnstileResetKey((prev) => prev + 1)
      setFailedLoginAttempts((prev) => Math.max(prev, 1))
      setIsSubmitting(false)
      setIsRedirecting(false)
      return
    }

    setShowTurnstile(false)
    setTurnstileToken(null)
    setFailedLoginAttempts(0)
    setIsRedirecting(true)

    setTimeout(async () => {
      const path = await getRedirectPath()
      router.push(path)
    }, 100)
  }, [email, password, showTurnstile, turnstileToken, signIn, router, toast])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (lockoutSeconds > 0) {
      toast({
        title: "Account temporarily locked",
        description: `Try again in ${formatCountdown(lockoutSeconds)}.`,
        variant: "destructive",
      })
      return
    }

    if (isSigningOut) {
      setIsSigningOut(false)
    }

    if (showTurnstile && turnstileSiteKey && !turnstileToken && !isTurnstileUnavailable) {
      toast({
        title: "Verification required",
        description: "Please complete the verification challenge.",
        variant: "destructive",
      })
      return
    }

    if (password.length < 12 || password.length > 20) {
      toast({
        title: "Invalid Password",
        description: "Password must be between 12 and 20 characters.",
        variant: "destructive",
      })
      return
    }

    if (email.length < 5 || email.length > 254) {
      toast({
        title: "Invalid Email",
        description: "Email must be between 5 and 254 characters.",
        variant: "destructive",
      })
      return
    }

    setIsSubmitting(true)

    try {
      const otpResponse = await fetch("/api/auth/login-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          password: password.trim(),
          turnstileToken: showTurnstile ? turnstileToken ?? "" : "",
          isResend: false,
        }),
      })

      const otpData = await otpResponse.json()

      if (!otpResponse.ok) {
        if (otpResponse.status === 423) {
          applyLockout({
            lockoutSeconds: otpData.lockoutSeconds,
            lockedUntil: otpData.lockedUntil,
          })
        }
        if (otpResponse.status === 429) {
          loginRateLimitCountdown.handleRateLimitFromResponse(otpData, otpResponse.status)
        }

        if (typeof otpData.failedAttempts === "number") {
          setFailedLoginAttempts(otpData.failedAttempts)
        }

        toast({
          title: "Login Failed",
          description: otpData.error || "Invalid email or password",
          variant: "destructive",
        })
        setShowTurnstile(true)
        setTurnstileToken(null)
        setTurnstileResetKey((prev) => prev + 1)
        setIsSubmitting(false)
        setIsRedirecting(false)
        return
      }

      if (otpData.otpRequired) {
        setLoginOtp("")
        setLoginOtpError("")
        setShowLoginOtpResendTurnstile(false)
        setLoginOtpTurnstileToken(null)
        setIsLoginOtpOpen(true)
        setLockoutUntil(null)
        setFailedLoginAttempts(0)
        setIsSubmitting(false)
        setIsRedirecting(false) // We are not redirecting to the app yet, we are waiting for OTP
        window.history.pushState({ isLoginOtpOpen: true }, "")
        return
      }

      await completeSignIn()
    } catch (err) {
      // Show generic error - don't expose actual error details
      toast({
        title: "Login Failed",
        description: "Invalid email or password",
        variant: "destructive",
      })
      setIsSubmitting(false)
      setIsRedirecting(false)
      setTurnstileResetKey((prev) => prev + 1)

      // Only log generic message in development
      if (process.env.NODE_ENV === "development") {
        console.error("Login error: Authentication failed")
      }
    }
  }

  const handleGoogleSignIn = async () => {
    // Google OAuth will redirect after account selection
    // Avoid showing signing-in modal before the account is chosen
    await signIn("google", { callbackUrl: "/" })
  }

  // Show loading screen when authenticating or redirecting
  const showLoading = isAuthenticated || isLoading || isRedirecting
  const loadingMessage = !isClientMounted
    ? "Loading..."
    : isSubmitting || isAuthenticated || isRedirecting
      ? "Signing you in..."
      : isSigningOut
        ? "Signing you out..."
        : "Loading..."

  useEffect(() => {
    setTurnstileToken(null)
  }, [email])

  useEffect(() => {
    setLockoutUntil(null)
    setLockoutSeconds(0)
    setFailedLoginAttempts(0)
    setShowTurnstile(false)
    loginRateLimitCountdown.clearRateLimit()
  }, [email, loginRateLimitCountdown.clearRateLimit])

  useEffect(() => {
    if (!email || email.length < 5 || email.length > 254) return

    if (lockoutCheckTimeoutRef.current) {
      window.clearTimeout(lockoutCheckTimeoutRef.current)
    }

    lockoutCheckTimeoutRef.current = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/auth/login-lockout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim() }),
        })

        if (!response.ok) return
        const data = await response.json()
        if (typeof data.failedAttempts === "number") {
          setFailedLoginAttempts(data.failedAttempts)
        }

        if (data.locked) {
          applyLockout({
            lockoutSeconds: data.lockoutSeconds,
            lockedUntil: data.lockedUntil,
          })
        } else {
          if (data.failedAttempts > 0) {
            setShowTurnstile(true)
            setTurnstileResetKey((prev) => prev + 1)
          }
        }

        if (!data.locked && lockoutSeconds > 0) {
          setLockoutUntil(null)
          setLockoutSeconds(0)
        }
      } catch {
        // ignore lockout check failures
      }
    }, 500)

    return () => {
      if (lockoutCheckTimeoutRef.current) {
        window.clearTimeout(lockoutCheckTimeoutRef.current)
      }
    }
  }, [email, applyLockout, lockoutSeconds])

  useEffect(() => {
    if (!showTurnstile) {
      setIsTurnstileUnavailable(false)
    }
  }, [showTurnstile])

  useEffect(() => {
    if (!lockoutUntil) {
      setLockoutSeconds(0)
      return
    }

    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((lockoutUntil.getTime() - Date.now()) / 1000))
      setLockoutSeconds(remaining)
      if (remaining === 0) {
        setLockoutUntil(null)
        if (failedLoginAttempts > 0) {
          setShowTurnstile(true)
          setTurnstileResetKey((prev) => prev + 1)
        }
      }
    }

    updateCountdown()
    const timer = window.setInterval(updateCountdown, 1000)
    return () => window.clearInterval(timer)
  }, [lockoutUntil, failedLoginAttempts])

  const handleTurnstileUnavailable = useCallback(() => {
    setIsTurnstileUnavailable((prev) => {
      if (!prev) {
        toast({
          title: "Verification unavailable",
          description: "The challenge failed to load. You can try again or continue.",
        })
      }
      return true
    })
  }, [toast])

  useEffect(() => {
    if (!isLoginOtpOpen || loginOtpLockout.isLocked) return

    if (loginOtp.length === 6 && !isVerifyingLoginOtp && !hasAutoVerifiedLoginOtp.current) {
      hasAutoVerifiedLoginOtp.current = true
      handleVerifyLoginOtp()
    }

    if (loginOtp.length < 6) {
      hasAutoVerifiedLoginOtp.current = false
    }
  }, [loginOtp, isLoginOtpOpen, isVerifyingLoginOtp, loginOtpLockout.isLocked])

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (isLoginOtpOpen && (!event.state || !event.state.isLoginOtpOpen)) {
        setIsLoginOtpOpen(false)
        setIsSubmitting(false)
      }
    }

    window.addEventListener("popstate", handlePopState)
    return () => window.removeEventListener("popstate", handlePopState)
  }, [isLoginOtpOpen])

  useEffect(() => {
    if (!isLoginOtpOpen) {
      hasFocusedLoginOtp.current = false
      return
    }

    if (hasFocusedLoginOtp.current) return
    hasFocusedLoginOtp.current = true

    const focusTimer = window.setTimeout(() => {
      focusLoginOtpInput()
    }, 50)

    return () => window.clearTimeout(focusTimer)
  }, [isLoginOtpOpen, focusLoginOtpInput])

  const checkLoginOtpStatus = useCallback(async () => {
    if (!isLoginOtpOpen || !email) return
    try {
      const response = await fetch("/api/auth/login-otp/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      })
      if (response.ok) {
        const data = await response.json()
        // Update rate limit state
        if (data.isRateLimited && data.resetTime) {
          loginRateLimitCountdown.handleRateLimitFromResponse(data, 429)
        }
        // Update lockout state
        if (data.isLocked && data.lockedUntil) {
          loginOtpLockout.handleLockoutFromResponse(data, 429)
        }
      }
    } catch (err) {
      // ignore check failures
    }
  }, [isLoginOtpOpen, email, loginRateLimitCountdown.handleRateLimitFromResponse, loginOtpLockout.handleLockoutFromResponse])

  useEffect(() => {
    checkLoginOtpStatus()
  }, [checkLoginOtpStatus])

  useEffect(() => {
    if (!isLoginOtpOpen) {
      setLoginOtpTurnstileToken(null)
      setShowLoginOtpResendTurnstile(false)
      // Do not clear rate limit/lockout here - it should persist until verification succeeds or expires
      if (loginOtpTurnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(loginOtpTurnstileWidgetIdRef.current)
        loginOtpTurnstileWidgetIdRef.current = null
      }
      return
    }

    if (typeof window === "undefined") return

    if (window.turnstile) {
      setIsLoginOtpTurnstileReady(true)
      return
    }

    const existingScript = document.querySelector("script[data-turnstile]")
    if (existingScript) {
      existingScript.addEventListener("load", () => setIsLoginOtpTurnstileReady(true))
      return
    }

    const script = document.createElement("script")
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
    script.async = true
    script.defer = true
    script.setAttribute("data-turnstile", "true")
    script.onload = () => setIsLoginOtpTurnstileReady(true)
    document.body.appendChild(script)
  }, [isLoginOtpOpen, loginOtpLockout.clearLockout])

  useEffect(() => {
    if (!isLoginOtpOpen || !showLoginOtpResendTurnstile) {
      if (loginOtpTurnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(loginOtpTurnstileWidgetIdRef.current)
        loginOtpTurnstileWidgetIdRef.current = null
      }
      return
    }
    if (!isLoginOtpTurnstileReady || !loginOtpTurnstileContainerRef.current || !window.turnstile) return
    if (!turnstileSiteKey) return

    if (loginOtpTurnstileWidgetIdRef.current) {
      window.turnstile.reset(loginOtpTurnstileWidgetIdRef.current)
      setLoginOtpTurnstileToken(null)
      return
    }

    const widgetId = window.turnstile.render(loginOtpTurnstileContainerRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => setLoginOtpTurnstileToken(token),
      "expired-callback": () => setLoginOtpTurnstileToken(null),
      "error-callback": () => setLoginOtpTurnstileToken(null),
    })

    loginOtpTurnstileWidgetIdRef.current = widgetId
  }, [isLoginOtpOpen, showLoginOtpResendTurnstile, isLoginOtpTurnstileReady, turnstileSiteKey])


  const handleVerifyLoginOtp = async () => {
    if (loginOtp.length !== 6) {
      setLoginOtpError("Please enter a 6-digit code.")
      return
    }

    setLoginOtpError("")
    setIsVerifyingLoginOtp(true)

    try {
      const response = await fetch("/api/auth/verify-login-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          otp: loginOtp.trim(),
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        loginOtpLockout.handleLockoutFromResponse(data, response.status)
        loginRateLimitCountdown.handleRateLimitFromResponse(data, response.status)
        const parsed = response.status === 429 ? parseLockedUntil(data.lockedUntil) : null
        setLoginOtpError(parsed ? formatLockoutMessage(parsed) : (data.error || "Verification failed. Please try again."))
        setLoginOtp("")
        hasAutoVerifiedLoginOtp.current = false
        setTimeout(() => focusLoginOtpInput(), 50)
        return
      }

      setIsLoginOtpOpen(false)
      setLoginOtp("")
      setLoginOtpError("")
      await completeSignIn()
      setLockoutUntil(null)
    } catch (error) {
      console.error("Verify login OTP error:", error)
      setLoginOtpError("Failed to verify the code. Please try again.")
      setLoginOtp("")
      hasAutoVerifiedLoginOtp.current = false
      setTimeout(() => focusLoginOtpInput(), 50)
    } finally {
      setIsVerifyingLoginOtp(false)
    }
  }

  const handleResendLoginOtp = async () => {
    if (!showLoginOtpResendTurnstile) {
      setShowLoginOtpResendTurnstile(true)
      return
    }

    if (turnstileSiteKey && !loginOtpTurnstileToken) {
      toast({
        title: "Verification required",
        description: "Please complete the verification challenge.",
        variant: "destructive",
      })
      return
    }

    setIsResendingLoginOtp(true)
    setLoginOtpError("")

    try {
      const response = await fetch("/api/auth/login-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          password: password.trim(),
          turnstileToken: loginOtpTurnstileToken,
          isResend: true,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        loginRateLimitCountdown.handleRateLimitFromResponse(data, response.status)
        loginOtpLockout.handleLockoutFromResponse(data, response.status)
        setLoginOtpError(data.error || "Failed to resend the code.")
        setLoginOtpTurnstileToken(null)
        if (loginOtpTurnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(loginOtpTurnstileWidgetIdRef.current)
        }
        return
      }

      setLoginOtp("")
      hasAutoVerifiedLoginOtp.current = false
      setShowLoginOtpResendTurnstile(false)
      setLoginOtpTurnstileToken(null)
      // Check status again to update the client-side rate limit window/reset time
      checkLoginOtpStatus()
      if (loginOtpTurnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.reset(loginOtpTurnstileWidgetIdRef.current)
      }
      toast({
        title: "Verification sent",
        description: "We sent a new 6-digit code to your email.",
      })
    } catch (error) {
      console.error("Resend login OTP error:", error)
      setLoginOtpError("Failed to resend the code. Please try again.")
      setLoginOtpTurnstileToken(null)
      if (loginOtpTurnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.reset(loginOtpTurnstileWidgetIdRef.current)
      }
    } finally {
      setIsResendingLoginOtp(false)
    }
  }

  return (
    <>
      {showLoading ? (
        <div className="min-h-screen w-screen flex items-center justify-center p-4 relative box-border overflow-hidden bg-black">
          <BackgroundCarousel />
          <div className="w-full max-w-[28rem] flex flex-col items-center relative z-10">
            <div className="bg-card rounded-2xl shadow-2xl p-8 border border-border w-full flex flex-col items-center justify-center gap-4">
              <Spinner className="size-8 text-primary" />
              <p className="text-foreground text-sm font-medium">{loadingMessage}</p>
            </div>
          </div>
        </div>
      ) : (
        <LoginContainer
          email={email}
          password={password}
          isSubmitting={isSubmitting}
          showSignUp={showSignUp}
          showTurnstile={showTurnstile}
          turnstileToken={turnstileToken}
          turnstileResetKey={turnstileResetKey}
          lockoutSeconds={lockoutSeconds}
          rateLimitSeconds={loginRateLimitCountdown.secondsRemaining}
          rateLimitActive={loginRateLimitCountdown.isRateLimited}
          onTurnstileToken={setTurnstileToken}
          onTurnstileUnavailable={handleTurnstileUnavailable}
          onEmailChange={setEmail}
          onPasswordChange={setPassword}
          onLogin={handleLogin}
          onGoogleSignIn={handleGoogleSignIn}
          onShowSignUp={() => setShowSignUp(true)}
          onShowForgotPassword={() => setShowForgotPassword(true)}
        />
      )}
      <SignUpModal isOpen={showSignUp} onClose={() => setShowSignUp(false)} />
      <ForgotPasswordModal isOpen={showForgotPassword} onClose={closeResetModal} />
      {isLoginOtpOpen && (
        <div
          onClick={() => {
            setIsLoginOtpOpen(false)
            if (window.history.state?.isLoginOtpOpen) {
              window.history.back()
            }
          }}
          style={{
            position: "fixed",
            inset: "0",
            background: "rgba(0, 0, 0, 0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 10001,
            padding: "20px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "white",
              padding: "28px",
              borderRadius: "16px",
              maxWidth: "420px",
              width: "100%",
              boxShadow: "0 20px 60px rgba(0, 0, 0, 0.15)",
              border: "1px solid #e5e7eb",
              position: "relative",
            }}
          >
            <button
              onClick={() => {
                setIsLoginOtpOpen(false)
                if (window.history.state?.isLoginOtpOpen) {
                  window.history.back()
                }
              }}
              style={{
                position: "absolute",
                top: "20px",
                right: "20px",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: "4px",
                borderRadius: "4px",
                color: "#6b7280",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              aria-label="Close"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
            <h2 style={{ fontSize: "20px", fontWeight: 600, margin: "0 0 8px 0", color: "#111317" }}>
              Verify your email
            </h2>
            <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 20px 0" }}>
              Enter the 6-digit code we sent to {email ? maskEmail(email) : "your email"}.
            </p>
            {loginOtpError && (
              <div
                style={{
                  marginBottom: "12px",
                  padding: "10px",
                  background: "#fee2e2",
                  border: "1px solid #fecaca",
                  borderRadius: "8px",
                  color: "#991b1b",
                  fontSize: "13px",
                  textAlign: "center",
                }}
              >
                {loginOtpError}
              </div>
            )}
            {loginOtpLockout.isLocked && (
              <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 8px 0", textAlign: "center" }}>
                Try again in {loginOtpLockout.lockoutTimerText || "..."}
              </p>
            )}
            {loginRateLimitCountdown.isRateLimited && (
              <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 8px 0", textAlign: "center" }}>
                You can request again in {loginRateLimitCountdown.timerText || "..."}
              </p>
            )}
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "18px" }}>
              <div ref={loginOtpInputContainerRef}>
                <InputOTP maxLength={6} value={loginOtp} onChange={setLoginOtp} disabled={loginOtpLockout.isLocked}>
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
            {showLoginOtpResendTurnstile && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: "16px", gap: "8px" }}>
                {turnstileSiteKey ? (
                  <>
                    <div ref={loginOtpTurnstileContainerRef} />
                    {!loginOtpTurnstileToken && (
                      <p style={{ fontSize: "12px", color: "#6b7280", margin: 0 }}>
                        Please solve the security check to resend code
                      </p>
                    )}
                  </>
                ) : (
                  <p style={{ fontSize: "12px", color: "#b91c1c", margin: 0 }}>
                    Verification is unavailable. Please contact support.
                  </p>
                )}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <button
                type="button"
                onClick={handleVerifyLoginOtp}
                disabled={isVerifyingLoginOtp || loginOtpLockout.isLocked}
                style={{
                  width: "100%",
                  padding: "12px",
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "white",
                  background: isVerifyingLoginOtp || loginOtpLockout.isLocked ? "#94a3b8" : "#0f9a88",
                  border: "none",
                  borderRadius: "10px",
                  cursor: isVerifyingLoginOtp || loginOtpLockout.isLocked ? "not-allowed" : "pointer",
                }}
              >
                {isVerifyingLoginOtp ? "Verifying..." : "Verify"}
              </button>
              <button
                type="button"
                onClick={handleResendLoginOtp}
                disabled={
                  Boolean(
                    isResendingLoginOtp ||
                    loginOtpLockout.isLocked ||
                    loginRateLimitCountdown.isRateLimited ||
                    (showLoginOtpResendTurnstile && turnstileSiteKey && !loginOtpTurnstileToken)
                  )
                }
                style={{
                  width: "100%",
                  padding: "10px",
                  fontSize: "13px",
                  fontWeight: 600,
                  color:
                    isResendingLoginOtp ||
                      loginOtpLockout.isLocked ||
                      loginRateLimitCountdown.isRateLimited ||
                      (showLoginOtpResendTurnstile && turnstileSiteKey && !loginOtpTurnstileToken)
                      ? "#94a3b8"
                      : "#0f9a88",
                  background: "transparent",
                  border: "1px solid #cbd5f5",
                  borderRadius: "10px",
                  cursor:
                    isResendingLoginOtp ||
                      loginOtpLockout.isLocked ||
                      loginRateLimitCountdown.isRateLimited ||
                      (showLoginOtpResendTurnstile && turnstileSiteKey && !loginOtpTurnstileToken)
                      ? "not-allowed"
                      : "pointer",
                }}
              >
                {isResendingLoginOtp
                  ? "Sending..."
                  : loginRateLimitCountdown.isRateLimited
                    ? `Resend (${loginRateLimitCountdown.timerText || "..."})`
                    : "Resend code"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsLoginOtpOpen(false)
                  if (window.history.state?.isLoginOtpOpen) {
                    window.history.back()
                  }
                }}
                style={{
                  width: "100%",
                  padding: "10px",
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#6b7280",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  marginTop: "8px",
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
