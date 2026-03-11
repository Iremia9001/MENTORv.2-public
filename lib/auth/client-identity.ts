/**
 * Client identity from request (IP + device key) for per-IP and per-device lockout/rate-limit.
 */

import { createHash } from "crypto"

type RequestLike = { headers: Headers }

/**
 * Get client IP from request headers (proxy-safe).
 */
export function getClientIp(request: RequestLike): string {
  const forwarded = request.headers.get("x-forwarded-for")
  const first = forwarded?.split(",")[0]?.trim()
  if (first) return first
  const real = request.headers.get("x-real-ip")
  if (real) return real
  return "unknown"
}

/**
 * Get a stable device key (hash of IP + User-Agent) for per-device tracking.
 */
export function getDeviceKey(request: RequestLike): string {
  const ip = getClientIp(request)
  const userAgent = request.headers.get("user-agent") || "unknown"
  return createHash("sha256").update(`${ip}|${userAgent}`).digest("hex")
}
