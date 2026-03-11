"use client"

import { useState, useEffect, useCallback } from "react"

export function parseLockedUntil(value: unknown): Date | null {
  if (!value) return null
  if (value instanceof Date) return value
  const parsed = typeof value === "string" ? new Date(value) : null
  return parsed && !isNaN(parsed.getTime()) ? parsed : null
}

export function formatLockoutMessage(lockedUntil: Date | null): string {
  if (!lockedUntil) return "Please try again later."
  const ms = Math.max(0, lockedUntil.getTime() - Date.now())
  const minutes = Math.ceil(ms / 60000)
  return minutes > 0
    ? `Too many attempts. Please try again after ${minutes} minute${minutes === 1 ? "" : "s"}.`
    : "Please try again."
}

export function useOtpLockout() {
  const [lockedUntil, setLockedUntil] = useState<Date | null>(null)
  const [lockoutSecondsRemaining, setLockoutSecondsRemaining] = useState(0)
  // Add a 5-second buffer to account for potential clock skew between client and server
  const isLocked = lockedUntil !== null && Date.now() < (lockedUntil.getTime() + 5000)

  const handleLockoutFromResponse = useCallback((data: { lockedUntil?: unknown }, status: number) => {
    if (status === 429 || status === 423 || data?.lockedUntil) {
      const parsed = parseLockedUntil(data?.lockedUntil)
      if (parsed) {
        setLockedUntil(parsed)
        // Set seconds remaining immediately to avoid delay
        const remaining = Math.max(0, Math.ceil((parsed.getTime() - Date.now()) / 1000))
        setLockoutSecondsRemaining(remaining)
      }
    }
  }, [])

  const clearLockout = useCallback(() => {
    setLockedUntil(null)
    setLockoutSecondsRemaining(0)
  }, [])

  useEffect(() => {
    if (!lockedUntil || Date.now() >= lockedUntil.getTime()) {
      setLockoutSecondsRemaining(0)
      setLockedUntil(null)
      return
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((lockedUntil.getTime() - Date.now()) / 1000))
      setLockoutSecondsRemaining(remaining)
      if (remaining <= 0) setLockedUntil(null)
    }
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [lockedUntil])

  const lockoutTimerText = isLocked
    ? `${Math.floor(Math.max(1, lockoutSecondsRemaining) / 60)}:${(Math.max(1, lockoutSecondsRemaining) % 60).toString().padStart(2, "0")}`
    : null

  return {
    lockedUntil,
    setLockedUntil,
    isLocked,
    lockoutSecondsRemaining,
    lockoutTimerText,
    formatLockoutMessage,
    handleLockoutFromResponse,
    clearLockout,
  }
}
