import { NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { comparePassword } from "@/lib/auth/password"
import { sanitizePassword } from "@/lib/password-security"
import { getUserByEmail, updateUser, deleteLoginTrustedDevices } from "@/lib/auth/firestore"

export async function POST(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const body = await request.json()
    const { action, password } = body

    if (!action || !password) {
      return NextResponse.json({ error: "Action and password are required" }, { status: 400 })
    }

    if (!['enable', 'disable'].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 })
    }

    const userEmail = session.user.email.toLowerCase()
    const user = await getUserByEmail(userEmail)
    if (!user || !user.passwordHash) {
      return NextResponse.json({ error: "Password sign-in is required to update OTP settings." }, { status: 400 })
    }

    const sanitizedPassword = sanitizePassword(String(password))
    const isValidPassword = await comparePassword(sanitizedPassword, user.passwordHash)

    if (!isValidPassword) {
      return NextResponse.json({ error: "Invalid password" }, { status: 401 })
    }

    const otpEnabled = action === "enable"
    await updateUser(user.id, { otpEnabled })
    await deleteLoginTrustedDevices(user.email)

    return NextResponse.json({ success: true, otpEnabled })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("OTP settings error:", error)
    }
    return NextResponse.json({ error: "Failed to update OTP settings" }, { status: 500 })
  }
}
