"use client"

import { useState, useEffect } from "react"
import { BackgroundCarousel } from "./background-carousel"
import { LoginForm } from "./login-form"

interface LoginContainerProps {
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

export function LoginContainer(props: LoginContainerProps) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Prevent flash by not rendering until mounted
  if (!mounted) {
    return (
      <div className="min-h-screen w-screen flex items-center justify-center p-4 relative box-border overflow-hidden bg-black">
        <div className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: 'url(/backgound1.jpg)' }} />
        <div className="absolute inset-0 bg-black/40 z-[1]" />
        <div className="w-full max-w-[28rem] flex flex-col items-center relative z-10">
          <div className="bg-card rounded-2xl shadow-2xl p-8 border border-border w-full opacity-0">
            <div className="text-center mb-6">
              <div className="w-16 h-16 mx-auto bg-muted rounded-lg animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Render the same structure on server and client to prevent hydration mismatch
  // Use CSS opacity transition instead of conditional rendering
  return (
    <div className="min-h-screen w-screen flex items-center justify-center p-4 relative box-border overflow-hidden bg-black">
      <BackgroundCarousel />
      <LoginForm {...props} />
    </div>
  )
}

