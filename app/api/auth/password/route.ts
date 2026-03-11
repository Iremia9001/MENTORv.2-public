import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getAccountsByUserId, getUserByEmail, updateUser, createActivityLog, deleteLoginTrustedDevices } from "@/lib/auth/firestore"
import { sanitizeEmail } from "@/lib/email-security"
import { sanitizePassword } from "@/lib/password-security"
import { comparePassword, hashPassword, validatePasswordStrength } from "@/lib/auth/password"

type PasswordAction = "enable" | "disable" | "change"

export async function POST(request: NextRequest) {
  try {
    const session = await auth()

    if (!session?.user?.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const body = await request.json()
    const { action, currentPassword, newPassword } = body as {
      action?: PasswordAction
      currentPassword?: string
      newPassword?: string
    }

    if (!action) {
      return NextResponse.json({ error: "Password action is required" }, { status: 400 })
    }

    const sanitizedEmail = sanitizeEmail(session.user.email)
    const user = await getUserByEmail(sanitizedEmail)

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const hasPassword = !!user.passwordHash

    if (action === "enable") {
      if (hasPassword) {
        return NextResponse.json({ error: "Password is already enabled" }, { status: 400 })
      }
      if (!newPassword) {
        return NextResponse.json({ error: "New password is required" }, { status: 400 })
      }

      const sanitizedNew = sanitizePassword(newPassword)
      const passwordValidation = validatePasswordStrength(sanitizedNew)
      if (!passwordValidation.valid) {
        return NextResponse.json({ error: passwordValidation.errors[0] }, { status: 400 })
      }

      const passwordHash = await hashPassword(sanitizedNew)
      await updateUser(user.id, { passwordHash })
      await deleteLoginTrustedDevices(user.email)

      await createActivityLog({
        type: "security_alert",
        description: "Password sign-in enabled for account",
        userId: user.id,
        userEmail: user.email,
        performedBy: user.email,
        performedByName: user.name || null,
        metadata: { action: "enable_password" },
      }).catch(() => {
        // Non-blocking log
      })

      return NextResponse.json({
        message: "Password sign-in enabled successfully",
        hasPassword: true,
      })
    }

    if (action === "change") {
      if (!hasPassword || !user.passwordHash) {
        return NextResponse.json({ error: "Password is not enabled" }, { status: 400 })
      }
      if (!currentPassword || !newPassword) {
        return NextResponse.json(
          { error: "Current and new password are required" },
          { status: 400 },
        )
      }

      const sanitizedCurrent = sanitizePassword(currentPassword)
      const sanitizedNew = sanitizePassword(newPassword)

      const isValid = await comparePassword(sanitizedCurrent, user.passwordHash)
      if (!isValid) {
        return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 })
      }

      const isSame = await comparePassword(sanitizedNew, user.passwordHash)
      if (isSame) {
        return NextResponse.json({ error: "New password must be different" }, { status: 400 })
      }

      const passwordValidation = validatePasswordStrength(sanitizedNew)
      if (!passwordValidation.valid) {
        return NextResponse.json({ error: passwordValidation.errors[0] }, { status: 400 })
      }

      const passwordHash = await hashPassword(sanitizedNew)
      await updateUser(user.id, { passwordHash })
      await deleteLoginTrustedDevices(user.email)

      await createActivityLog({
        type: "security_alert",
        description: "Password changed",
        userId: user.id,
        userEmail: user.email,
        performedBy: user.email,
        performedByName: user.name || null,
        metadata: { action: "change_password" },
      }).catch(() => {
        // Non-blocking log
      })

      return NextResponse.json({
        message: "Password changed successfully",
        hasPassword: true,
      })
    }

    if (action === "disable") {
      if (!hasPassword || !user.passwordHash) {
        return NextResponse.json({ error: "Password is already disabled" }, { status: 400 })
      }
      if (!currentPassword) {
        return NextResponse.json({ error: "Current password is required" }, { status: 400 })
      }

      const sanitizedCurrent = sanitizePassword(currentPassword)
      const isValid = await comparePassword(sanitizedCurrent, user.passwordHash)
      if (!isValid) {
        return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 })
      }

      const accounts = await getAccountsByUserId(user.id)
      const hasOAuthProvider = accounts.some((account) => account.provider !== "credentials")
      if (!hasOAuthProvider) {
        return NextResponse.json(
          { error: "Link a Google account before disabling password sign-in" },
          { status: 400 },
        )
      }

      await updateUser(user.id, { passwordHash: null })
      await deleteLoginTrustedDevices(user.email)

      await createActivityLog({
        type: "security_alert",
        description: "Password sign-in disabled",
        userId: user.id,
        userEmail: user.email,
        performedBy: user.email,
        performedByName: user.name || null,
        metadata: { action: "disable_password" },
      }).catch(() => {
        // Non-blocking log
      })

      return NextResponse.json({
        message: "Password sign-in disabled",
        hasPassword: false,
      })
    }

    return NextResponse.json({ error: "Unsupported password action" }, { status: 400 })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Password settings error:", error)
    }
    return NextResponse.json({ error: "Failed to update password settings" }, { status: 500 })
  }
}
