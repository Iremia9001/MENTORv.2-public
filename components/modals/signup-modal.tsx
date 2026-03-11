"use client"

import type React from "react"

import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Upload, Check, Clock, Eye, EyeOff, ArrowLeft } from "lucide-react"
import { sanitizePassword } from "@/lib/password-security"
import { sanitizeEmail } from "@/lib/email-security"
import { signIn } from "next-auth/react"
import { verifyImage } from "@/lib/image-verification"
import { useToast } from "@/hooks/use-toast"
import { useOtpLockout, parseLockedUntil, formatLockoutMessage } from "@/hooks/use-otp-lockout"
import { useRateLimitCountdown } from "@/hooks/use-rate-limit-countdown"
import { TermsOfServiceContent } from "@/components/terms-of-service-content"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { getRedirectPath } from "@/lib/auth/redirect-utils"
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

interface SignUpModalProps {
  isOpen: boolean
  onClose: () => void
}

export default function SignUpModal({ isOpen, onClose }: SignUpModalProps) {
  const { toast } = useToast()
  const router = useRouter()
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [uploadedImage, setUploadedImage] = useState<string | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [currentStep, setCurrentStep] = useState(1)
  const [dragActive, setDragActive] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [tosScrolled, setTosScrolled] = useState(false)
  const [tosAccepted, setTosAccepted] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isCheckingEmail, setIsCheckingEmail] = useState(false)
  const [otp, setOtp] = useState("")
  const [otpError, setOtpError] = useState("")
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false)
  const [isResendingOtp, setIsResendingOtp] = useState(false)
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false)
  const [isOtpVerified, setIsOtpVerified] = useState(false)
  const [isFinalizingSignup, setIsFinalizingSignup] = useState(false)
  const [isSkipConfirmOpen, setIsSkipConfirmOpen] = useState(false)
  const [hasCreatedAccount, setHasCreatedAccount] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [signupOtpTurnstileToken, setSignupOtpTurnstileToken] = useState<string | null>(null)
  const [otpTurnstileToken, setOtpTurnstileToken] = useState<string | null>(null)
  const [isTurnstileReady, setIsTurnstileReady] = useState(false)
  const [honeypot, setHoneypot] = useState("")
  const [signupError, setSignupError] = useState("")
  const [signupSuccess, setSignupSuccess] = useState(false)
  const [isVerifyingImage, setIsVerifyingImage] = useState(false)
  const [isSavingImage, setIsSavingImage] = useState(false)
  const [showOtpResendTurnstile, setShowOtpResendTurnstile] = useState(false)
  const [pendingRedirectPath, setPendingRedirectPath] = useState<string | null>(null)
  const [pendingAutoSignIn, setPendingAutoSignIn] = useState(false)
  const [isEmailChecked, setIsEmailChecked] = useState(false)

  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const confirmPasswordRef = useRef<HTMLInputElement>(null)
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null)
  const turnstileWidgetIdRef = useRef<string | null>(null)
  const signupOtpTurnstileContainerRef = useRef<HTMLDivElement | null>(null)
  const signupOtpTurnstileWidgetIdRef = useRef<string | null>(null)
  const otpTurnstileContainerRef = useRef<HTMLDivElement | null>(null)
  const otpTurnstileWidgetIdRef = useRef<string | null>(null)
  const otpInputContainerRef = useRef<HTMLDivElement | null>(null)
  const hasAutoVerifiedOtp = useRef(false)
  const hasFocusedOtp = useRef(false)
  const hasAutoSentOtp = useRef(false)
  const otpLockout = useOtpLockout()
  const signupRateLimitCountdown = useRateLimitCountdown()

  const focusOtpInput = useCallback(() => {
    const otpInput = otpInputContainerRef.current?.querySelector("input")
    if (otpInput) {
      otpInput.focus()
      otpInput.select()
    }
  }, [])

  // Optimized password sanitization - only remove non-ASCII on keystroke, defer SQL checks
  const sanitizePasswordFast = useCallback((input: string): string => {
    // Fast path: only remove non-ASCII characters on each keystroke
    // SQL pattern checks are expensive and can be done on blur/submit
    return input.replace(/[^\x20-\x7E]/g, "")
  }, [])

  // Debounced handler for password input
  const passwordChangeTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const handlePasswordChange = useCallback((value: string) => {
    // Clear previous timeout
    if (passwordChangeTimeoutRef.current) {
      clearTimeout(passwordChangeTimeoutRef.current)
    }

    // Immediately update with fast sanitization
    const sanitized = sanitizePasswordFast(value)
    setPassword(sanitized)

    // Full sanitization on blur or after 500ms of no typing
    passwordChangeTimeoutRef.current = setTimeout(() => {
      const fullySanitized = sanitizePassword(value)
      if (fullySanitized !== sanitized) {
        setPassword(fullySanitized)
      }
    }, 500)
  }, [sanitizePasswordFast, sanitizePassword])

  // Debounced handler for confirm password input
  const confirmPasswordChangeTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const handleConfirmPasswordChange = useCallback((value: string) => {
    if (confirmPasswordChangeTimeoutRef.current) {
      clearTimeout(confirmPasswordChangeTimeoutRef.current)
    }

    const sanitized = sanitizePasswordFast(value)
    setConfirmPassword(sanitized)

    confirmPasswordChangeTimeoutRef.current = setTimeout(() => {
      const fullySanitized = sanitizePassword(value)
      if (fullySanitized !== sanitized) {
        setConfirmPassword(fullySanitized)
      }
    }, 500)
  }, [sanitizePasswordFast, sanitizePassword])

  // Cleanup timeouts on unmount
  useEffect(() => {
    return () => {
      if (passwordChangeTimeoutRef.current) {
        clearTimeout(passwordChangeTimeoutRef.current)
      }
      if (confirmPasswordChangeTimeoutRef.current) {
        clearTimeout(confirmPasswordChangeTimeoutRef.current)
      }
    }
  }, [])

  // Focus current step's primary input
  useEffect(() => {
    if (!isOpen) return

    if (currentStep === 1) {
      if (emailRef.current) {
        emailRef.current.focus()
        emailRef.current.select()
      }
    } else if (currentStep === 2) {
      if (passwordRef.current) {
        passwordRef.current.focus()
        passwordRef.current.select()
      }
    }
  }, [currentStep, isOpen])

  useEffect(() => {
    if (!isOtpModalOpen || otpLockout.isLocked) return
    if (otp.length === 6 && !isVerifyingOtp && !hasAutoVerifiedOtp.current) {
      hasAutoVerifiedOtp.current = true
      handleVerifySignupOtp()
    }
    if (otp.length < 6) {
      hasAutoVerifiedOtp.current = false
    }
  }, [otp, isOtpModalOpen, isVerifyingOtp, otpLockout.isLocked])

  useEffect(() => {
    if (!isOtpModalOpen) {
      hasFocusedOtp.current = false
      return
    }

    if (hasFocusedOtp.current) return
    hasFocusedOtp.current = true

    const focusTimer = window.setTimeout(() => {
      focusOtpInput()
    }, 50)

    return () => window.clearTimeout(focusTimer)
  }, [isOtpModalOpen, focusOtpInput])

  // Reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setCurrentStep(1)
      setEmail("")
      setPassword("")
      setConfirmPassword("")
      setUploadedImage(null)
      setShowModal(false)
      setDragActive(false)
      setShowPassword(false)
      setShowConfirmPassword(false)
      setTosScrolled(false)
      setTosAccepted(false)
      setIsLoading(true)
      setIsCheckingEmail(false)
      setOtp("")
      setOtpError("")
      setIsOtpModalOpen(false)
      setIsResendingOtp(false)
      setIsVerifyingOtp(false)
      setIsOtpVerified(false)
      setIsFinalizingSignup(false)
      setIsSkipConfirmOpen(false)
      setHasCreatedAccount(false)
      hasAutoVerifiedOtp.current = false
      setTurnstileToken(null)
      setSignupOtpTurnstileToken(null)
      setOtpTurnstileToken(null)
      setHoneypot("")
      setIsVerifyingImage(false)
      setIsSavingImage(false)
      setShowOtpResendTurnstile(false)
      setIsEmailChecked(false)
      hasAutoSentOtp.current = false
      signupRateLimitCountdown.clearRateLimit()
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current)
        turnstileWidgetIdRef.current = null
      }
      if (signupOtpTurnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(signupOtpTurnstileWidgetIdRef.current)
        signupOtpTurnstileWidgetIdRef.current = null
      }
      if (otpTurnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(otpTurnstileWidgetIdRef.current)
        otpTurnstileWidgetIdRef.current = null
      }
      otpLockout.clearLockout()
    }
  }, [isOpen, otpLockout.clearLockout])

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
    if (!isOpen || currentStep !== 1 || isEmailChecked) return
    if (!isTurnstileReady || !turnstileContainerRef.current || !window.turnstile) return
    if (turnstileWidgetIdRef.current) return

    if (!turnstileSiteKey) {
      return
    }

    const widgetId = window.turnstile.render(turnstileContainerRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => setTurnstileToken(token),
      "expired-callback": () => setTurnstileToken(null),
      "error-callback": () => setTurnstileToken(null),
    })

    turnstileWidgetIdRef.current = widgetId
  }, [isOpen, currentStep, isEmailChecked, isTurnstileReady, turnstileSiteKey])

  // OTP Turnstile: now renders on Step 1 AFTER email check passes
  useEffect(() => {
    if (!isOpen || currentStep !== 1 || !isEmailChecked) return
    if (!isTurnstileReady || !signupOtpTurnstileContainerRef.current || !window.turnstile) return

    if (!turnstileSiteKey) {
      return
    }

    if (signupOtpTurnstileWidgetIdRef.current) {
      window.turnstile.reset(signupOtpTurnstileWidgetIdRef.current)
      setSignupOtpTurnstileToken(null)
      return
    }

    const widgetId = window.turnstile.render(signupOtpTurnstileContainerRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => setSignupOtpTurnstileToken(token),
      "expired-callback": () => setSignupOtpTurnstileToken(null),
      "error-callback": () => setSignupOtpTurnstileToken(null),
    })

    signupOtpTurnstileWidgetIdRef.current = widgetId
  }, [isOpen, currentStep, isEmailChecked, isTurnstileReady, turnstileSiteKey])

  // Auto-send OTP once the OTP Turnstile token is available after email check
  useEffect(() => {
    if (!isEmailChecked || !signupOtpTurnstileToken || isOtpModalOpen || hasAutoSentOtp.current) return
    hasAutoSentOtp.current = true
    handleSendSignupOtp(false)
  }, [signupOtpTurnstileToken, isEmailChecked, isOtpModalOpen])

  useEffect(() => {
    if (!isOtpModalOpen) return
    if (!showOtpResendTurnstile) return
    if (!isTurnstileReady || !otpTurnstileContainerRef.current || !window.turnstile) return

    if (!turnstileSiteKey) {
      return
    }

    if (otpTurnstileWidgetIdRef.current) {
      window.turnstile.reset(otpTurnstileWidgetIdRef.current)
      setOtpTurnstileToken(null)
      return
    }

    const widgetId = window.turnstile.render(otpTurnstileContainerRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => setOtpTurnstileToken(token),
      "expired-callback": () => setOtpTurnstileToken(null),
      "error-callback": () => setOtpTurnstileToken(null),
    })

    otpTurnstileWidgetIdRef.current = widgetId
  }, [isOtpModalOpen, isTurnstileReady, turnstileSiteKey])

  const handleBack = () => {
    if (currentStep === 1) {
      if (isEmailChecked) {
        // Going back from email-verified sub-state to email entry
        setIsEmailChecked(false)
        hasAutoSentOtp.current = false
        setOtp("")
        setOtpError("")
        setIsOtpModalOpen(false)
        setIsOtpVerified(false)
        hasAutoVerifiedOtp.current = false
        setSignupOtpTurnstileToken(null)
        if (signupOtpTurnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.remove(signupOtpTurnstileWidgetIdRef.current)
          signupOtpTurnstileWidgetIdRef.current = null
        }
        setIsSubmitting(false)
        setSignupError("")
      } else {
        onClose()
      }
    } else {
      if (currentStep === 2) {
        // Going back from Password+ToS to Step 1 — reset OTP and email check
        setIsOtpVerified(false)
        setIsEmailChecked(false)
        hasAutoSentOtp.current = false
        setOtp("")
        setOtpError("")
        hasAutoVerifiedOtp.current = false
        setSignupOtpTurnstileToken(null)
        if (signupOtpTurnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.remove(signupOtpTurnstileWidgetIdRef.current)
          signupOtpTurnstileWidgetIdRef.current = null
        }
      }
      setIsSubmitting(false)
      setSignupError("")
      setCurrentStep(currentStep - 1)
    }
  }

  const handleNextStep1 = async () => {
    const input = emailRef.current
    if (input && !input.checkValidity()) {
      input.reportValidity()
      return
    }

    if (turnstileSiteKey && !turnstileToken) {
      toast({
        title: "Verification required",
        description: "Please complete the verification challenge.",
        variant: "destructive",
      })
      return
    }

    setIsCheckingEmail(true)
    try {
      const response = await fetch("/api/auth/check-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          turnstileToken,
          honeypot,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        toast({
          title: "Email check failed",
          description: data.error || "Unable to verify the email right now.",
          variant: "destructive",
        })
        setTurnstileToken(null)
        if (turnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetIdRef.current)
        }
        return
      }

      if (data.exists) {
        toast({
          title: "Email already exists",
          description: "Please log in or use a different email address.",
          variant: "destructive",
        })
        setTurnstileToken(null)
        if (turnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetIdRef.current)
        }
        return
      }

      setTurnstileToken(null)
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current)
        turnstileWidgetIdRef.current = null
      }
      // Stay on step 1 — switch to email-verified sub-state
      setIsEmailChecked(true)
      hasAutoSentOtp.current = false
    } catch (error) {
      console.error("Email check error:", error)
      toast({
        title: "Email check failed",
        description: "Unable to verify the email right now.",
        variant: "destructive",
      })
      setTurnstileToken(null)
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.reset(turnstileWidgetIdRef.current)
      }
    } finally {
      setIsCheckingEmail(false)
    }
  }

  const handleSendSignupOtp = async (isResend = false) => {
    const activeToken = isResend ? otpTurnstileToken : signupOtpTurnstileToken
    if (isResend && !showOtpResendTurnstile) {
      setShowOtpResendTurnstile(true)
      return
    }
    if (turnstileSiteKey && !activeToken) {
      toast({
        title: "Verification required",
        description: "Please complete the verification challenge.",
        variant: "destructive",
      })
      return
    }

    if (isResend) {
      setIsResendingOtp(true)
    } else {
      setIsSubmitting(true)
    }
    setSignupError("")
    setOtpError("")

    try {
      const response = await fetch("/api/auth/signup-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          turnstileToken: activeToken,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        signupRateLimitCountdown.handleRateLimitFromResponse(data, response.status)
        setSignupError(data.error || "Failed to send verification code")
        if (isResend) {
          setOtpTurnstileToken(null)
          if (otpTurnstileWidgetIdRef.current && window.turnstile) {
            window.turnstile.reset(otpTurnstileWidgetIdRef.current)
          }
        } else {
          setSignupOtpTurnstileToken(null)
          if (signupOtpTurnstileWidgetIdRef.current && window.turnstile) {
            window.turnstile.reset(signupOtpTurnstileWidgetIdRef.current)
          }
        }
        return
      }

      signupRateLimitCountdown.clearRateLimit()
      setOtp("")
      hasAutoVerifiedOtp.current = false
      setIsOtpModalOpen(true)
      if (isResend) {
        setShowOtpResendTurnstile(false)
        setOtpTurnstileToken(null)
        if (otpTurnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(otpTurnstileWidgetIdRef.current)
        }
      } else {
        setSignupOtpTurnstileToken(null)
        if (signupOtpTurnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(signupOtpTurnstileWidgetIdRef.current)
        }
      }
      toast({
        title: "Verification sent",
        description: "We sent a 6-digit code to your email.",
      })
    } catch (error) {
      console.error("Signup OTP error:", error)
      setSignupError("An unexpected error occurred. Please try again.")
      if (isResend) {
        setOtpTurnstileToken(null)
        if (otpTurnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(otpTurnstileWidgetIdRef.current)
        }
      } else {
        setSignupOtpTurnstileToken(null)
        if (signupOtpTurnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(signupOtpTurnstileWidgetIdRef.current)
        }
      }
    } finally {
      setIsSubmitting(false)
      setIsResendingOtp(false)
    }
  }

  const handleVerifySignupOtp = async () => {
    if (otp.length !== 6) {
      setOtpError("Please enter a 6-digit code.")
      return
    }

    setOtpError("")
    setIsVerifyingOtp(true)

    try {
      const response = await fetch("/api/auth/verify-signup-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          otp: otp.trim(),
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        otpLockout.handleLockoutFromResponse(data, response.status)
        const parsed = response.status === 429 ? parseLockedUntil(data.lockedUntil) : null
        setOtpError(
          parsed ? formatLockoutMessage(parsed) : (data.error || "Verification failed. Please try again.")
        )
        setOtp("")
        hasAutoVerifiedOtp.current = false
        setTimeout(() => focusOtpInput(), 50)
        return
      }

      setIsOtpVerified(true)
      setIsOtpModalOpen(false)
      setOtpTurnstileToken(null)
      setCurrentStep(2)
      toast({
        title: "Email verified!",
        description: "Now create your password and accept the Terms of Service.",
      })
    } catch (error) {
      console.error("Verify signup OTP error:", error)
      setOtpError("Failed to verify the code. Please try again.")
      setOtp("")
      hasAutoVerifiedOtp.current = false
      setTimeout(() => focusOtpInput(), 50)
    } finally {
      setIsVerifyingOtp(false)
    }
  }

  const handleNextStep2 = async () => {
    const pwdInput = passwordRef.current
    const confirmInput = confirmPasswordRef.current

    if (confirmInput) {
      confirmInput.setCustomValidity("")
    }

    if (pwdInput && !pwdInput.checkValidity()) {
      pwdInput.reportValidity()
      return
    }

    if (confirmInput && !confirmInput.checkValidity()) {
      confirmInput.reportValidity()
      return
    }

    if (pwdInput && confirmInput && pwdInput.value.trim() !== confirmInput.value.trim()) {
      confirmInput.setCustomValidity("Passwords do not match. Please make sure both passwords are the same.")
      confirmInput.reportValidity()
      return
    }

    if (!tosAccepted) {
      toast({
        title: "Terms of Service required",
        description: "Please scroll through and accept the Terms of Service to continue.",
        variant: "destructive",
      })
      return
    }

    // All validations passed — move to Upload step
    setCurrentStep(3)
  }

  const saveImageToAccount = async (imageData: string) => {
    if (!email || !imageData) return

    setIsSavingImage(true)
    try {
      const response = await fetch("/api/auth/update-signup-image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          image: imageData,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        console.error("Failed to save image:", data.error)
        toast({
          title: "Image Upload Warning",
          description: data.error || "Image uploaded but couldn't be saved to your account. You can update it later in settings.",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("Error saving image:", error)
      toast({
        title: "Image Upload Warning",
        description: "Image uploaded but couldn't be saved to your account. You can update it later in settings.",
        variant: "destructive",
      })
    } finally {
      setIsSavingImage(false)
    }
  }

  const finalizeSignup = async (imageData?: string | null): Promise<boolean> => {
    if (hasCreatedAccount || isFinalizingSignup) return false

    if (!isOtpVerified) {
      toast({
        title: "Verification required",
        description: "Please verify your email before creating your account.",
        variant: "destructive",
      })
      return false
    }

    setIsFinalizingSignup(true)
    setSignupError("")
    setSignupSuccess(false)

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim(),
          password: password.trim(),
          signupOtp: otp.trim(),
          tosAccepted,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        setSignupError(data.error || "Failed to create account")
        return false
      }

      setHasCreatedAccount(true)

      if (imageData) {
        await saveImageToAccount(imageData)
        toast({
          title: "Account created",
          description: "Your account is ready and your ID is being verified.",
        })
        await handlePostSignupRedirect(true)
      }

      setSignupSuccess(true)

      if (!imageData) {
        toast({
          title: "Account created",
          description: "Verification is pending. Some features may be limited.",
        })
        await handlePostSignupRedirect(false)
      }
      return true
    } catch (error) {
      console.error("Finalize signup error:", error)
      setSignupError("An unexpected error occurred. Please try again.")
      return false
    } finally {
      setIsFinalizingSignup(false)
    }
  }

  const handleConfirmSkipVerification = async () => {
    const created = await finalizeSignup(null)
    if (created) {
      setIsSkipConfirmOpen(false)
    }
  }

  const handleImageUpload = async (file: File) => {
    if (file && file.type.startsWith("image/")) {
      setIsVerifyingImage(true)
      const reader = new FileReader()
      reader.onload = async (e) => {
        const imageData = e.target?.result as string

        try {
          // Verify image quality and content
          const verification = await verifyImage(imageData)

          if (!verification.isValid) {
            // Show errors for invalid images
            verification.errors.forEach((error) => {
              toast({
                title: "Invalid Image",
                description: error,
                variant: "destructive",
              })
            })
            setIsVerifyingImage(false)
            return
          }

          const created = hasCreatedAccount ? true : await finalizeSignup(imageData)
          if (hasCreatedAccount) {
            await saveImageToAccount(imageData)
          }
          if (created) {
            setUploadedImage(imageData)
            setIsLoading(true)
            setShowModal(true)
            setTimeout(() => {
              setIsLoading(false)
            }, 2000)
          }
          setIsVerifyingImage(false)
        } catch (error) {
          console.error("Error verifying image:", error)
          toast({
            title: "Image Verification Error",
            description: "Failed to verify image. Please try again.",
            variant: "destructive",
          })
          setIsVerifyingImage(false)
        }
      }
      reader.readAsDataURL(file)
    } else {
      toast({
        title: "Invalid File",
        description: "Please upload a valid image file (JPG, PNG, or JPEG).",
        variant: "destructive",
      })
    }
  }

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true)
    } else if (e.type === "dragleave") {
      setDragActive(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleImageUpload(e.dataTransfer.files[0])
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleImageUpload(e.target.files[0])
    }
  }

  const handleReupload = () => {
    const fileInput = document.getElementById("signup-modal-file-input")
    if (fileInput) {
      ; (fileInput as HTMLInputElement).click()
    }
  }

  const handleModalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0]
      if (file && file.type.startsWith("image/")) {
        setIsVerifyingImage(true)
        const reader = new FileReader()
        reader.onload = async (event) => {
          const imageData = event.target?.result as string

          try {
            // Verify image quality and content
            const verification = await verifyImage(imageData)

            if (!verification.isValid) {
              // Show errors for invalid images - these will appear first due to sorting
              verification.errors.forEach((error) => {
                toast({
                  title: "Invalid Image",
                  description: error,
                  variant: "destructive",
                })
              })
              setIsVerifyingImage(false)
              return
            }

            const created = hasCreatedAccount ? true : await finalizeSignup(imageData)
            if (hasCreatedAccount) {
              await saveImageToAccount(imageData)
            }
            if (created) {
              setUploadedImage(imageData)
              setIsLoading(true)
              setShowModal(true)
              setTimeout(() => {
                setIsLoading(false)
              }, 2000)
            }
            setIsVerifyingImage(false)
          } catch (error) {
            console.error("Error verifying image:", error)
            toast({
              title: "Image Verification Error",
              description: "Failed to verify image. Please try again.",
              variant: "destructive",
            })
            setIsVerifyingImage(false)
          }
        }
        reader.readAsDataURL(file)
      } else {
        toast({
          title: "Invalid File",
          description: "Please upload a valid image file (JPG, PNG, or JPEG).",
          variant: "destructive",
        })
      }
    }
  }

  const handleGotIt = async () => {
    const nextEmail = email.trim()
    const nextPassword = password.trim()
    setShowModal(false)
    setCurrentStep(1)
    setEmail("")
    setPassword("")
    setConfirmPassword("")
    setUploadedImage(null)
    onClose()
    if (pendingAutoSignIn) {
      setPendingAutoSignIn(false)
      await handlePostSignupRedirect(false, nextEmail, nextPassword)
      return
    }
    if (pendingRedirectPath) {
      router.push(pendingRedirectPath)
      setPendingRedirectPath(null)
    }
  }

  const handlePostSignupRedirect = useCallback(async (deferUntilGotIt: boolean, nextEmail = email.trim(), nextPassword = password.trim()) => {
    if (deferUntilGotIt) {
      setPendingAutoSignIn(true)
      return
    }

    const trySignIn = async () => {
      return signIn("credentials", {
        email: nextEmail,
        password: nextPassword,
        redirect: false,
      })
    }

    let result = await trySignIn()
    if (result?.error) {
      await new Promise((resolve) => setTimeout(resolve, 600))
      result = await trySignIn()
    }

    if (result?.error) {
      toast({
        title: "Sign in failed",
        description: "Your account was created. Please sign in from the login page.",
        variant: "destructive",
      })
      onClose()
      router.push("/")
      return
    }

    const path = await getRedirectPath()

    onClose()
    router.push(path)
  }, [email, password, onClose, router, toast])

  if (!isOpen) return null

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: "0",
          background: "rgba(0, 0, 0, 0.4)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1rem",
          zIndex: 9999,
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "relative",
            background: "white",
            borderRadius: "20px",
            padding: "clamp(1.25rem, 2vw, 1.5rem)",
            width: "min(950px, 52vw)",
            minHeight: "min(640px, 48vh)",
            boxShadow: "0 12px 30px rgba(0, 0, 0, 0.14)",
            border: "1px solid hsl(214, 20%, 88%)",
            backdropFilter: "blur(6px)",
            maxHeight: "90vh",
            overflowY: "auto",
          }}
        >
          {/* Header Row: Logo, Title, Go Back Button */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: "2px",
              paddingBottom: "24px",
              position: "relative",
            }}
          >
            {/* Logo */}
            <div style={{ display: "flex", alignItems: "center" }}>
              <Image src="/logo.png" alt="Logo" width={50} height={60} style={{ objectFit: "contain" }} />
            </div>

            {/* Title Section - Centered */}
            <div style={{ position: "absolute", left: "50%", transform: "translateX(-50%)", textAlign: "center" }}>
              <h1
                style={{
                  fontSize: "26px",
                  fontWeight: "700",
                  color: "#111317",
                  margin: "0 0 8px 0",
                }}
              >
                Create an Account
              </h1>
              <p style={{ fontSize: "13px", color: "#6b7280", margin: 0 }}>
                Already have an account?{" "}
                <button
                  onClick={onClose}
                  type="button"
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    margin: 0,
                    color: "#0f9a88",
                    textDecoration: "none",
                    cursor: "pointer",
                    fontWeight: "600",
                    fontSize: "inherit",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.color = "#0d8b79"
                    e.currentTarget.style.textDecoration = "underline"
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.color = "#0f9a88"
                    e.currentTarget.style.textDecoration = "none"
                  }}
                >
                  Login
                </button>
              </p>
            </div>

            {/* Go Back Button */}
            <button
              onClick={handleBack}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "#666",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "8px",
                borderRadius: "6px",
                transition: "all 0.3s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "#f0f0f0"
                e.currentTarget.style.color = "#1a1a1a"
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent"
                e.currentTarget.style.color = "#666"
              }}
              aria-label="Go back"
            >
              <ArrowLeft size={20} />
              <span style={{ marginLeft: "4px" }}>Go Back</span>
            </button>
          </div>

          {/* Steps Indicator */}
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "24px", position: "relative", padding: 0 }}>
            <div
              style={{
                position: "absolute",
                top: "20px",
                left: "calc(16.66% + 30px)",
                width: "calc(28.88% - 20px)",
                height: "2px",
                background: "#e5e7eb",
                zIndex: 0,
              }}
            />
            <div
              style={{
                position: "absolute",
                top: "20px",
                right: "calc(16.66% + 30px)",
                width: "calc(28.88% - 20px)",
                height: "2px",
                background: "#e5e7eb",
                zIndex: 0,
              }}
            />
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                position: "relative",
                zIndex: 1,
              }}
            >
              <div
                style={{
                  background: currentStep >= 1 ? "#1a1a1a" : "#e5e7eb",
                  color: currentStep >= 1 ? "white" : "#9ca3af",
                  width: "40px",
                  height: "40px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: "600",
                  fontSize: "16px",
                  marginBottom: "8px",
                  transition: "all 0.3s ease",
                }}
              >
                1
              </div>
              <p
                style={{
                  fontSize: "12px",
                  color: currentStep >= 1 ? "#1a1a1a" : "#9ca3af",
                  margin: 0,
                  textAlign: "center",
                  transition: "color 0.3s ease",
                  maxWidth: "120px",
                  fontWeight: currentStep >= 1 ? "600" : "normal",
                }}
              >
                Enter your email address
              </p>
            </div>
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                position: "relative",
                zIndex: 1,
              }}
            >
              <div
                style={{
                  background: currentStep >= 2 ? "#1a1a1a" : "#e5e7eb",
                  color: currentStep >= 2 ? "white" : "#9ca3af",
                  width: "40px",
                  height: "40px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: "600",
                  fontSize: "16px",
                  marginBottom: "8px",
                  transition: "all 0.3s ease",
                }}
              >
                2
              </div>
              <p
                style={{
                  fontSize: "12px",
                  color: currentStep >= 2 ? "#1a1a1a" : "#9ca3af",
                  margin: 0,
                  textAlign: "center",
                  transition: "color 0.3s ease",
                  maxWidth: "120px",
                  fontWeight: currentStep >= 2 ? "600" : "normal",
                }}
              >
                Password & Terms
              </p>
            </div>
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                position: "relative",
                zIndex: 1,
              }}
            >
              <div
                style={{
                  background: currentStep >= 3 ? "#1a1a1a" : "#e5e7eb",
                  color: currentStep >= 3 ? "white" : "#9ca3af",
                  width: "40px",
                  height: "40px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: "600",
                  fontSize: "16px",
                  marginBottom: "8px",
                  transition: "all 0.3s ease",
                }}
              >
                3
              </div>
              <p
                style={{
                  fontSize: "12px",
                  color: currentStep >= 3 ? "#1a1a1a" : "#9ca3af",
                  margin: 0,
                  textAlign: "center",
                  transition: "color 0.3s ease",
                  maxWidth: "120px",
                  fontWeight: currentStep >= 3 ? "600" : "normal",
                }}
              >
                Upload your image
              </p>
            </div>
          </div>

          {/* Step 1: Email */}
          {currentStep === 1 && (
            <div style={{ marginBottom: 0, maxWidth: "520px", marginInline: "auto" }}>
              <div>
                <label
                  htmlFor="signup-email"
                  style={{
                    display: "block",
                    fontSize: "16px",
                    fontWeight: "500",
                    color: "#1a1a1a",
                    marginBottom: "8px",
                    marginTop: 0,
                  }}
                >
                  What's your email?
                </label>
                <input
                  type="email"
                  name="studentEmail"
                  placeholder="Enter your email address"
                  id="signup-email"
                  ref={emailRef}
                  value={email}
                  onChange={(e) => {
                    const sanitized = sanitizeEmail(e.target.value)
                    setEmail(sanitized)
                  }}
                  onKeyDown={(e) => {
                    // Prevent space key
                    if (e.key === " " || e.key === "Spacebar") {
                      e.preventDefault()
                      return false
                    }
                    if (e.key === "Enter") {
                      e.preventDefault()
                      handleNextStep1()
                    }
                  }}
                  required
                  style={{
                    width: "100%",
                    padding: "13px 16px",
                    fontSize: "15px",
                    border: "1px solid rgba(15, 23, 42, 0.18)",
                    borderRadius: "10px",
                    background: "rgba(255, 255, 255, 0.98)",
                    boxShadow: "inset 0 1px 2px rgba(15, 23, 42, 0.04)",
                    outline: "none",
                    boxSizing: "border-box",
                    transition: "border-color 0.3s ease",
                    marginBottom: 0,
                    color: "#1a1a1a",
                  }}
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = "rgba(15, 154, 136, 0.6)"
                    e.currentTarget.style.boxShadow = "0 0 0 3px rgba(15, 154, 136, 0.12)"
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = "rgba(15, 23, 42, 0.18)"
                    e.currentTarget.style.boxShadow = "inset 0 1px 2px rgba(15, 23, 42, 0.04)"
                  }}
                />
              </div>
              {isEmailChecked && (
                <>
                  <div style={{
                    marginTop: "16px",
                    padding: "16px",
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    borderRadius: "10px",
                    textAlign: "center",
                  }}
                  >
                    <p style={{ fontSize: "14px", color: "#166534", margin: "0 0 8px 0", fontWeight: "600" }}>
                      ✓ Email confirmed
                    </p>
                    <p style={{ fontSize: "13px", color: "#6b7280", margin: 0 }}>
                      Sending verification code to <strong>{email}</strong>...
                    </p>
                  </div>
                  <div style={{ marginTop: "12px" }}>
                    {turnstileSiteKey ? (
                      <div ref={signupOtpTurnstileContainerRef} />
                    ) : (
                      <p style={{ fontSize: "12px", color: "#b91c1c" }}>
                        Verification is unavailable. Please contact support.
                      </p>
                    )}
                  </div>
                </>
              )}
              <div style={{ marginTop: "12px", display: isEmailChecked ? "none" : "block" }}>
                {turnstileSiteKey ? (
                  <div ref={turnstileContainerRef} />
                ) : (
                  <p style={{ fontSize: "12px", color: "#b91c1c" }}>
                    Verification is unavailable. Please contact support.
                  </p>
                )}
              </div>
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                style={{ position: "absolute", left: "-9999px", top: "auto", width: "1px", height: "1px" }}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: "0", marginTop: "12px", ...(isEmailChecked ? { display: "none" } : {}) }}>
                <button
                  type="button"
                  onClick={handleNextStep1}
                  disabled={isCheckingEmail || Boolean(turnstileSiteKey && !turnstileToken)}
                  style={{
                    width: "100%",
                    padding: "14px 32px",
                    fontSize: "15px",
                    fontWeight: "600",
                    color: "#fff",
                    background:
                      isCheckingEmail || (turnstileSiteKey && !turnstileToken) ? "#94a3b8" : "#0f9a88",
                    border: "none",
                    borderRadius: "10px",
                    cursor: isCheckingEmail || (turnstileSiteKey && !turnstileToken) ? "not-allowed" : "pointer",
                    boxShadow:
                      isCheckingEmail || (turnstileSiteKey && !turnstileToken)
                        ? "none"
                        : "0 8px 18px rgba(15, 154, 136, 0.2)",
                    transition: "0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    if (!isCheckingEmail && (!turnstileSiteKey || turnstileToken)) {
                      e.currentTarget.style.background = "#0d8b79"
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isCheckingEmail && (!turnstileSiteKey || turnstileToken)) {
                      e.currentTarget.style.background = "#0f9a88"
                    }
                  }}
                >
                  {isCheckingEmail ? "Checking..." : "Verify Email"}
                </button>
                <div style={{ display: "flex", alignItems: "center", margin: "16px 0", color: "#999", fontSize: "14px" }}>
                  <div style={{ flex: 1, height: "1px", background: "#e0e0e0" }} />
                  <span style={{ margin: "0 15px", whiteSpace: "nowrap" }}>OR</span>
                  <div style={{ flex: 1, height: "1px", background: "#e0e0e0" }} />
                </div>
                <button
                  type="button"
                  onClick={() => signIn("google")}
                  style={{
                    width: "100%",
                    padding: "13px 20px",
                    fontSize: "15px",
                    fontWeight: "500",
                    color: "#1a1a1a",
                    border: "1px solid rgba(15, 23, 42, 0.14)",
                    borderRadius: "999px",
                    background: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "10px",
                    cursor: "pointer",
                    transition: "all 0.3s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = "#999"
                    e.currentTarget.style.backgroundColor = "#f9f9f9"
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "rgba(15, 23, 42, 0.14)"
                    e.currentTarget.style.backgroundColor = "#fff"
                    e.currentTarget.style.color = "#1a1a1a"
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      fill="#4285F4"
                    />
                    <path
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      fill="#34A853"
                    />
                    <path
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      fill="#FBBC05"
                    />
                    <path
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      fill="#EA4335"
                    />
                  </svg>
                  Sign up with Google
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Password */}
          {currentStep === 2 && (
            <div style={{ marginBottom: 0, maxWidth: "520px", marginInline: "auto" }}>
              <div>
                <label
                  htmlFor="signup-password"
                  style={{
                    display: "block",
                    fontSize: "16px",
                    fontWeight: "500",
                    color: "#1a1a1a",
                    marginBottom: "8px",
                    marginTop: 0,
                  }}
                >
                  What's your password?
                </label>
                <div style={{ position: "relative", display: "flex", alignItems: "center", marginBottom: "8px" }}>
                  <input
                    id="signup-password"
                    ref={passwordRef}
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => {
                      handlePasswordChange(e.target.value)
                    }}
                    onCopy={(e) => {
                      // Disable copy when password is hidden
                      if (!showPassword) {
                        e.preventDefault()
                        return false
                      }
                    }}
                    onCut={(e) => {
                      // Disable cut when password is hidden
                      if (!showPassword) {
                        e.preventDefault()
                        return false
                      }
                    }}
                    onContextMenu={(e) => {
                      // Disable right-click context menu when password is hidden
                      if (!showPassword) {
                        e.preventDefault()
                        return false
                      }
                    }}
                    minLength={12}
                    maxLength={20}
                    pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{12,20}"
                    title="12-20 characters with uppercase, lowercase, number, and special character"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        handleNextStep2()
                      }
                    }}
                    required
                    style={{
                      width: "100%",
                      padding: "13px 40px 13px 16px",
                      fontSize: "15px",
                      border: "1px solid rgba(15, 23, 42, 0.18)",
                      borderRadius: "10px",
                      background: "rgba(255, 255, 255, 0.98)",
                      boxShadow: "inset 0 1px 2px rgba(15, 23, 42, 0.04)",
                      outline: "none",
                      boxSizing: "border-box",
                      transition: "border-color 0.3s ease",
                      marginBottom: 0,
                      color: "#1a1a1a",
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = "rgba(15, 154, 136, 0.6)"
                      e.currentTarget.style.boxShadow = "0 0 0 3px rgba(15, 154, 136, 0.12)"
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = "rgba(15, 23, 42, 0.18)"
                      e.currentTarget.style.boxShadow = "inset 0 1px 2px rgba(15, 23, 42, 0.04)"
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    tabIndex={-1}
                    style={{
                      position: "absolute",
                      right: "12px",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: "#999",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "8px",
                      transition: "color 0.3s ease",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = "#666")}
                    onMouseLeave={(e) => (e.currentTarget.style.color = "#999")}
                  >
                    {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </div>
              <div>
                <label
                  htmlFor="signup-confirm-password"
                  style={{
                    display: "block",
                    fontSize: "16px",
                    fontWeight: "500",
                    color: "#1a1a1a",
                    marginBottom: "8px",
                    marginTop: 0,
                  }}
                >
                  Confirm password?
                </label>
                <div style={{ position: "relative", display: "flex", alignItems: "center", marginBottom: "8px" }}>
                  <input
                    id="signup-confirm-password"
                    ref={confirmPasswordRef}
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="Enter your confirm password"
                    value={confirmPassword}
                    onChange={(e) => {
                      handleConfirmPasswordChange(e.target.value)
                    }}
                    onCopy={(e) => {
                      // Disable copy when password is hidden
                      if (!showConfirmPassword) {
                        e.preventDefault()
                        return false
                      }
                    }}
                    onCut={(e) => {
                      // Disable cut when password is hidden
                      if (!showConfirmPassword) {
                        e.preventDefault()
                        return false
                      }
                    }}
                    onContextMenu={(e) => {
                      // Disable right-click context menu when password is hidden
                      if (!showConfirmPassword) {
                        e.preventDefault()
                        return false
                      }
                    }}
                    minLength={12}
                    maxLength={20}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        handleNextStep2()
                      }
                    }}
                    required
                    style={{
                      width: "100%",
                      padding: "13px 40px 13px 16px",
                      fontSize: "15px",
                      border: "1px solid rgba(15, 23, 42, 0.18)",
                      borderRadius: "10px",
                      background: "rgba(255, 255, 255, 0.98)",
                      boxShadow: "inset 0 1px 2px rgba(15, 23, 42, 0.04)",
                      outline: "none",
                      boxSizing: "border-box",
                      transition: "border-color 0.3s ease",
                      marginBottom: 0,
                      color: "#1a1a1a",
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = "rgba(15, 154, 136, 0.6)"
                      e.currentTarget.style.boxShadow = "0 0 0 3px rgba(15, 154, 136, 0.12)"
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = "rgba(15, 23, 42, 0.18)"
                      e.currentTarget.style.boxShadow = "inset 0 1px 2px rgba(15, 23, 42, 0.04)"
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    tabIndex={-1}
                    style={{
                      position: "absolute",
                      right: "12px",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: "#999",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "8px",
                      transition: "color 0.3s ease",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = "#666")}
                    onMouseLeave={(e) => (e.currentTarget.style.color = "#999")}
                  >
                    {showConfirmPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </div>
              <p
                style={{
                  fontSize: "12px",
                  color: "#6b7280",
                  marginTop: "4px",
                }}
              >
                Use 12-20 characters with uppercase, lowercase, a number, and a special character.
              </p>

              {/* Terms of Service */}
              <div style={{
                marginTop: "16px",
                borderRadius: "12px",
                overflow: "hidden",
                border: "1px solid rgba(15, 23, 42, 0.12)",
              }}>
                <div style={{
                  background: "linear-gradient(135deg, #1e3a5f 0%, #2c5282 100%)",
                  padding: "14px 16px",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                }}>
                  <span style={{ fontSize: "18px" }}>📄</span>
                  <span style={{ color: "white", fontSize: "14px", fontWeight: "600" }}>Terms of Service</span>
                </div>
                <TermsOfServiceContent
                  onScrollToBottom={() => setTosScrolled(true)}
                  height="180px"
                />
              </div>
              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "10px",
                  cursor: tosScrolled ? "pointer" : "not-allowed",
                  opacity: tosScrolled ? 1 : 0.5,
                  marginTop: "10px",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  border: `1px solid ${tosAccepted ? "#0f9a88" : "rgba(15, 23, 42, 0.12)"}`,
                  background: tosAccepted ? "#f0fdfa" : "transparent",
                  transition: "all 0.2s ease",
                }}
              >
                <input
                  type="checkbox"
                  checked={tosAccepted}
                  onChange={(e) => setTosAccepted(e.target.checked)}
                  disabled={!tosScrolled}
                  style={{ marginTop: "3px", accentColor: "#0f9a88" }}
                />
                <span style={{ fontSize: "13px", color: tosScrolled ? "#1a1a1a" : "#9ca3af", lineHeight: "1.4" }}>
                  I have read and agree to the <strong>Terms of Service</strong>
                </span>
              </label>
              {signupError && (
                <div
                  style={{
                    marginTop: "12px",
                    padding: "12px",
                    background: "#fee2e2",
                    border: "1px solid #fecaca",
                    borderRadius: "8px",
                    color: "#991b1b",
                    fontSize: "14px",
                    textAlign: "center",
                  }}
                >
                  {signupError}
                </div>
              )}
              {signupRateLimitCountdown.isRateLimited && signupRateLimitCountdown.timerText && (
                <div
                  style={{
                    marginTop: "12px",
                    padding: "12px",
                    background: "#fef3c7",
                    border: "1px solid #fcd34d",
                    borderRadius: "8px",
                    color: "#92400e",
                    fontSize: "14px",
                    textAlign: "center",
                  }}
                >
                  Too many requests. You can try again in {signupRateLimitCountdown.timerText}.
                </div>
              )}
              {signupSuccess && (
                <div
                  style={{
                    marginTop: "12px",
                    padding: "12px",
                    background: "#d1fae5",
                    border: "1px solid #a7f3d0",
                    borderRadius: "8px",
                    color: "#065f46",
                    fontSize: "14px",
                    textAlign: "center",
                  }}
                >
                  Account created successfully!
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: "0", marginTop: "12px" }}>
                <button
                  type="button"
                  onClick={handleNextStep2}
                  disabled={
                    isSubmitting ||
                    !tosAccepted
                  }
                  style={{
                    width: "100%",
                    padding: "14px 32px",
                    fontSize: "15px",
                    fontWeight: "600",
                    color: "#fff",
                    background:
                      isSubmitting ||
                        !tosAccepted
                        ? "#94a3b8"
                        : "#0f9a88",
                    border: "none",
                    borderRadius: "10px",
                    cursor:
                      isSubmitting ||
                        !tosAccepted
                        ? "not-allowed"
                        : "pointer",
                    boxShadow:
                      isSubmitting ||
                        !tosAccepted
                        ? "none"
                        : "0 8px 18px rgba(15, 154, 136, 0.2)",
                    transition: "0.15s ease",
                    opacity: isSubmitting ? 0.7 : 1,
                  }}
                  onMouseEnter={(e) => {
                    if (
                      !isSubmitting &&
                      tosAccepted
                    ) {
                      e.currentTarget.style.background = "#0d8b79"
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (
                      !isSubmitting &&
                      tosAccepted
                    ) {
                      e.currentTarget.style.background = "#0f9a88"
                    }
                  }}
                >
                  {isSubmitting ? "Processing..." : "Next"}
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Image Upload */}
          {currentStep === 3 && (
            <div style={{ marginBottom: 0, maxWidth: "520px", marginInline: "auto" }}>
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                style={{
                  border: `2px dashed ${dragActive ? "#0f9a88" : "#d0d0d0"}`,
                  borderRadius: "12px",
                  padding: "56px 28px",
                  textAlign: "center",
                  background: dragActive ? "#eefdfb" : "#fafafa",
                  cursor: "pointer",
                  transition: "0.3s ease",
                  margin: "36px auto 16px",
                  maxWidth: "620px",
                }}
              >
                <div style={{ color: "#bbb", marginBottom: "16px", display: "flex", justifyContent: "center" }}>
                  <Upload size={40} />
                </div>
                <p style={{ fontSize: "16px", color: "#1a1a1a", margin: "0 0 4px 0" }}>
                  Drop your image here, or{" "}
                  <label
                    htmlFor="signup-file-input"
                    style={{
                      color: "#0f9a88",
                      fontWeight: "600",
                      cursor: "pointer",
                      textDecoration: "none",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.textDecoration = "underline")}
                    onMouseLeave={(e) => (e.currentTarget.style.textDecoration = "none")}
                  >
                    browse
                  </label>
                </p>
                <p style={{ fontSize: "12px", color: "#999", margin: 0 }}>Supports: jpg, png, jpeg</p>
                <input
                  id="signup-file-input"
                  type="file"
                  accept="image/jpg,image/png,image/jpeg"
                  onChange={handleFileChange}
                  style={{ display: "none" }}
                />
              </div>
              <div style={{ textAlign: "center" }}>
                <button
                  type="button"
                  onClick={() => setIsSkipConfirmOpen(true)}
                  disabled={isFinalizingSignup}
                  style={{
                    background: "none",
                    border: "none",
                    color: isFinalizingSignup ? "#94a3b8" : "#0f9a88",
                    fontWeight: 600,
                    fontSize: "13px",
                    cursor: isFinalizingSignup ? "not-allowed" : "pointer",
                    textDecoration: "underline",
                  }}
                >
                  Skip Verification
                </button>
              </div>
            </div>
          )}
        </div>
      </div >

      {isOtpModalOpen && (
        <div
          onClick={() => setIsOtpModalOpen(false)}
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
            }}
          >
            <h2 style={{ fontSize: "20px", fontWeight: 600, margin: "0 0 8px 0", color: "#111317" }}>
              Verify your email
            </h2>
            <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 20px 0" }}>
              Enter the 6-digit code we sent to {email ? maskEmail(email) : "your email"}.
            </p>
            {otpError && (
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
                {otpError}
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "18px" }}>
              <div ref={otpInputContainerRef}>
                <InputOTP maxLength={6} value={otp} onChange={setOtp} disabled={otpLockout.isLocked}>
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
            {showOtpResendTurnstile && (
              <div style={{ display: "flex", justifyContent: "center", marginBottom: "16px" }}>
                {turnstileSiteKey ? (
                  <div ref={otpTurnstileContainerRef} />
                ) : (
                  <p style={{ fontSize: "12px", color: "#b91c1c", margin: 0 }}>
                    Verification is unavailable. Please contact support.
                  </p>
                )}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {otpLockout.isLocked && otpLockout.lockoutTimerText && (
                <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 8px 0", textAlign: "center" }}>
                  Try again in {otpLockout.lockoutTimerText}
                </p>
              )}
              {signupRateLimitCountdown.isRateLimited && signupRateLimitCountdown.timerText && (
                <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 8px 0", textAlign: "center" }}>
                  You can request again in {signupRateLimitCountdown.timerText}
                </p>
              )}
              <button
                type="button"
                onClick={handleVerifySignupOtp}
                disabled={isVerifyingOtp || otpLockout.isLocked}
                style={{
                  width: "100%",
                  padding: "12px",
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "white",
                  background: isVerifyingOtp || otpLockout.isLocked ? "#94a3b8" : "#0f9a88",
                  border: "none",
                  borderRadius: "10px",
                  cursor: isVerifyingOtp || otpLockout.isLocked ? "not-allowed" : "pointer",
                }}
              >
                {isVerifyingOtp ? "Verifying..." : "Verify"}
              </button>
              <button
                type="button"
                onClick={() => handleSendSignupOtp(true)}
                disabled={
                  isResendingOtp ||
                  otpLockout.isLocked ||
                  signupRateLimitCountdown.isRateLimited ||
                  Boolean(showOtpResendTurnstile && turnstileSiteKey && !otpTurnstileToken)
                }
                style={{
                  width: "100%",
                  padding: "10px",
                  fontSize: "13px",
                  fontWeight: 600,
                  color:
                    isResendingOtp ||
                      otpLockout.isLocked ||
                      signupRateLimitCountdown.isRateLimited ||
                      (showOtpResendTurnstile && turnstileSiteKey && !otpTurnstileToken)
                      ? "#94a3b8"
                      : "#0f9a88",
                  background: "transparent",
                  border: "1px solid #cbd5f5",
                  borderRadius: "10px",
                  cursor:
                    isResendingOtp ||
                      otpLockout.isLocked ||
                      signupRateLimitCountdown.isRateLimited ||
                      (showOtpResendTurnstile && turnstileSiteKey && !otpTurnstileToken)
                      ? "not-allowed"
                      : "pointer",
                }}
              >
                {isResendingOtp ? "Resending..." : "Resend code"}
              </button>
              <button
                type="button"
                onClick={() => setIsOtpModalOpen(false)}
                style={{
                  width: "100%",
                  padding: "10px",
                  fontSize: "13px",
                  fontWeight: 500,
                  color: "#6b7280",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )
      }

      {
        isSkipConfirmOpen && (
          <div
            onClick={() => setIsSkipConfirmOpen(false)}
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
                padding: "24px",
                borderRadius: "16px",
                maxWidth: "420px",
                width: "100%",
                boxShadow: "0 20px 60px rgba(0, 0, 0, 0.15)",
                border: "1px solid #e5e7eb",
              }}
            >
              <h2 style={{ fontSize: "18px", fontWeight: 600, margin: "0 0 8px 0", color: "#111317" }}>
                Skip verification?
              </h2>
              <p style={{ fontSize: "13px", color: "#6b7280", margin: "0 0 20px 0", lineHeight: "1.5" }}>
                You can skip for now, but some features will be limited until your account is verified.
              </p>
              <div style={{ display: "flex", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setIsSkipConfirmOpen(false)}
                  style={{
                    flex: 1,
                    padding: "10px",
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "#4b5563",
                    background: "#f3f4f6",
                    border: "none",
                    borderRadius: "10px",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSkipVerification}
                  disabled={isFinalizingSignup}
                  style={{
                    flex: 1,
                    padding: "10px",
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "white",
                    background: isFinalizingSignup ? "#94a3b8" : "#0f9a88",
                    border: "none",
                    borderRadius: "10px",
                    cursor: isFinalizingSignup ? "not-allowed" : "pointer",
                  }}
                >
                  {isFinalizingSignup ? "Creating..." : "Skip and create"}
                </button>
              </div>
            </div>
          </div>
        )
      }

      {/* Image Upload Status Modal */}
      {
        showModal && uploadedImage && (
          <div
            onClick={handleGotIt}
            style={{
              position: "fixed",
              inset: "0",
              background: "rgba(0, 0, 0, 0.5)",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              zIndex: 10000,
              padding: "20px",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "white",
                padding: "32px",
                borderRadius: "16px",
                maxWidth: "440px",
                width: "100%",
                maxHeight: "90vh",
                overflowY: "auto",
                boxShadow: "0 20px 60px rgba(0, 0, 0, 0.15)",
              }}
            >
              <h2
                style={{
                  fontSize: "20px",
                  fontWeight: "600",
                  textAlign: "center",
                  margin: "0 0 24px 0",
                  color: "#1a1a1a",
                }}
              >
                Image Upload Status
              </h2>
              <hr style={{ border: "none", borderTop: "1px solid var(--color-border)", marginBottom: "24px" }} />

              {isLoading ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "20px",
                    padding: "60px 20px",
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      width: "50px",
                      height: "50px",
                      border: "4px solid #e0e0e0",
                      borderTop: "4px solid #14b8a6",
                      borderRadius: "50%",
                      animation: "spin 1s linear infinite",
                      margin: "0 auto",
                    }}
                  />
                  <p style={{ fontSize: "16px", fontWeight: "500", color: "#1a1a1a", margin: 0 }}>
                    Processing your image...
                  </p>
                </div>
              ) : (
                <>
                  <div style={{ marginBottom: "28px" }}>
                    <h3
                      style={{
                        fontSize: "14px",
                        fontWeight: "600",
                        color: "#1a1a1a",
                        margin: "0 0 12px 0",
                        textAlign: "left",
                      }}
                    >
                      Uploaded Image
                    </h3>
                    <div
                      style={{
                        position: "relative",
                        borderRadius: "12px",
                        overflow: "hidden",
                        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.08)",
                        background: "#000",
                      }}
                    >
                      <Image
                        src={uploadedImage}
                        alt="Uploaded"
                        width={400}
                        height={240}
                        style={{
                          width: "100%",
                          height: "240px",
                          objectFit: "cover",
                          display: "block",
                        }}
                      />
                      <button
                        type="button"
                        onClick={handleReupload}
                        style={{
                          position: "absolute",
                          top: "12px",
                          right: "12px",
                          background: "white",
                          border: "none",
                          borderRadius: "8px",
                          padding: "8px 14px",
                          fontSize: "13px",
                          fontWeight: "600",
                          color: "#1a1a1a",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          boxShadow: "0 2px 8px rgba(0, 0, 0, 0.15)",
                          transition: "all 0.2s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = "#f5f5f5"
                          e.currentTarget.style.transform = "translateY(-1px)"
                          e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.2)"
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = "white"
                          e.currentTarget.style.transform = "translateY(0)"
                          e.currentTarget.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.15)"
                        }}
                      >
                        <Upload size={18} />
                        Re-upload
                      </button>
                      <input
                        id="signup-modal-file-input"
                        type="file"
                        accept="image/jpg,image/png,image/jpeg"
                        onChange={handleModalFileChange}
                        style={{ display: "none" }}
                      />
                    </div>
                  </div>

                  <div style={{ marginBottom: "24px" }}>
                    <h3
                      style={{
                        fontSize: "14px",
                        fontWeight: "600",
                        color: "#1a1a1a",
                        margin: "0 0 16px 0",
                        textAlign: "left",
                      }}
                    >
                      Processing Steps
                    </h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", marginBottom: "20px" }}>
                        <Check size={24} color="#22c55e" style={{ flexShrink: 0, marginTop: "2px" }} />
                        <div style={{ flex: 1, textAlign: "left" }}>
                          <p style={{ fontSize: "14px", fontWeight: "600", color: "#1a1a1a", margin: "0 0 4px 0" }}>
                            Image Uploaded
                          </p>
                          <p style={{ fontSize: "13px", color: "#6b7280", margin: 0, lineHeight: "1.4" }}>
                            Successfully uploaded
                          </p>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", marginBottom: "20px" }}>
                        <Check size={24} color="#22c55e" style={{ flexShrink: 0, marginTop: "2px" }} />
                        <div style={{ flex: 1, textAlign: "left" }}>
                          <p style={{ fontSize: "14px", fontWeight: "600", color: "#1a1a1a", margin: "0 0 4px 0" }}>
                            Quality Check
                          </p>
                          <p style={{ fontSize: "13px", color: "#6b7280", margin: 0, lineHeight: "1.4" }}>
                            Validating image quality
                          </p>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", marginBottom: 0 }}>
                        <Clock size={24} color="#3b82f6" style={{ flexShrink: 0, marginTop: "2px" }} />
                        <div style={{ flex: 1, textAlign: "left" }}>
                          <p style={{ fontSize: "14px", fontWeight: "600", color: "#1a1a1a", margin: "0 0 4px 0" }}>
                            ID Verification
                          </p>
                          <p style={{ fontSize: "13px", color: "#6b7280", margin: 0, lineHeight: "1.4" }}>
                            Currently processing
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      background: "#fef3c7",
                      border: "1px solid #fcd34d",
                      borderRadius: "10px",
                      padding: "16px",
                      marginBottom: "24px",
                      textAlign: "left",
                    }}
                  >
                    <p
                      style={{
                        fontSize: "13px",
                        fontWeight: "700",
                        color: "#92400e",
                        margin: "0 0 8px 0",
                      }}
                    >
                      ID Verification in Progress
                    </p>
                    <p style={{ fontSize: "13px", color: "#78350f", margin: "0 0 8px 0", lineHeight: "1.5" }}>
                      Your uploaded ID is being verified by our team. This process typically takes a minute or a day.
                    </p>
                    <ul style={{ margin: 0, paddingLeft: "20px", fontSize: "13px", color: "#78350f", lineHeight: "1.5" }}>
                      <li style={{ margin: "4px 0" }}>
                        <strong>Note:</strong> You'll receive an email notification once the verification is complete. You
                        can safely close this window.
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={handleGotIt}
                    style={{
                      width: "100%",
                      padding: "14px",
                      fontSize: "15px",
                      fontWeight: "600",
                      color: "white",
                      background: "#14b8a6",
                      border: "none",
                      borderRadius: "10px",
                      cursor: "pointer",
                      transition: "background-color 0.2s ease",
                      marginTop: "8px",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = "#0d9488"
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = "#14b8a6"
                    }}
                  >
                    Got it
                  </button>
                </>
              )}
            </div>
          </div>
        )
      }
    </>
  )
}
