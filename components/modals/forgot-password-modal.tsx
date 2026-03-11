"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import { ArrowLeft, Eye, EyeOff, RefreshCw, Mail } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { sanitizeEmail } from "@/lib/email-security"
import { sanitizePassword } from "@/lib/password-security"
import { useOtpLockout, parseLockedUntil, formatLockoutMessage } from "@/hooks/use-otp-lockout"
import { useRateLimitCountdown } from "@/hooks/use-rate-limit-countdown"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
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

interface ForgotPasswordModalProps {
  isOpen: boolean
  onClose: () => void
}

type Step = "email" | "otp" | "confirmation" | "password"

export default function ForgotPasswordModal({ isOpen, onClose }: ForgotPasswordModalProps) {
  const { toast } = useToast()
  const [step, setStep] = useState<Step>("email")
  const [email, setEmail] = useState("")
  const [otp, setOtp] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [hasExistingPassword, setHasExistingPassword] = useState<boolean | null>(null)
  const [hasGoogleProvider, setHasGoogleProvider] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [isTurnstileReady, setIsTurnstileReady] = useState(false)
  
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const confirmPasswordRef = useRef<HTMLInputElement>(null)
  const hasAutoVerifiedOTP = useRef(false)
  const otpInputContainerRef = useRef<HTMLDivElement | null>(null)
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null)
  const otpLockout = useOtpLockout()
  const turnstileWidgetIdRef = useRef<string | null>(null)
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const rateLimitCountdown = useRateLimitCountdown()

  const focusOtpInput = () => {
    const otpInput = otpInputContainerRef.current?.querySelector("input")
    if (otpInput) {
      otpInput.focus()
      otpInput.select()
    }
  }

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setStep("email")
      setEmail("")
      setOtp("")
      setPassword("")
      setConfirmPassword("")
      setShowPassword(false)
      setShowConfirmPassword(false)
      setError("")
      setIsSubmitting(false)
      setIsResending(false)
      setHasExistingPassword(null)
      setHasGoogleProvider(false)
      setTurnstileToken(null)
      setIsTurnstileReady(false)
      otpLockout.clearLockout()
      rateLimitCountdown.clearRateLimit()
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current)
        turnstileWidgetIdRef.current = null
      }
      hasAutoVerifiedOTP.current = false
    }
  }, [isOpen, otpLockout.clearLockout, rateLimitCountdown.clearRateLimit])

  useEffect(() => {
    if (typeof window === "undefined") return

    if (window.turnstile) {
      setIsTurnstileReady(true)
      return
    }

    const existingScript = document.querySelector("script[data-turnstile]")
    if (existingScript) {
      existingScript.addEventListener("load", () => setIsTurnstileReady(true))
      return
    }

    const script = document.createElement("script")
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
    script.async = true
    script.defer = true
    script.setAttribute("data-turnstile", "true")
    script.onload = () => setIsTurnstileReady(true)
    document.body.appendChild(script)
  }, [])

  useEffect(() => {
    if (!isOpen || (step !== "email" && step !== "otp")) return
    if (!isTurnstileReady || !turnstileContainerRef.current || !window.turnstile) return
    if (turnstileWidgetIdRef.current) return
    if (!turnstileSiteKey) return

    const widgetId = window.turnstile.render(turnstileContainerRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => setTurnstileToken(token),
      "expired-callback": () => setTurnstileToken(null),
      "error-callback": () => setTurnstileToken(null),
    })

    turnstileWidgetIdRef.current = widgetId
  }, [isOpen, step, isTurnstileReady, turnstileSiteKey])


  // Focus appropriate input when step changes
  useEffect(() => {
    if (!isOpen) return

    if (step === "email" && emailRef.current) {
      const t = setTimeout(() => emailRef.current?.focus(), 50)
      return () => clearTimeout(t)
    } else if (step === "password" && passwordRef.current) {
      const t = setTimeout(() => passwordRef.current?.focus(), 50)
      return () => clearTimeout(t)
    } else if (step === "otp") {
      const t = setTimeout(() => focusOtpInput(), 50)
      return () => clearTimeout(t)
    }
  }, [step, isOpen])

  // Auto-verify OTP when it reaches 6 digits (skip when locked)
  useEffect(() => {
    if (step !== "otp" || otpLockout.isLocked) return
    if (otp.length === 6 && !isSubmitting && !hasAutoVerifiedOTP.current) {
      hasAutoVerifiedOTP.current = true
      handleOTPSubmit()
    }
    if (otp.length < 6) {
      hasAutoVerifiedOTP.current = false
    }
  }, [otp, step, isSubmitting, otpLockout.isLocked])

  // Step 1: Email Entry
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")

    if (email.length < 5) {
      setError("Please enter a valid email (at least 5 characters).")
      emailRef.current?.focus()
      return
    }

    if (turnstileSiteKey && !turnstileToken) {
      setError("Please complete the verification challenge.")
      return
    }

    setIsSubmitting(true)

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), turnstileToken }),
      })

      const data = await response.json()

      if (!response.ok) {
        rateLimitCountdown.handleRateLimitFromResponse(data, response.status)
        setError(data.error || "Failed to send verification code")
        toast({ title: "Error", description: data.error || "Failed to send verification code", variant: "destructive" })
        setTurnstileToken(null)
        if (turnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetIdRef.current)
        }
        setIsSubmitting(false)
        return
      }

      rateLimitCountdown.clearRateLimit()
      // Always proceed to OTP screen (generic success)
      setTurnstileToken(null)
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.reset(turnstileWidgetIdRef.current)
      }
      setStep("otp")
      toast({ title: "Verification Sent", description: "If an account exists with this email, a verification code has been sent." })
    } catch (error) {
      console.error("Forgot password error:", error)
      setError("An unexpected error occurred. Please try again.")
      toast({ title: "Error", description: "An unexpected error occurred. Please try again.", variant: "destructive" })
      setTurnstileToken(null)
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.reset(turnstileWidgetIdRef.current)
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  // Step 2: OTP Verification
  const handleOTPSubmit = async () => {
    if (otp.length !== 6) {
      setError("Please enter a 6-digit verification code")
      return
    }

    setError("")
    setIsSubmitting(true)

    try {
      const response = await fetch("/api/auth/verify-forgot-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), otp }),
      })

      const data = await response.json()

      if (!response.ok) {
        otpLockout.handleLockoutFromResponse(data, response.status)
        const parsed = response.status === 429 ? parseLockedUntil(data.lockedUntil) : null
        setError(parsed ? formatLockoutMessage(parsed) : "Verification failed. Please check your code and try again.")
        toast({
          title: "Verification Failed",
          description: parsed ? formatLockoutMessage(parsed) : "Please check your code and try again.",
          variant: "destructive",
        })
        setOtp("")
        hasAutoVerifiedOTP.current = false
        setTimeout(() => focusOtpInput(), 50)
        setIsSubmitting(false)
        return
      }

      // OTP verified - store password state and show confirmation
      setHasExistingPassword(data.hasPassword)
      setHasGoogleProvider(Boolean(data.hasGoogleProvider))
      setStep("confirmation")
      toast({ title: "Verified", description: "Verification successful. Continue to reset your password." })
    } catch (error) {
      console.error("OTP verification error:", error)
      setError("Failed to verify code. Please try again.")
      toast({ title: "Error", description: "Failed to verify code. Please try again.", variant: "destructive" })
      setOtp("")
      hasAutoVerifiedOTP.current = false
      setTimeout(() => focusOtpInput(), 50)
      setIsSubmitting(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  // Resend OTP
  const handleResendOTP = async () => {
    if (!email) return

    if (turnstileSiteKey && !turnstileToken) {
      setError("Please complete the verification challenge.")
      return
    }

    setIsResending(true)
    setError("")
    setOtp("")
    hasAutoVerifiedOTP.current = false
    setTimeout(() => focusOtpInput(), 50)

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), turnstileToken }),
      })

      const data = await response.json()

      if (!response.ok) {
        rateLimitCountdown.handleRateLimitFromResponse(data, response.status)
        setError(data.error || "Failed to send verification code")
        toast({ title: "Error", description: data.error || "Failed to send verification code", variant: "destructive" })
        setTurnstileToken(null)
        if (turnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetIdRef.current)
        }
        setIsResending(false)
        return
      }

      rateLimitCountdown.clearRateLimit()
      setTurnstileToken(null)
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.reset(turnstileWidgetIdRef.current)
      }

      // OTP resent successfully - no error message needed (generic success)
      toast({ title: "Sent", description: "Verification code resent." })
    } catch (error) {
      console.error("Resend OTP error:", error)
      setError("Failed to resend code. Please try again.")
      toast({ title: "Error", description: "Failed to resend code. Please try again.", variant: "destructive" })
      setTurnstileToken(null)
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.reset(turnstileWidgetIdRef.current)
      }
    } finally {
      setIsResending(false)
    }
  }

  // Step 5: Password Creation/Change
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")

    if (password.length < 12 || password.length > 20) {
      setError("Password must be between 12 and 20 characters")
      passwordRef.current?.focus()
      return
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match")
      confirmPasswordRef.current?.focus()
      return
    }

    setIsSubmitting(true)

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password: password.trim(),
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        setError(data.error || "Failed to reset password")
        toast({ title: "Error", description: data.error || "Failed to reset password", variant: "destructive" })
        setIsSubmitting(false)
        return
      }

      // Success - show success message and close after delay
      setError("")
      // show toast with server message when available
      toast({ title: data?.message || "Password updated", description: "Your password has been updated successfully." })
      // Show success briefly before closing
      setTimeout(() => {
        onClose()
      }, 2000)
    } catch (error) {
      console.error("Password reset error:", error)
      setError("Failed to reset password. Please try again.")
      toast({ title: "Error", description: "Failed to reset password. Please try again.", variant: "destructive" })
      setIsSubmitting(false)
    }
  }

  if (!isOpen) return null

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: "0",
        background: "rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
        zIndex: 50,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--color-card)",
          borderRadius: "1rem",
          boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
          padding: "2rem",
          border: "1px solid var(--color-border)",
          width: "100%",
          maxWidth: "36rem",
          position: "relative",
        }}
      >
        {step !== "otp" && (
          <h2 style={{ fontSize: "1.5rem", fontWeight: "bold", color: "var(--color-foreground)", marginBottom: "1rem" }}>
            {step === "email" && "Reset Password"}
            {step === "confirmation" && "Confirm Password Reset"}
            {step === "password" && "Create New Password"}
          </h2>
        )}

        {step !== "otp" && error && (
          <div
            style={{
              width: "100%",
              padding: "0.75rem",
              marginBottom: "1rem",
              background: "rgba(239, 68, 68, 0.1)",
              border: "1px solid rgba(239, 68, 68, 0.3)",
              borderRadius: "0.5rem",
              color: "var(--color-destructive)",
              fontSize: "0.875rem",
              textAlign: "center",
            }}
            role="alert"
          >
            {error}
          </div>
        )}

        {/* Step 1: Email Entry */}
        {step === "email" && (
          <form onSubmit={handleEmailSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <p style={{ fontSize: "0.875rem", color: "var(--color-muted-foreground)", marginBottom: "1.5rem" }}>
              Enter your email address to receive a verification code.
            </p>

            <div>
              <label
                htmlFor="resetEmail"
                style={{
                  display: "block",
                  fontSize: "0.875rem",
                  fontWeight: "500",
                  color: "var(--color-foreground)",
                  marginBottom: "0.5rem",
                }}
              >
                Email Address
              </label>
              <div style={{ position: "relative" }}>
                <svg
                  style={{
                    position: "absolute",
                    left: "0.75rem",
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--color-muted-foreground)",
                    width: "18px",
                    height: "18px",
                  }}
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points="22,6 12,13 2,6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <input
                  id="resetEmail"
                  ref={emailRef}
                  type="email"
                  value={email}
                  onChange={(e) => {
                    const sanitized = sanitizeEmail(e.target.value)
                    setEmail(sanitized)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Spacebar") {
                      e.preventDefault()
                      return false
                    }
                  }}
                  placeholder="Enter your email"
                  required
                  minLength={5}
                  maxLength={254}
                  title="Enter your email (max 254 chars)"
                  autoComplete="email"
                  style={{
                    width: "100%",
                    paddingLeft: "2.5rem",
                    paddingRight: "1rem",
                    paddingTop: "0.625rem",
                    paddingBottom: "0.625rem",
                    borderRadius: "0.5rem",
                    border: "1px solid var(--color-input)",
                    background: "var(--color-background)",
                    color: "var(--color-foreground)",
                    outline: "none",
                    transition: "all 0.2s",
                  }}
                  onFocus={(e) => (e.currentTarget.style.boxShadow = "0 0 0 2px rgba(59, 130, 246, 0.1)")}
                  onBlur={(e) => (e.currentTarget.style.boxShadow = "none")}
                />
              </div>
            </div>

            <div style={{ marginTop: "1rem" }}>
              {turnstileSiteKey ? (
                <div ref={turnstileContainerRef} />
              ) : (
                <p style={{ fontSize: "12px", color: "#b91c1c" }}>
                  Verification is unavailable. Please contact support.
                </p>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", marginTop: "1.5rem" }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  paddingTop: "0.625rem",
                  paddingBottom: "0.625rem",
                  paddingLeft: "1rem",
                  paddingRight: "1rem",
                  borderRadius: "0.5rem",
                  border: "none",
                  background: "transparent",
                  color: "var(--color-muted-foreground)",
                  fontWeight: "500",
                  fontSize: "0.875rem",
                  cursor: "pointer",
                  transition: "all 0.2s",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = "var(--color-foreground)"
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = "var(--color-muted-foreground)"
                }}
              >
                <ArrowLeft size={16} />
                Back to Sign In
              </button>
              {rateLimitCountdown.isRateLimited && rateLimitCountdown.timerText && (
                <p className="text-sm text-muted-foreground text-center">
                  You can request again in {rateLimitCountdown.timerText}
                </p>
              )}
              <button
                type="submit"
                disabled={isSubmitting || rateLimitCountdown.isRateLimited || (turnstileSiteKey && !turnstileToken)}
                style={{
                  background: isSubmitting || rateLimitCountdown.isRateLimited || (turnstileSiteKey && !turnstileToken) ? "var(--color-muted)" : "var(--color-primary)",
                  color: "var(--color-primary-foreground)",
                  fontWeight: "600",
                  fontSize: "0.875rem",
                  paddingTop: "0.625rem",
                  paddingBottom: "0.625rem",
                  paddingLeft: "1.5rem",
                  paddingRight: "1.5rem",
                  borderRadius: "0.5rem",
                  border: "none",
                  cursor: isSubmitting || rateLimitCountdown.isRateLimited || (turnstileSiteKey && !turnstileToken) ? "not-allowed" : "pointer",
                  transition: "all 0.2s",
                  opacity: isSubmitting || rateLimitCountdown.isRateLimited || (turnstileSiteKey && !turnstileToken) ? 0.7 : 1,
                }}
              >
                {isSubmitting ? "Sending..." : "Send Code"}
              </button>
            </div>
          </form>
        )}

        {/* Step 2: OTP Verification */}
        {step === "otp" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <CardHeader className="text-center space-y-4" style={{ padding: 0, marginBottom: "1rem" }}>
              <div>
                <CardTitle className="text-2xl" style={{ marginBottom: "0.5rem", textAlign: "center" }}>
                  Password Reset Verification
                </CardTitle>
                <CardDescription className="mt-2" style={{ textAlign: "center" }}>
                  Enter the 6-digit code sent to your email
                </CardDescription>
                {email && (
                  <p className="text-sm text-muted-foreground mt-2 flex items-center justify-center gap-2" style={{ marginTop: "0.5rem", display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem", fontSize: "0.875rem", color: "var(--color-muted-foreground)" }}>
                    <Mail className="h-4 w-4" />
                    {maskEmail(email)}
                  </p>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-6" style={{ padding: 0 }}>
              {error && (
                <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-destructive text-sm text-center" style={{ padding: "0.75rem", background: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.3)", borderRadius: "0.5rem", color: "var(--color-destructive)", fontSize: "0.875rem", textAlign: "center" }}>
                  {error}
                </div>
              )}

              <div className="flex justify-center" style={{ display: "flex", justifyContent: "center" }}>
                <div className="relative" ref={otpInputContainerRef}>
                  <InputOTP
                    maxLength={6}
                    value={otp}
                    onChange={setOtp}
                    disabled={otpLockout.isLocked}
                    autoFocus
                    inputMode="numeric"
                    autoComplete="one-time-code"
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
                  {isSubmitting && (
                    <div className="absolute inset-0 bg-background/50 flex items-center justify-center rounded-md">
                      <Spinner className="h-4 w-4" />
                    </div>
                  )}
                </div>
              </div>

              {otpLockout.isLocked && otpLockout.lockoutTimerText && (
                <p className="text-sm text-muted-foreground text-center mb-2">
                  Try again in {otpLockout.lockoutTimerText}
                </p>
              )}
              <Button
                onClick={handleOTPSubmit}
                disabled={otp.length !== 6 || isSubmitting || otpLockout.isLocked}
                className="w-full"
                size="lg"
                style={{ width: "100%" }}
              >
                {isSubmitting ? (
                  <>
                    <Spinner className="mr-2 h-4 w-4" />
                    Verifying...
                  </>
                ) : (
                  "Verify"
                )}
              </Button>

              <div className="text-center" style={{ textAlign: "center" }}>
                {rateLimitCountdown.isRateLimited && rateLimitCountdown.timerText && (
                  <p className="text-sm text-muted-foreground mb-2">
                    You can request again in {rateLimitCountdown.timerText}
                  </p>
                )}
                <div style={{ marginBottom: "0.75rem" }}>
                  {turnstileSiteKey ? (
                    <div ref={turnstileContainerRef} />
                  ) : (
                    <p style={{ fontSize: "12px", color: "#b91c1c" }}>
                      Verification is unavailable. Please contact support.
                    </p>
                  )}
                </div>
                <Button
                  variant="ghost"
                  onClick={handleResendOTP}
                  disabled={isResending || otpLockout.isLocked || rateLimitCountdown.isRateLimited || (turnstileSiteKey && !turnstileToken)}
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
              </div>

              <p className="text-xs text-center text-muted-foreground" style={{ fontSize: "0.75rem", textAlign: "center", color: "var(--color-muted-foreground)" }}>
                The code will expire in 10 minutes. Check your spam folder if you don't see the email.
              </p>

              <div style={{ display: "flex", justifyContent: "center", marginTop: "1rem" }}>
                <Button
                  variant="ghost"
                  onClick={() => setStep("email")}
                  disabled={isSubmitting}
                  className="text-sm"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to Email
                </Button>
              </div>
            </CardContent>
          </div>
        )}

        {/* Step 2.5: Confirmation */}
        {step === "confirmation" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div style={{ textAlign: "center", marginBottom: "1rem" }}>
              <div style={{ 
                width: "4rem", 
                height: "4rem", 
                background: "rgba(34, 197, 94, 0.1)", 
                borderRadius: "50%", 
                display: "flex", 
                alignItems: "center", 
                justifyContent: "center", 
                margin: "0 auto 1rem" 
              }}>
                <svg 
                  style={{ width: "2rem", height: "2rem", color: "#22c55e" }} 
                  viewBox="0 0 24 24" 
                  fill="none" 
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path 
                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" 
                    stroke="currentColor" 
                    strokeWidth="2" 
                    strokeLinecap="round" 
                    strokeLinejoin="round" 
                  />
                </svg>
              </div>
              <h3 style={{ fontSize: "1.25rem", fontWeight: "600", color: "var(--color-foreground)", marginBottom: "0.5rem" }}>
                Verification Successful
              </h3>
              <p style={{ fontSize: "0.875rem", color: "var(--color-muted-foreground)" }}>
                Your verification code has been confirmed.
              </p>
            </div>

            <div style={{ 
              background: "var(--color-muted)", 
              padding: "1.5rem", 
              borderRadius: "0.5rem", 
              border: "1px solid var(--color-border)" 
            }}>
              <h4 style={{ fontSize: "1rem", fontWeight: "600", color: "var(--color-foreground)", marginBottom: "0.5rem" }}>
                {hasExistingPassword ? "Change Your Password" : "Create Your Password"}
              </h4>
              <p style={{ fontSize: "0.875rem", color: "var(--color-muted-foreground)", marginBottom: "1rem" }}>
                {hasExistingPassword 
                  ? "You currently have a password set for your account. Proceeding will allow you to change it to a new one."
                  : hasGoogleProvider
                    ? "Your account is linked to Google and currently has no password. Proceeding will allow you to create one and enable email and password sign-in."
                    : "It appears you don't have a password set for your account yet. Proceeding will allow you to create one."
                }
              </p>
              <div style={{ background: "var(--color-background)", padding: "1rem", borderRadius: "0.375rem", border: "1px solid var(--color-border)" }}>
                <p style={{ fontSize: "0.875rem", color: "var(--color-foreground)", margin: 0 }}>
                  <strong>What happens next:</strong>
                </p>
                <ul style={{ fontSize: "0.875rem", color: "var(--color-muted-foreground)", margin: "0.5rem 0 0 1.5rem", padding: 0 }}>
                  <li>You'll be asked to enter a new password</li>
                  <li>The new password must be 12-20 characters long</li>
                  <li>Make sure to choose a strong, memorable password</li>
                  {hasGoogleProvider && !hasExistingPassword && <li>Email and password sign-in will be enabled</li>}
                  {hasExistingPassword && <li>Your old password will be replaced</li>}
                </ul>
              </div>
            </div>

            <div style={{ display: "flex", gap: "0.75rem", marginTop: "1rem" }}>
              <Button
                onClick={() => setStep("otp")}
                variant="outline"
                className="flex-1"
                style={{ flex: 1 }}
              >
                Back
              </Button>
              <Button
                onClick={() => setStep("password")}
                className="flex-1"
                style={{ flex: 1 }}
              >
                {hasExistingPassword ? "Change Password" : "Create Password"}
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Password Creation/Change */}
        {step === "password" && (
          <form onSubmit={handlePasswordSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <p style={{ fontSize: "0.875rem", color: "var(--color-muted-foreground)", marginBottom: "1rem" }}>
              {hasExistingPassword 
                ? "Enter your new password. It must be between 12 and 20 characters. This will replace your existing password."
                : hasGoogleProvider
                  ? "Create your new password. It must be between 12 and 20 characters. This will enable email and password sign-in for your Google-linked account."
                  : "Create your new password. It must be between 12 and 20 characters."
              }
            </p>

            <div>
              <label
                htmlFor="newPassword"
                style={{
                  display: "block",
                  fontSize: "0.875rem",
                  fontWeight: "500",
                  color: "var(--color-foreground)",
                  marginBottom: "0.5rem",
                }}
              >
                New Password
              </label>
              <div style={{ position: "relative" }}>
                <input
                  id="newPassword"
                  ref={passwordRef}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    const sanitized = sanitizePassword(e.target.value)
                    setPassword(sanitized)
                  }}
                  placeholder="Enter password (12-20 characters)"
                  required
                  minLength={12}
                  maxLength={20}
                  style={{
                    width: "100%",
                    paddingLeft: "1rem",
                    paddingRight: "2.5rem",
                    paddingTop: "0.625rem",
                    paddingBottom: "0.625rem",
                    borderRadius: "0.5rem",
                    border: "1px solid var(--color-input)",
                    background: "var(--color-background)",
                    color: "var(--color-foreground)",
                    outline: "none",
                  }}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: "absolute",
                    right: "0.75rem",
                    top: "50%",
                    transform: "translateY(-50%)",
                    border: "none",
                    background: "transparent",
                    color: "var(--color-muted-foreground)",
                    cursor: "pointer",
                    padding: "0.25rem",
                  }}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                style={{
                  display: "block",
                  fontSize: "0.875rem",
                  fontWeight: "500",
                  color: "var(--color-foreground)",
                  marginBottom: "0.5rem",
                }}
              >
                Confirm Password
              </label>
              <div style={{ position: "relative" }}>
                <input
                  id="confirmPassword"
                  ref={confirmPasswordRef}
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => {
                    const sanitized = sanitizePassword(e.target.value)
                    setConfirmPassword(sanitized)
                  }}
                  placeholder="Confirm password"
                  required
                  minLength={12}
                  maxLength={20}
                  style={{
                    width: "100%",
                    paddingLeft: "1rem",
                    paddingRight: "2.5rem",
                    paddingTop: "0.625rem",
                    paddingBottom: "0.625rem",
                    borderRadius: "0.5rem",
                    border: "1px solid var(--color-input)",
                    background: "var(--color-background)",
                    color: "var(--color-foreground)",
                    outline: "none",
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  style={{
                    position: "absolute",
                    right: "0.75rem",
                    top: "50%",
                    transform: "translateY(-50%)",
                    border: "none",
                    background: "transparent",
                    color: "var(--color-muted-foreground)",
                    cursor: "pointer",
                    padding: "0.25rem",
                  }}
                >
                  {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem", marginTop: "1.5rem" }}>
              <button
                type="button"
                onClick={() => setStep("otp")}
                disabled={isSubmitting}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  paddingTop: "0.625rem",
                  paddingBottom: "0.625rem",
                  paddingLeft: "1rem",
                  paddingRight: "1rem",
                  borderRadius: "0.5rem",
                  border: "none",
                  background: "transparent",
                  color: "var(--color-muted-foreground)",
                  fontWeight: "500",
                  fontSize: "0.875rem",
                  cursor: isSubmitting ? "not-allowed" : "pointer",
                }}
              >
                <ArrowLeft size={16} />
                Back
              </button>
              <button
                type="submit"
                disabled={isSubmitting || password.length < 12 || password !== confirmPassword}
                style={{
                  background: isSubmitting || password.length < 12 || password !== confirmPassword ? "var(--color-muted)" : "var(--color-primary)",
                  color: "var(--color-primary-foreground)",
                  fontWeight: "600",
                  fontSize: "0.875rem",
                  paddingTop: "0.625rem",
                  paddingBottom: "0.625rem",
                  paddingLeft: "1.5rem",
                  paddingRight: "1.5rem",
                  borderRadius: "0.5rem",
                  border: "none",
                  cursor: isSubmitting || password.length < 12 || password !== confirmPassword ? "not-allowed" : "pointer",
                  opacity: isSubmitting || password.length < 12 || password !== confirmPassword ? 0.7 : 1,
                }}
              >
                {isSubmitting ? "Processing..." : "Reset Password"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
