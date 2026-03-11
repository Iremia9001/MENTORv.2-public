"use client"

import { useState, useRef, useEffect } from "react"
import { Lock, Eye, EyeOff } from "lucide-react"
import Image from "next/image"
import { sanitizePassword } from "@/lib/password-security"
import { sanitizeEmail } from "@/lib/email-security"

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: Record<string, unknown>) => string
      reset: (widgetId: string) => void
      remove: (widgetId: string) => void
    }
  }
}

interface LoginFormProps {
  email: string
  password: string
  isSubmitting: boolean
  showSignUp: boolean
  showTurnstile: boolean
  turnstileToken: string | null
  turnstileResetKey: number
  lockoutSeconds: number
  rateLimitSeconds?: number
  rateLimitActive?: boolean
  onTurnstileToken: (token: string | null) => void
  onTurnstileUnavailable?: () => void
  onEmailChange: (email: string) => void
  onPasswordChange: (password: string) => void
  onLogin: (e: React.FormEvent) => void
  onGoogleSignIn?: () => void
  onShowSignUp: () => void
  onShowForgotPassword: () => void
}

export function LoginForm({
  email,
  password,
  isSubmitting,
  showSignUp,
  showTurnstile,
  turnstileToken,
  turnstileResetKey,
  lockoutSeconds,
  rateLimitSeconds = 0,
  rateLimitActive = false,
  onTurnstileToken,
  onTurnstileUnavailable,
  onEmailChange,
  onPasswordChange,
  onLogin,
  onGoogleSignIn,
  onShowSignUp,
  onShowForgotPassword,
}: LoginFormProps) {
  const [showPassword, setShowPassword] = useState(false)
  const [isTurnstileReady, setIsTurnstileReady] = useState(false)
  const mainEmailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null)
  const turnstileWidgetIdRef = useRef<string | null>(null)
  const hasNotifiedTurnstileUnavailableRef = useRef(false)
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

  const formatCountdown = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${minutes}:${seconds.toString().padStart(2, "0")}`
  }

  // Focus email input after component mounts and when modal closes
  useEffect(() => {
    // Small delay to ensure DOM is ready
    const timer = setTimeout(() => {
      mainEmailRef.current?.focus()
    }, 100)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    // Refocus email input when signup modal closes
    if (!showSignUp) {
      const timer = setTimeout(() => {
        mainEmailRef.current?.focus()
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [showSignUp])

  useEffect(() => {
    if (!showTurnstile) return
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
  }, [showTurnstile])

  useEffect(() => {
    if (!showTurnstile || !turnstileSiteKey) return
    if (!isTurnstileReady || !turnstileContainerRef.current || !window.turnstile) return
    if (turnstileWidgetIdRef.current) return

    const widgetId = window.turnstile.render(turnstileContainerRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => onTurnstileToken(token),
      "expired-callback": () => onTurnstileToken(null),
      "error-callback": () => onTurnstileToken(null),
    })

    turnstileWidgetIdRef.current = widgetId
  }, [showTurnstile, isTurnstileReady, turnstileSiteKey, onTurnstileToken])

  useEffect(() => {
    if (!showTurnstile) {
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current)
        turnstileWidgetIdRef.current = null
      }
      onTurnstileToken(null)
      hasNotifiedTurnstileUnavailableRef.current = false
      return
    }

    if (turnstileWidgetIdRef.current && window.turnstile) {
      window.turnstile.reset(turnstileWidgetIdRef.current)
      onTurnstileToken(null)
    }
  }, [showTurnstile, onTurnstileToken])

  useEffect(() => {
    if (!showTurnstile) return
    if (turnstileWidgetIdRef.current && window.turnstile) {
      window.turnstile.reset(turnstileWidgetIdRef.current)
      onTurnstileToken(null)
    }
  }, [turnstileResetKey, showTurnstile, onTurnstileToken])

  useEffect(() => {
    if (!showTurnstile || !turnstileSiteKey) return
    if (hasNotifiedTurnstileUnavailableRef.current) return

    const timer = window.setTimeout(() => {
      if (!turnstileWidgetIdRef.current && !hasNotifiedTurnstileUnavailableRef.current) {
        hasNotifiedTurnstileUnavailableRef.current = true
        onTurnstileUnavailable?.()
      }
    }, 4000)

    return () => window.clearTimeout(timer)
  }, [showTurnstile, turnstileSiteKey, onTurnstileUnavailable])

  return (
    <div
      className={`w-full max-w-[28rem] flex flex-col items-center relative z-10 transition-opacity duration-300 ${
        showSignUp ? "pointer-events-none opacity-0" : "pointer-events-auto opacity-100"
      }`}
    >
      <div className="bg-card rounded-2xl shadow-2xl p-8 border border-border w-full">
        <div className="text-center mb-6">
          <Image src="/logo.png" alt="MENTOR Logo" width={64} height={64} className="mx-auto" />
        </div>

        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">Sign In</h1>
        </div>

        <form onSubmit={onLogin} className="flex flex-col gap-6 w-full">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-foreground mb-2 text-left">
              Username
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">✉</span>
              <input
                id="email"
                ref={mainEmailRef}
                type="email"
                value={email}
                onChange={(e) => {
                  const sanitized = sanitizeEmail(e.target.value)
                  onEmailChange(sanitized)
                }}
                onKeyDown={(e) => {
                  // Prevent space key
                  if (e.key === " " || e.key === "Spacebar") {
                    e.preventDefault()
                    return false
                  }
                }}
                required
                minLength={5}
                maxLength={254}
                autoComplete="email"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-input bg-background text-foreground outline-none transition-all focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-foreground mb-2 text-left">
              Password
            </label>
            <div className="relative">
              <Lock
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
              />
              <input
                id="password"
                ref={passwordRef}
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  const sanitized = sanitizePassword(e.target.value)
                  onPasswordChange(sanitized)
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
                required
                minLength={12}
                maxLength={20}
                autoComplete="current-password"
                className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-input bg-background text-foreground outline-none transition-all focus:ring-2 focus:ring-primary/20"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => {
                  const input = passwordRef.current
                  const start = input?.selectionStart ?? input?.value.length ?? 0
                  setShowPassword((s) => !s)
                  setTimeout(() => {
                    if (input) {
                      input.focus()
                      const len = input.value.length
                      const pos = Math.min(start, len)
                      input.setSelectionRange(pos, pos)
                    }
                  }, 0)
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 bg-none border-none text-muted-foreground cursor-pointer transition-colors hover:text-foreground p-1 flex items-center justify-center"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div className="flex justify-end items-center">
            <button
              type="button"
              onClick={onShowForgotPassword}
              className="text-sm text-destructive font-medium bg-none border-none cursor-pointer transition-opacity hover:opacity-80"
            >
              Forgot Password?
            </button>
          </div>

          {lockoutSeconds > 0 && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Too many attempts. Try again in {formatCountdown(lockoutSeconds)}.
            </div>
          )}

          {rateLimitActive && rateLimitSeconds > 0 && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Too many requests. You can try again in {formatCountdown(rateLimitSeconds)}.
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || lockoutSeconds > 0 || (rateLimitActive && rateLimitSeconds > 0)}
            className="w-full bg-primary text-primary-foreground font-semibold py-3 rounded-lg border-none cursor-pointer transition-all scale-100 disabled:opacity-70 disabled:cursor-not-allowed hover:opacity-90 hover:scale-[1.02] disabled:hover:scale-100"
          >
            {isSubmitting ? "Signing in..." : "Log In"}
          </button>
        </form>

        {showTurnstile && (
          <div className="mt-4 flex justify-center">
            {turnstileSiteKey ? (
              <div ref={turnstileContainerRef} />
            ) : (
              <p className="text-sm text-destructive">Verification unavailable. Please try again later.</p>
            )}
          </div>
        )}

        {onGoogleSignIn && (
          <>
            <div className="flex items-center gap-2 my-2">
              <div className="flex-1 h-px bg-border" />
              <span className="text-sm text-muted-foreground">OR</span>
              <div className="flex-1 h-px bg-border" />
            </div>
            <button
              type="button"
              onClick={onGoogleSignIn}
              className="w-full bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 font-medium py-3 px-5 rounded-full border border-gray-300 dark:border-gray-700 cursor-pointer transition-all duration-300 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-gray-400 dark:hover:border-gray-600 flex items-center justify-center gap-3 shadow-sm hover:shadow-md"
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
              Continue with Google
            </button>
          </>
        )}

        <div className="text-center mt-4">
          <div className="flex items-center justify-center gap-2 w-full">
            <div className="flex-1 h-px bg-border" />
            <button
              type="button"
              onClick={onShowSignUp}
              className="text-sm text-primary font-medium bg-none border-none cursor-pointer transition-opacity hover:opacity-80 whitespace-nowrap"
            >
              Create an account
            </button>
            <div className="flex-1 h-px bg-border" />
          </div>
        </div>
      </div>
    </div>
  )
}

