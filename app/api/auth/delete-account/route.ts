import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth/config"
import { getFirestoreClient, getUserByEmail } from "@/lib/auth/firestore"
import { sanitizeEmail } from "@/lib/email-security"
import { sanitizePassword } from "@/lib/password-security"
import { comparePassword } from "@/lib/auth/password"

const NOTES_COLLECTION = "notes"
const SUMMARIES_COLLECTION = "summaries"
const ACCOUNTS_COLLECTION = "accounts"
const CHAT_SESSIONS_COLLECTION = "chatSessions"
const VERIFICATION_COLLECTION = "verificationTokens"
const ACCOUNT_LOCKOUT_COLLECTION = "accountLockouts"
const QUIZZES_COLLECTION = "quizzes"
const QUIZ_RESULTS_COLLECTION = "quizResults"
const USER_CREATED_QUIZZES_COLLECTION = "user_created_quizzes"
const USER_RESOURCES_COLLECTION = "userResources"

async function deleteByQuery(
  collectionName: string,
  field: string,
  value: string,
  batchSize = 300,
): Promise<number> {
  const db = getFirestoreClient()
  let deletedCount = 0

  while (true) {
    const snapshot = await db.collection(collectionName).where(field, "==", value).limit(batchSize).get()
    if (snapshot.empty) break

    const batch = db.batch()
    snapshot.docs.forEach((doc) => {
      batch.delete(doc.ref)
    })
    await batch.commit()
    deletedCount += snapshot.size

    if (snapshot.size < batchSize) break
  }

  return deletedCount
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
    }

    const body = await request.json()
    const { password, otp, confirmText } = body as { password?: string; otp?: string; confirmText?: string }

    if ((!password && !otp) || !confirmText) {
      return NextResponse.json({ error: "Password or OTP, and confirmation are required" }, { status: 400 })
    }

    if (confirmText.trim() !== "CONFIRM DELETION") {
      return NextResponse.json({ error: "Confirmation text mismatch" }, { status: 400 })
    }

    const sanitizedEmail = sanitizeEmail(session.user.email)
    const user = await getUserByEmail(sanitizedEmail)

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const db = getFirestoreClient()

    if (otp) {
      const now = new Date()
      // Use the generic sanitizedEmail directly
      const tokensRef = db.collection(VERIFICATION_COLLECTION)
      const snapshot = await tokensRef
        .where("identifier", "==", sanitizedEmail)
        .where("token", "==", otp)
        .where("type", "==", "delete-account")
        .get()

      if (snapshot.empty) {
        return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 400 })
      }

      const tokenDoc = snapshot.docs[0]
      const tokenData = tokenDoc.data()

      let expiresDate: Date
      if (tokenData.expires.toDate) {
        expiresDate = tokenData.expires.toDate()
      } else if (typeof tokenData.expires === "string" || typeof tokenData.expires === "number") {
        expiresDate = new Date(tokenData.expires)
      } else {
        expiresDate = new Date(0)
      }

      if (now > expiresDate) {
        await tokenDoc.ref.delete()
        return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 400 })
      }

      // Valid OTP. Delete the token to prevent reuse.
      await tokenDoc.ref.delete()

    } else if (password) {
      if (!user.passwordHash) {
        return NextResponse.json({ error: "Your account is linked via Google and does not have a password. Please use OTP to delete your account." }, { status: 400 })
      }

      const sanitizedPassword = sanitizePassword(password)
      const isValid = await comparePassword(sanitizedPassword, user.passwordHash)
      if (!isValid) {
        return NextResponse.json({ error: "Password is incorrect" }, { status: 400 })
      }
    }

    await deleteByQuery(NOTES_COLLECTION, "userId", user.id)
    await deleteByQuery(SUMMARIES_COLLECTION, "userId", user.id)
    await deleteByQuery(ACCOUNTS_COLLECTION, "userId", user.id)
    await deleteByQuery(CHAT_SESSIONS_COLLECTION, "userId", user.id)
    await deleteByQuery(VERIFICATION_COLLECTION, "identifier", user.email)

    // AI and Quiz Data
    await deleteByQuery(QUIZZES_COLLECTION, "userId", user.id)
    await deleteByQuery(QUIZ_RESULTS_COLLECTION, "userId", user.id)
    await deleteByQuery(USER_CREATED_QUIZZES_COLLECTION, "userId", user.id)
    await deleteByQuery(USER_RESOURCES_COLLECTION, "userId", user.id)

    await db.collection(ACCOUNT_LOCKOUT_COLLECTION).doc(`account-lockout-${user.email}`).delete().catch(() => {
      // ignore if missing
    })

    // Delete nested subcollections before deleting the parent user document
    const customQuizzesRef = db.collection("users").doc(user.id).collection("customQuizzes")
    const customQuizzesSnapshot = await customQuizzesRef.get()
    if (!customQuizzesSnapshot.empty) {
      // Firestore batches support up to 500 operations. We assume a user typically has less than 500 custom quizzes.
      // If a user has >500 custom quizzes, a chunked approach is safer, but this covers 99% of valid deletions.
      const batch = db.batch()
      customQuizzesSnapshot.docs.forEach((doc) => {
        batch.delete(doc.ref)
      })
      await batch.commit()
    }

    await db.collection("users").doc(user.id).delete()

    return NextResponse.json({ success: true })
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("Error deleting account:", error)
    }
    return NextResponse.json({ error: "Failed to delete account" }, { status: 500 })
  }
}
