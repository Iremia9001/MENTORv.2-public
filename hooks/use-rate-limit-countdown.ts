"use client"

import { useState, useEffect, useCallback } from "react"

function parseResetTime(value: unknown): Date | null {
  if (!value) return null
  if (value instanceof Date) return value
  const parsed = typeof value === "string" ? new Date(value) : null
  return parsed && !isNaN(parsed.getTime()) ? parsed : null
}

export function useRateLimitCountdown() {
  const [resetTime, setResetTime] = useState<Date | null>(null)
  const [secondsRemaining, setSecondsRemaining] = useState(0)
  // Add a 5-second buffer to account for potential clock skew between client and server
  const isRateLimited = resetTime !== null && Date.now() < (resetTime.getTime() + 5000)

  const handleRateLimitFromResponse = useCallback((data: { resetTime?: unknown }, status: number) => {
    if (status === 429 || data?.resetTime) {
      const parsed = parseResetTime(data?.resetTime)
      if (parsed) {
        setResetTime(parsed)
        // Set seconds remaining immediately to avoid UI delay
        const remaining = Math.max(0, Math.ceil((parsed.getTime() - Date.now()) / 1000))
        setSecondsRemaining(remaining)
      }
    }
  }, [])

  const clearRateLimit = useCallback(() => {
    setResetTime(null)
    setSecondsRemaining(0)
  }, [])

  useEffect(() => {
    if (!resetTime || Date.now() >= resetTime.getTime()) {
      setSecondsRemaining(0)
      setResetTime(null)
      return
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
      setSecondsRemaining(remaining)
      if (remaining <= 0) setResetTime(null)
    }
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [resetTime])

  const timerText = isRateLimited
    ? `${Math.floor(Math.max(1, secondsRemaining) / 60)}:${(Math.max(1, secondsRemaining) % 60).toString().padStart(2, "0")}`
    : null

  return {
    resetTime,
    setResetTime,
    isRateLimited,
    secondsRemaining,
    timerText,
    handleRateLimitFromResponse,
    clearRateLimit,
  }
}
