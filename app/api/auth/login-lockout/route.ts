import { NextRequest, NextResponse } from "next/server"
import { isLoginBlockedByIpOrDevice } from "@/lib/auth/firestore"
import { getClientIp, getDeviceKey } from "@/lib/auth/client-identity"

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request)
    const deviceKey = getDeviceKey(request)

    const lockoutStatus = await isLoginBlockedByIpOrDevice(ip, deviceKey)
    if (!lockoutStatus.locked) {
      return NextResponse.json({ locked: false, failedAttempts: lockoutStatus.failedAttempts })
    }

    const lockedUntil = lockoutStatus.lockedUntil
    const lockoutSeconds = lockedUntil
      ? Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 1000))
      : 0

    return NextResponse.json({
      locked: true,
      lockoutSeconds,
      lockedUntil: lockedUntil?.toISOString() ?? null,
      failedAttempts: lockoutStatus.failedAttempts,
    })
  } catch (error) {
    return NextResponse.json({ error: "Unable to check lockout" }, { status: 500 })
  }
}
