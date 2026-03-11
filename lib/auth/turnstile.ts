export type TurnstileVerifyResult = {
  ok: boolean
  reason?: "missing-token" | "missing-secret" | "invalid" | "unavailable"
}

export async function verifyTurnstileToken(
  token: string,
  ipAddress?: string,
): Promise<TurnstileVerifyResult> {
  if (!token) return { ok: false, reason: "missing-token" }

  const secretKey = process.env.TURNSTILE_SECRET_KEY
  if (!secretKey) return { ok: false, reason: "missing-secret" }

  try {
    const verifyBody = new URLSearchParams()
    verifyBody.append("secret", secretKey)
    verifyBody.append("response", token)
    if (ipAddress) {
      verifyBody.append("remoteip", ipAddress)
    }

    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: verifyBody.toString(),
    })

    if (!response.ok) return { ok: false, reason: "unavailable" }

    const data = (await response.json()) as { success?: boolean }
    return data.success ? { ok: true } : { ok: false, reason: "invalid" }
  } catch (error) {
    return { ok: false, reason: "unavailable" }
  }
}

export function isTurnstileSoftFailure(result: TurnstileVerifyResult): boolean {
  return !result.ok && (result.reason === "unavailable" || result.reason === "missing-secret")
}
