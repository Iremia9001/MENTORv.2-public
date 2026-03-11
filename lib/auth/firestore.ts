// Feedback interface
export interface FeedbackRecord {
  confirmationNumber: string;
  createdBy: string;
  email: string;
  message: string;
  hasImage?: boolean;
  recipientEmail?: string;
  recipientName?: string;
  submittedAt: string; // formatted UTC 12-hour string
}

// Format Date to 12-hour UTC string
function formatUTCDate(date: Date) {
  // Display exact ISO date and time in UTC, e.g. "2026-02-22T18:08:26.321Z"
  return date.toISOString();
}

// Fetch feedback submitted by a user
export async function getFeedbackForUser(email: string): Promise<FeedbackRecord[]> {
  const db = getFirestoreClient();

  const snapshot = await db
    .collection("feedback")
    .where("email", "==", email.toLowerCase().trim())
    .orderBy("submittedAt", "desc") // make sure index exists
    .limit(10)
    .get();

  return snapshot.docs.map((doc) => {
    const data = doc.data();

    // Convert Firestore timestamp or string to JS Date
    let submittedAtDate: Date | undefined;
    if (data.submittedAt && typeof data.submittedAt.toDate === "function") {
      submittedAtDate = data.submittedAt.toDate(); // Firestore Timestamp
    } else if (typeof data.submittedAt === "string") {
      submittedAtDate = new Date(data.submittedAt); // ISO string
    } else if (data.submittedAt instanceof Date) {
      submittedAtDate = data.submittedAt; // Already a Date
    }

    const formattedSubmittedAt = submittedAtDate ? formatUTCDate(submittedAtDate) : "";

    return {
      confirmationNumber: data.confirmationNumber || "",
      createdBy: data.createdBy || "",
      email: data.email || "",
      message: data.message || "",
      hasImage: data.hasImage || false,
      recipientEmail: data.recipientEmail || "",
      recipientName: data.recipientName || "",
      submittedAt: formattedSubmittedAt,
    };
  });
}
/**
 * Firestore client and database operations for authentication
 */

import { initializeApp, getApps, cert, App } from "firebase-admin/app"
import { getFirestore, Firestore } from "firebase-admin/firestore"
import { encryptToken, decryptToken } from "./crypto"
import { createHash } from "crypto"

let firestoreInstance: Firestore | null = null
let firebaseApp: App | null = null

/**
 * Initialize Firestore client with service account credentials
 */
export function getFirestoreClient(): Firestore {
  if (firestoreInstance) {
    return firestoreInstance
  }

  // Check if Firebase app already exists
  const existingApp = getApps()[0]
  if (existingApp) {
    firebaseApp = existingApp
    firestoreInstance = getFirestore(existingApp)
    return firestoreInstance
  }

  // Initialize new Firebase app
  const projectId = process.env.FIREBASE_PROJECT_ID
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n")

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Missing Firebase configuration. Please set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in your environment variables."
    )
  }

  try {
    firebaseApp = initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    })

    firestoreInstance = getFirestore(firebaseApp)
    return firestoreInstance
  } catch (error) {
    // Log only in development
    if (process.env.NODE_ENV === "development") {
      console.error("Failed to initialize Firestore:", error)
    }
    throw new Error("Failed to initialize Firestore client")
  }
}

/**
 * User document interface
 */
export interface User {
  id: string
  email: string
  emailVerified: boolean
  passwordHash?: string
  name?: string | null
  image?: string | null // Student ID image
  profile?: string | null // Profile picture (from Google Auth or other sources)
  role?: "user" | "admin"
  verificationRejected?: boolean
  verificationRejectionReason?: string | null
  otpEnabled?: boolean
  trashAutoDeleteEnabled?: boolean
  trashAutoDeleteDays?: number
  trashDeletionMode?: "timed" | "manual" | "immediate"
  quizSimilarityThreshold?: number
  quizLenienceThreshold?: number
  notifications?: boolean
  emailDigest?: boolean
  tosAccepted?: boolean
  customCategories?: string[]
  tosAcceptedAt?: Date | string
  createdAt: Date
  updatedAt: Date
}

const resolveTrashDeletionMode = (data: { trashDeletionMode?: string; trashAutoDeleteEnabled?: boolean }) => {
  if (data.trashDeletionMode === "immediate" || data.trashDeletionMode === "manual" || data.trashDeletionMode === "timed") {
    return data.trashDeletionMode
  }
  return data.trashAutoDeleteEnabled === false ? "manual" : "timed"
}

/**
 * Activity Log Types
 */
export type ActivityType =
  | "verification_approved"
  | "verification_rejected"
  | "user_activated"
  | "user_deactivated"
  | "user_created"
  | "admin_added"
  | "admin_removed"
  | "search_query"
  | "forgot_password_request"
  | "forgot_password_otp_failed"
  | "forgot_password_otp_success"
  | "security_alert"

export interface ActivityLog {
  id: string
  type: ActivityType
  description: string
  userId?: string | null
  userEmail?: string | null
  performedBy: string // Admin email who performed the action
  performedByName?: string | null
  metadata?: Record<string, any>
  createdAt: Date
}

/**
 * Create an activity log entry
 */
export async function createActivityLog(data: {
  type: ActivityType
  description: string
  userId?: string | null
  userEmail?: string | null
  performedBy: string
  performedByName?: string | null
  metadata?: Record<string, any>
}): Promise<void> {
  const db = getFirestoreClient()
  const now = new Date()

  const logData = {
    type: data.type,
    description: data.description,
    userId: data.userId || null,
    userEmail: data.userEmail || null,
    performedBy: data.performedBy,
    performedByName: data.performedByName || null,
    metadata: data.metadata || {},
    createdAt: now,
  }

  await db.collection("activityLogs").add(logData)
}

/**
 * Log security event for forgot password attempts
 */
export async function logSecurityEvent(data: {
  type: "forgot_password_request" | "forgot_password_otp_failed" | "forgot_password_otp_success" | "security_alert"
  description: string
  userEmail: string
  ipAddress: string
  userAgent: string
  metadata?: Record<string, any>
}): Promise<void> {
  const db = getFirestoreClient()
  const now = new Date()

  const logData = {
    type: data.type,
    description: data.description,
    userEmail: data.userEmail,
    performedBy: "system",
    performedByName: null,
    metadata: {
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      ...data.metadata,
    },
    createdAt: now,
  }

  await db.collection("activityLogs").add(logData)
}

/**
 * Check if a forgot password request is from a suspicious IP/device
 * Returns true if this appears to be suspicious activity
 */
export async function isSuspiciousForgotPasswordRequest(email: string, ipAddress: string, userAgent: string): Promise<boolean> {
  const db = getFirestoreClient()

  try {
    // Simplified check: if user has never successfully reset password before, consider suspicious
    // This avoids complex queries that require indexes
    const successQuery = db.collection("activityLogs")
      .where("type", "==", "forgot_password_otp_success")
      .where("userEmail", "==", email)
      .limit(1)

    const successSnapshot = await successQuery.get()

    // If no successful password resets ever, this might be suspicious
    return successSnapshot.empty
  } catch (error) {
    // If query fails, err on the side of caution
    if (process.env.NODE_ENV === "development") {
      console.error("Error checking suspicious activity:", error)
    }
    return true
  }
}
export async function getActivityLogs(options?: {
  limit?: number
  type?: ActivityType
  userId?: string
  startDate?: Date
  endDate?: Date
}): Promise<ActivityLog[]> {
  const db = getFirestoreClient()
  let query: FirebaseFirestore.Query = db.collection("activityLogs")

  // If filtering by type, we can't use orderBy in the query (requires composite index)
  // So we'll fetch and sort in memory instead
  const needsInMemorySort = !!options?.type

  if (options?.type) {
    query = query.where("type", "==", options.type)
  }

  if (options?.userId && !needsInMemorySort) {
    query = query.where("userId", "==", options.userId)
  }

  if (options?.startDate && !needsInMemorySort) {
    query = query.where("createdAt", ">=", options.startDate)
  }

  if (options?.endDate && !needsInMemorySort) {
    query = query.where("createdAt", "<=", options.endDate)
  }

  // Only use orderBy if not filtering by type (to avoid composite index requirement)
  if (!needsInMemorySort) {
    query = query.orderBy("createdAt", "desc")
  }

  // Don't apply limit in query if we need in-memory sorting
  if (options?.limit && !needsInMemorySort) {
    query = query.limit(options.limit)
  }

  const snapshot = await query.get()

  // Convert to array
  let logs = snapshot.docs.map((doc) => {
    const data = doc.data()
    return {
      id: doc.id,
      type: data.type as ActivityType,
      description: data.description,
      userId: data.userId || null,
      userEmail: data.userEmail || null,
      performedBy: data.performedBy,
      performedByName: data.performedByName || null,
      metadata: data.metadata || {},
      createdAt: data.createdAt?.toDate() || new Date(),
    }
  })

  // Apply in-memory operations if we filtered by type
  if (needsInMemorySort) {
    // Sort by createdAt desc
    logs.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

    // Apply additional filters in memory
    if (options?.userId) {
      logs = logs.filter((log) => log.userId === options.userId)
    }

    if (options?.startDate) {
      logs = logs.filter((log) => log.createdAt >= options.startDate!)
    }

    if (options?.endDate) {
      logs = logs.filter((log) => log.createdAt <= options.endDate!)
    }

    // Apply limit after filtering
    if (options?.limit) {
      logs = logs.slice(0, options.limit)
    }
  }

  return logs
}

/**
 * Account Lockout Management
 * Tracks failed login attempts and temporarily locks accounts
 */

export interface AccountLockout {
  email: string
  failedAttempts: number
  lockedUntil: Date | null
  lastFailedAttempt: Date
}

export interface FailedLoginAttemptResult {
  failedAttempts: number
  lockedUntil: Date | null
  isNowLocked: boolean
  lockoutDurationMs: number | null
}

/**
 * Record a failed login attempt
 * Returns lockout status details for UI and auditing
 */
export async function recordFailedLoginAttempt(email: string): Promise<FailedLoginAttemptResult> {
  const db = getFirestoreClient()
  const MAX_ATTEMPTS = 6
  const FAILED_ATTEMPT_RESET_MS = 24 * 60 * 60 * 1000 // 24 hours
  const LOCKOUT_SCHEDULE_MS: Record<number, number> = {
    3: 30 * 1000,
    4: 5 * 60 * 1000,
    5: 15 * 60 * 1000,
    6: 60 * 60 * 1000,
  }

  const now = new Date()
  const lockoutKey = `account-lockout-${email}`
  const docRef = db.collection("accountLockouts").doc(lockoutKey)
  const doc = await docRef.get()

  let lockout = doc.data() as {
    failedAttempts: number
    lockedUntil: { toDate: () => Date } | null
    lastFailedAttempt: { toDate: () => Date }
  } | null

  const lastFailedAttempt = lockout?.lastFailedAttempt?.toDate?.()
  const isStaleFailure =
    lastFailedAttempt && now.getTime() - lastFailedAttempt.getTime() > FAILED_ATTEMPT_RESET_MS

  const lockoutExpired =
    lockout?.lockedUntil &&
    lockout.lockedUntil.toDate?.() &&
    now > lockout.lockedUntil.toDate()

  if (lockoutExpired) {
    await docRef.update({ lockedUntil: null })
    lockout = {
      failedAttempts: lockout?.failedAttempts ?? 0,
      lockedUntil: null,
      lastFailedAttempt: lockout?.lastFailedAttempt ?? { toDate: () => now },
    }
  }

  if (isStaleFailure) {
    lockout = null
  }

  // If no existing lockout record, create one
  if (!lockout) {
    await docRef.set({
      email,
      failedAttempts: 1,
      lockedUntil: null,
      lastFailedAttempt: now,
    })
    return {
      failedAttempts: 1,
      lockedUntil: null,
      isNowLocked: false,
      lockoutDurationMs: null,
    }
  }

  // Increment failed attempts
  const newFailedAttempts = lockout.failedAttempts + 1

  const lockoutDurationMs =
    newFailedAttempts >= MAX_ATTEMPTS
      ? LOCKOUT_SCHEDULE_MS[MAX_ATTEMPTS]
      : LOCKOUT_SCHEDULE_MS[newFailedAttempts]

  const lockedUntil = lockoutDurationMs ? new Date(now.getTime() + lockoutDurationMs) : null
  const isNowLocked = Boolean(lockedUntil)

  await docRef.update({
    failedAttempts: newFailedAttempts,
    lockedUntil,
    lastFailedAttempt: now,
  })

  return {
    failedAttempts: newFailedAttempts,
    lockedUntil,
    isNowLocked,
    lockoutDurationMs: lockoutDurationMs ?? null,
  }
}

/**
 * Check if an account is locked
 */
export async function isAccountLocked(email: string): Promise<{
  locked: boolean
  lockedUntil: Date | null
  failedAttempts: number
}> {
  const db = getFirestoreClient()
  const lockoutKey = `account-lockout-${email}`
  const doc = await db.collection("accountLockouts").doc(lockoutKey).get()

  const now = new Date()
  const lockout = doc.data() as {
    failedAttempts: number
    lockedUntil: { toDate: () => Date } | null
    lastFailedAttempt?: { toDate: () => Date }
  } | null

  if (!lockout) {
    return {
      locked: false,
      lockedUntil: null,
      failedAttempts: 0,
    }
  }

  // Check if lockout has expired
  const lockedUntil = lockout.lockedUntil?.toDate?.()
  if (lockedUntil && now > lockedUntil) {
    await db.collection("accountLockouts").doc(lockoutKey).update({ lockedUntil: null })
    return {
      locked: false,
      lockedUntil: null,
      failedAttempts: lockout.failedAttempts,
    }
  }

  const lastFailedAttempt = lockout.lastFailedAttempt?.toDate?.()
  if (lastFailedAttempt && now.getTime() - lastFailedAttempt.getTime() > 24 * 60 * 60 * 1000) {
    await db.collection("accountLockouts").doc(lockoutKey).delete()
    return {
      locked: false,
      lockedUntil: null,
      failedAttempts: 0,
    }
  }

  return {
    locked: !!lockedUntil,
    lockedUntil: lockedUntil || null,
    failedAttempts: lockout.failedAttempts,
  }
}

/**
 * Clear failed login attempts for a user (called on successful login)
 */
export async function clearFailedLoginAttempts(email: string): Promise<void> {
  const db = getFirestoreClient()
  const lockoutKey = `account-lockout-${email}`
  await db.collection("accountLockouts").doc(lockoutKey).delete()
}

/** Lockout schedule and limits (shared by email and IP/device lockout) */
const LOCKOUT_MAX_ATTEMPTS = 6
const LOCKOUT_FAILED_ATTEMPT_RESET_MS = 24 * 60 * 60 * 1000 // 24 hours
const LOCKOUT_SCHEDULE_MS: Record<number, number> = {
  3: 30 * 1000,
  4: 5 * 60 * 1000,
  5: 15 * 60 * 1000,
  6: 60 * 60 * 1000,
}

/**
 * Record a failed login attempt for a single key (IP or device).
 * Used internally for per-IP and per-device lockout.
 */
async function recordFailedLoginAttemptForKey(
  docKey: string,
): Promise<FailedLoginAttemptResult> {
  const db = getFirestoreClient()
  const now = new Date()
  const docRef = db.collection("accountLockouts").doc(docKey)
  const doc = await docRef.get()

  let lockout = doc.data() as {
    failedAttempts: number
    lockedUntil: { toDate: () => Date } | null
    lastFailedAttempt: { toDate: () => Date }
  } | null

  const lastFailedAttempt = lockout?.lastFailedAttempt?.toDate?.()
  const isStaleFailure =
    lastFailedAttempt &&
    now.getTime() - lastFailedAttempt.getTime() > LOCKOUT_FAILED_ATTEMPT_RESET_MS

  const lockoutExpired =
    lockout?.lockedUntil &&
    lockout.lockedUntil.toDate?.() &&
    now > lockout.lockedUntil.toDate()

  if (lockoutExpired) {
    await docRef.update({ lockedUntil: null })
    lockout = {
      failedAttempts: lockout?.failedAttempts ?? 0,
      lockedUntil: null,
      lastFailedAttempt: lockout?.lastFailedAttempt ?? { toDate: () => now },
    }
  }

  if (isStaleFailure) {
    lockout = null
  }

  if (!lockout) {
    await docRef.set({
      failedAttempts: 1,
      lockedUntil: null,
      lastFailedAttempt: now,
    })
    return {
      failedAttempts: 1,
      lockedUntil: null,
      isNowLocked: false,
      lockoutDurationMs: null,
    }
  }

  const newFailedAttempts = lockout.failedAttempts + 1
  const lockoutDurationMs =
    newFailedAttempts >= LOCKOUT_MAX_ATTEMPTS
      ? LOCKOUT_SCHEDULE_MS[LOCKOUT_MAX_ATTEMPTS]
      : LOCKOUT_SCHEDULE_MS[newFailedAttempts]
  const lockedUntil = lockoutDurationMs ? new Date(now.getTime() + lockoutDurationMs) : null

  await docRef.update({
    failedAttempts: newFailedAttempts,
    lockedUntil,
    lastFailedAttempt: now,
  })

  return {
    failedAttempts: newFailedAttempts,
    lockedUntil,
    isNowLocked: Boolean(lockedUntil),
    lockoutDurationMs: lockoutDurationMs ?? null,
  }
}

/**
 * Check if a single key (IP or device) is locked.
 */
async function isKeyLocked(docKey: string): Promise<{
  locked: boolean
  lockedUntil: Date | null
  failedAttempts: number
}> {
  const db = getFirestoreClient()
  const doc = await db.collection("accountLockouts").doc(docKey).get()
  const now = new Date()
  const lockout = doc.data() as {
    failedAttempts: number
    lockedUntil: { toDate: () => Date } | null
    lastFailedAttempt?: { toDate: () => Date }
  } | null

  if (!lockout) {
    return { locked: false, lockedUntil: null, failedAttempts: 0 }
  }

  const lockedUntil = lockout.lockedUntil?.toDate?.()
  if (lockedUntil && now > lockedUntil) {
    await db.collection("accountLockouts").doc(docKey).update({ lockedUntil: null })
    return {
      locked: false,
      lockedUntil: null,
      failedAttempts: lockout.failedAttempts,
    }
  }

  const lastFailedAttempt = lockout.lastFailedAttempt?.toDate?.()
  if (
    lastFailedAttempt &&
    now.getTime() - lastFailedAttempt.getTime() > LOCKOUT_FAILED_ATTEMPT_RESET_MS
  ) {
    await db.collection("accountLockouts").doc(docKey).delete()
    return { locked: false, lockedUntil: null, failedAttempts: 0 }
  }

  return {
    locked: !!lockedUntil,
    lockedUntil: lockedUntil || null,
    failedAttempts: lockout.failedAttempts,
  }
}

function ipLockoutDocKey(ip: string): string {
  const normalized = (ip || "unknown").trim().slice(0, 256)
  const hash = createHash("sha256").update(normalized).digest("hex").slice(0, 32)
  return `ip-lockout-${hash}`
}

function deviceLockoutDocKey(deviceKey: string): string {
  const safe = (deviceKey || "unknown").replace(/[^a-f0-9]/gi, "").slice(0, 64)
  return `device-lockout-${safe || "unknown"}`
}

/**
 * Record a failed login attempt by this IP and device (not by email).
 * Call this on invalid password / invalid user so lockout is per-IP and per-device.
 */
export async function recordFailedLoginAttemptByIpAndDevice(
  ip: string,
  deviceKey: string,
): Promise<FailedLoginAttemptResult> {
  const ipKey = ipLockoutDocKey(ip)
  const deviceKeyDoc = deviceLockoutDocKey(deviceKey)

  const [resultIp, resultDevice] = await Promise.all([
    recordFailedLoginAttemptForKey(ipKey),
    recordFailedLoginAttemptForKey(deviceKeyDoc),
  ])

  const lockedUntil =
    resultIp.lockedUntil && resultDevice.lockedUntil
      ? resultIp.lockedUntil > resultDevice.lockedUntil
        ? resultIp.lockedUntil
        : resultDevice.lockedUntil
      : resultIp.lockedUntil ?? resultDevice.lockedUntil ?? null

  return {
    failedAttempts: Math.max(resultIp.failedAttempts, resultDevice.failedAttempts),
    lockedUntil,
    isNowLocked: resultIp.isNowLocked || resultDevice.isNowLocked,
    lockoutDurationMs: resultIp.lockoutDurationMs ?? resultDevice.lockoutDurationMs ?? null,
  }
}

/**
 * Check if this IP or this device is locked (per-IP and per-device lockout).
 */
export async function isLoginBlockedByIpOrDevice(
  ip: string,
  deviceKey: string,
): Promise<{
  locked: boolean
  lockedUntil: Date | null
  failedAttempts: number
}> {
  const ipKey = ipLockoutDocKey(ip)
  const deviceKeyDoc = deviceLockoutDocKey(deviceKey)

  const [ipStatus, deviceStatus] = await Promise.all([
    isKeyLocked(ipKey),
    isKeyLocked(deviceKeyDoc),
  ])

  const locked = ipStatus.locked || deviceStatus.locked
  const lockedUntil =
    ipStatus.lockedUntil && deviceStatus.lockedUntil
      ? ipStatus.lockedUntil > deviceStatus.lockedUntil
        ? ipStatus.lockedUntil
        : deviceStatus.lockedUntil
      : ipStatus.lockedUntil ?? deviceStatus.lockedUntil ?? null

  return {
    locked,
    lockedUntil,
    failedAttempts: Math.max(ipStatus.failedAttempts, deviceStatus.failedAttempts),
  }
}

/**
 * Clear failed login attempts for this IP and device (on successful login).
 */
export async function clearFailedLoginAttemptsByIpAndDevice(
  ip: string,
  deviceKey: string,
): Promise<void> {
  const db = getFirestoreClient()
  const ipKey = ipLockoutDocKey(ip)
  const deviceKeyDoc = deviceLockoutDocKey(deviceKey)
  await Promise.all([
    db.collection("accountLockouts").doc(ipKey).delete(),
    db.collection("accountLockouts").doc(deviceKeyDoc).delete(),
  ])
}

/**
 * OTP Lockout Management
 * Tracks failed OTP verification attempts per purpose
 */

export type OtpLockoutPurpose = "login" | "signup" | "forgot-password" | "admin"

export interface OtpLockoutStatus {
  locked: boolean
  lockedUntil: Date | null
  failedAttempts: number
  attemptsRemaining: number
}

interface OtpLockoutConfig {
  maxAttempts: number
  lockoutDurationMs: number
}

const DEFAULT_OTP_LOCKOUT_CONFIG: OtpLockoutConfig = {
  maxAttempts: 5,
  lockoutDurationMs: 15 * 60 * 1000,
}

const getOtpLockoutDocId = (email: string, purpose: OtpLockoutPurpose): string => {
  return `otp-lockout-${purpose}-${email.toLowerCase().trim()}`
}

const buildOtpLockoutStatus = (
  lockedUntil: Date | null,
  failedAttempts: number,
  config: OtpLockoutConfig
): OtpLockoutStatus => {
  const safeFailedAttempts = Math.max(0, failedAttempts || 0)
  const attemptsRemaining = Math.max(0, config.maxAttempts - safeFailedAttempts)
  return {
    locked: Boolean(lockedUntil),
    lockedUntil,
    failedAttempts: safeFailedAttempts,
    attemptsRemaining,
  }
}

/**
 * Check if an OTP lockout is active
 */
export async function getOtpLockoutStatus(
  email: string,
  purpose: OtpLockoutPurpose,
  config: Partial<OtpLockoutConfig> = {}
): Promise<OtpLockoutStatus> {
  const db = getFirestoreClient()
  const finalConfig = { ...DEFAULT_OTP_LOCKOUT_CONFIG, ...config }
  const docId = getOtpLockoutDocId(email, purpose)
  const docRef = db.collection("otpLockouts").doc(docId)
  const doc = await docRef.get()

  const now = new Date()
  const lockout = doc.data() as {
    failedAttempts: number
    lockedUntil: { toDate: () => Date } | null
  } | null

  if (!lockout) {
    return buildOtpLockoutStatus(null, 0, finalConfig)
  }

  const lockedUntil = lockout.lockedUntil?.toDate?.() || null
  if (lockedUntil && now > lockedUntil) {
    await docRef.delete()
    return buildOtpLockoutStatus(null, 0, finalConfig)
  }

  return buildOtpLockoutStatus(lockedUntil, lockout.failedAttempts || 0, finalConfig)
}

/**
 * Record a failed OTP attempt and apply lockout if needed
 */
export async function recordFailedOtpAttempt(
  email: string,
  purpose: OtpLockoutPurpose,
  config: Partial<OtpLockoutConfig> = {}
): Promise<OtpLockoutStatus> {
  const db = getFirestoreClient()
  const finalConfig = { ...DEFAULT_OTP_LOCKOUT_CONFIG, ...config }
  const now = new Date()
  const docId = getOtpLockoutDocId(email, purpose)
  const docRef = db.collection("otpLockouts").doc(docId)
  const doc = await docRef.get()

  const lockout = doc.data() as {
    failedAttempts: number
    lockedUntil: { toDate: () => Date } | null
  } | null

  const currentLockedUntil = lockout?.lockedUntil?.toDate?.() || null
  if (currentLockedUntil && now > currentLockedUntil) {
    await docRef.delete()
    return recordFailedOtpAttempt(email, purpose, finalConfig)
  }

  const failedAttempts = (lockout?.failedAttempts || 0) + 1
  let lockedUntil: Date | null = currentLockedUntil

  if (failedAttempts >= finalConfig.maxAttempts) {
    lockedUntil = new Date(now.getTime() + finalConfig.lockoutDurationMs)
  }

  await docRef.set(
    {
      email: email.toLowerCase().trim(),
      purpose,
      failedAttempts,
      lockedUntil,
      lastFailedAttempt: now,
    },
    { merge: true }
  )

  return buildOtpLockoutStatus(lockedUntil, failedAttempts, finalConfig)
}

/**
 * Clear OTP lockout for a user and purpose
 */
export async function clearOtpLockout(
  email: string,
  purpose: OtpLockoutPurpose
): Promise<void> {
  const db = getFirestoreClient()
  const docId = getOtpLockoutDocId(email, purpose)
  await db.collection("otpLockouts").doc(docId).delete()
}

/**
 * Create a new user in Firestore
 */
export async function createUser(data: {
  email: string
  passwordHash?: string
  name?: string | null
  image?: string | null
  profile?: string | null
  emailVerified?: boolean
  role?: "user" | "admin"
  tosAccepted?: boolean
  tosAcceptedAt?: string | Date
}): Promise<User> {
  const db = getFirestoreClient()
  const now = new Date()

  const userData = {
    email: data.email.toLowerCase().trim(),
    emailVerified: data.emailVerified ?? false,
    passwordHash: data.passwordHash || null,
    name: data.name || null,
    image: data.image || null,
    profile: data.profile || null,
    role: data.role || "user",
    otpEnabled: true,
    trashAutoDeleteEnabled: true,
    trashAutoDeleteDays: 30,
    trashDeletionMode: "timed",
    quizSimilarityThreshold: 0.8,
    quizLenienceThreshold: 0.35,
    customCategories: [],
    tosAccepted: data.tosAccepted ?? false,
    tosAcceptedAt: data.tosAcceptedAt ?? null,
    createdAt: now,
    updatedAt: now,
  }

  // Use email as document ID for easier lookups
  const userRef = db.collection("users").doc(userData.email)
  await userRef.set(userData)

  return {
    id: userRef.id,
    email: userData.email,
    emailVerified: userData.emailVerified,
    passwordHash: userData.passwordHash || undefined,
    name: userData.name,
    image: userData.image,
    profile: userData.profile,
    role: userData.role,
    otpEnabled: userData.otpEnabled,
    trashDeletionMode: userData.trashDeletionMode as "timed" | "manual" | "immediate",
    quizSimilarityThreshold: userData.quizSimilarityThreshold,
    quizLenienceThreshold: userData.quizLenienceThreshold,
    customCategories: Array.isArray(userData.customCategories) ? userData.customCategories : [],
    tosAccepted: userData.tosAccepted,
    tosAcceptedAt: userData.tosAcceptedAt ? new Date(userData.tosAcceptedAt) : undefined,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Get user by email
 */
export async function getUserByEmail(email: string): Promise<User | null> {
  const db = getFirestoreClient()
  const normalizedEmail = email.toLowerCase().trim()

  const userDoc = await db.collection("users").doc(normalizedEmail).get()

  if (!userDoc.exists) {
    return null
  }

  const data = userDoc.data()!
  return {
    id: userDoc.id,
    email: data.email,
    emailVerified: data.emailVerified ?? false,
    passwordHash: data.passwordHash,
    name: data.name,
    image: data.image,
    profile: data.profile,
    role: data.role || "user",
    verificationRejected: data.verificationRejected ?? false,
    otpEnabled: data.otpEnabled ?? false,
    trashAutoDeleteEnabled: data.trashAutoDeleteEnabled ?? true,
    trashAutoDeleteDays: typeof data.trashAutoDeleteDays === "number" ? data.trashAutoDeleteDays : 30,
    trashDeletionMode: resolveTrashDeletionMode(data),
    quizSimilarityThreshold: typeof data.quizSimilarityThreshold === "number" ? data.quizSimilarityThreshold : 0.8,
    quizLenienceThreshold: typeof data.quizLenienceThreshold === "number" ? data.quizLenienceThreshold : 0.35,
    tosAccepted: data.tosAccepted ?? false,
    tosAcceptedAt: data.tosAcceptedAt ? (data.tosAcceptedAt.toDate ? data.tosAcceptedAt.toDate() : new Date(data.tosAcceptedAt)) : undefined,
    customCategories: Array.isArray(data.customCategories) ? data.customCategories : [],
    createdAt: data.createdAt?.toDate() || new Date(),
    updatedAt: data.updatedAt?.toDate() || new Date(),
  }
}

/**
 * Get user by ID
 */
export async function getUserById(id: string): Promise<User | null> {
  const db = getFirestoreClient()
  const userDoc = await db.collection("users").doc(id).get()

  if (!userDoc.exists) {
    return null
  }

  const data = userDoc.data()!
  return {
    id: userDoc.id,
    email: data.email,
    emailVerified: data.emailVerified ?? false,
    passwordHash: data.passwordHash,
    name: data.name,
    image: data.image,
    profile: data.profile,
    role: data.role || "user",
    verificationRejected: data.verificationRejected ?? false,
    otpEnabled: data.otpEnabled ?? false,
    trashAutoDeleteEnabled: data.trashAutoDeleteEnabled ?? true,
    trashAutoDeleteDays: typeof data.trashAutoDeleteDays === "number" ? data.trashAutoDeleteDays : 30,
    trashDeletionMode: resolveTrashDeletionMode(data),
    quizSimilarityThreshold: typeof data.quizSimilarityThreshold === "number" ? data.quizSimilarityThreshold : 0.8,
    quizLenienceThreshold: typeof data.quizLenienceThreshold === "number" ? data.quizLenienceThreshold : 0.35,
    tosAccepted: data.tosAccepted ?? false,
    tosAcceptedAt: data.tosAcceptedAt ? (data.tosAcceptedAt.toDate ? data.tosAcceptedAt.toDate() : new Date(data.tosAcceptedAt)) : undefined,
    customCategories: Array.isArray(data.customCategories) ? data.customCategories : [],
    createdAt: data.createdAt?.toDate() || new Date(),
    updatedAt: data.updatedAt?.toDate() || new Date(),
  }
}

/**
 * Update user
 */
export async function updateUser(
  id: string,
  data: Partial<Omit<User, "id" | "createdAt">>
): Promise<User> {
  const db = getFirestoreClient()
  const userRef = db.collection("users").doc(id)

  const updateData = {
    ...data,
    updatedAt: new Date(),
  }

  await userRef.update(updateData)

  const updatedDoc = await userRef.get()
  const userData = updatedDoc.data()!

  return {
    id: updatedDoc.id,
    email: userData.email,
    emailVerified: userData.emailVerified ?? false,
    passwordHash: userData.passwordHash,
    name: userData.name,
    image: userData.image,
    profile: userData.profile,
    role: userData.role || "user",
    verificationRejected: userData.verificationRejected ?? false,
    otpEnabled: userData.otpEnabled ?? false,
    trashAutoDeleteEnabled: userData.trashAutoDeleteEnabled ?? true,
    trashAutoDeleteDays: typeof userData.trashAutoDeleteDays === "number" ? userData.trashAutoDeleteDays : 30,
    trashDeletionMode: resolveTrashDeletionMode(userData),
    quizSimilarityThreshold: typeof userData.quizSimilarityThreshold === "number" ? userData.quizSimilarityThreshold : 0.8,
    quizLenienceThreshold: typeof userData.quizLenienceThreshold === "number" ? userData.quizLenienceThreshold : 0.35,
    customCategories: Array.isArray(userData.customCategories) ? userData.customCategories : [],
    tosAccepted: userData.tosAccepted ?? false,
    tosAcceptedAt: userData.tosAcceptedAt ? (userData.tosAcceptedAt.toDate ? userData.tosAcceptedAt.toDate() : new Date(userData.tosAcceptedAt)) : undefined,
    createdAt: userData.createdAt?.toDate() || new Date(),
    updatedAt: userData.updatedAt?.toDate() || new Date(),
  }
}

/**
 * Verification token interface
 */
export interface VerificationToken {
  identifier: string
  token: string
  expires: Date
  type: "email" | "password-reset" | "admin-invitation"
}

/**
 * Create verification token
 */
export async function createVerificationToken(
  data: VerificationToken
): Promise<void> {
  const db = getFirestoreClient()
  await db.collection("verificationTokens").add({
    identifier: data.identifier.toLowerCase().trim(),
    token: data.token,
    expires: data.expires,
    type: data.type,
  })
}

/**
 * Get verification token
 */
export async function getVerificationToken(
  token: string
): Promise<VerificationToken | null> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("verificationTokens")
    .where("token", "==", token)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const doc = snapshot.docs[0]
  const data = doc.data()

  return {
    identifier: data.identifier,
    token: data.token,
    expires: data.expires.toDate(),
    type: data.type,
  }
}

/**
 * Delete verification token
 */
export async function deleteVerificationToken(token: string): Promise<void> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("verificationTokens")
    .where("token", "==", token)
    .limit(1)
    .get()

  if (!snapshot.empty) {
    await snapshot.docs[0].ref.delete()
  }
}

/**
 * Delete expired verification tokens (cleanup job)
 */
export async function deleteExpiredVerificationTokens(): Promise<void> {
  const db = getFirestoreClient()
  const now = new Date()
  const snapshot = await db
    .collection("verificationTokens")
    .where("expires", "<", now)
    .get()

  const batch = db.batch()
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()
}

/**
 * Account interface (for OAuth)
 */
export interface Account {
  userId: string
  provider: string
  providerAccountId: string
  accessToken?: string
  refreshToken?: string
  expiresAt?: number
  tokenType?: string
  scope?: string
  createdAt?: Date
  updatedAt?: Date
}

/**
 * Create or update OAuth account
 */
export async function createOrUpdateAccount(
  data: Account
): Promise<void> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("accounts")
    .where("provider", "==", data.provider)
    .where("providerAccountId", "==", data.providerAccountId)
    .limit(1)
    .get()

  // Encrypt sensitive tokens before storing
  const accountData = {
    ...data,
    updatedAt: new Date(),
    // Encrypt OAuth tokens for security
    ...(data.accessToken && {
      accessToken: encryptToken(data.accessToken),
      _encryptedTokens: true, // Flag to indicate tokens are encrypted
    }),
    ...(data.refreshToken && {
      refreshToken: encryptToken(data.refreshToken),
    }),
  }

  if (snapshot.empty) {
    // Create new account
    accountData.createdAt = new Date()
    await db.collection("accounts").add(accountData)
  } else {
    // Update existing account
    await snapshot.docs[0].ref.update(accountData)
  }
}

/**
 * Get account by provider and provider account ID
 */
export async function getAccountByProvider(
  provider: string,
  providerAccountId: string
): Promise<Account | null> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("accounts")
    .where("provider", "==", provider)
    .where("providerAccountId", "==", providerAccountId)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const data = snapshot.docs[0].data()

  // Decrypt tokens if they were encrypted
  let accessToken = data.accessToken
  let refreshToken = data.refreshToken

  if (data._encryptedTokens) {
    try {
      if (accessToken) accessToken = decryptToken(accessToken)
      if (refreshToken) refreshToken = decryptToken(refreshToken)
    } catch (error) {
      console.error("Failed to decrypt OAuth tokens:", error)
      // In case of decryption failure, tokens will be null
      accessToken = undefined
      refreshToken = undefined
    }
  }

  return {
    userId: data.userId,
    provider: data.provider,
    providerAccountId: data.providerAccountId,
    accessToken,
    refreshToken,
    expiresAt: data.expiresAt,
    tokenType: data.tokenType,
    scope: data.scope,
  }
}

/**
 * Get accounts by user ID
 */
export async function getAccountsByUserId(
  userId: string
): Promise<Account[]> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("accounts")
    .where("userId", "==", userId)
    .get()

  return snapshot.docs.map((doc) => {
    const data = doc.data()
    return {
      userId: data.userId,
      provider: data.provider,
      providerAccountId: data.providerAccountId,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresAt: data.expiresAt,
      tokenType: data.tokenType,
      scope: data.scope,
    }
  })
}

/**
 * Clear OAuth tokens for a user (on logout)
 * This invalidates stored access and refresh tokens
 */
export async function clearUserTokens(userId: string): Promise<void> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("accounts")
    .where("userId", "==", userId)
    .get()

  if (snapshot.empty) {
    return
  }

  const batch = db.batch()
  snapshot.docs.forEach((doc) => {
    // Clear tokens but keep the account link
    batch.update(doc.ref, {
      accessToken: null,
      refreshToken: null,
      updatedAt: new Date(),
    })
  })
  await batch.commit()
}

/**
 * Admin OTP interface
 */
export interface AdminOTP {
  email: string
  otp: string
  expiresAt: Date
  verified: boolean
  createdAt: Date
}

/**
 * Generate and store admin OTP
 */
export async function createAdminOTP(email: string): Promise<string> {
  const db = getFirestoreClient()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000) // 10 minutes expiration

  // Generate 6-digit OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString()

  // Delete any existing OTPs for this email
  const existingSnapshot = await db
    .collection("adminOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .get()

  const batch = db.batch()
  existingSnapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()

  // Create new OTP
  await db.collection("adminOTPs").add({
    email: email.toLowerCase().trim(),
    otp,
    expiresAt,
    verified: false,
    createdAt: now,
  })

  return otp
}

/**
 * Verify admin OTP
 */
export async function verifyAdminOTP(email: string, otp: string): Promise<boolean> {
  const db = getFirestoreClient()
  const now = new Date()

  const snapshot = await db
    .collection("adminOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .where("otp", "==", otp)
    .where("verified", "==", false)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return false
  }

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt.toDate()

  // Check if OTP has expired
  if (now > expiresAt) {
    await doc.ref.delete()
    return false
  }

  // Mark OTP as verified
  await doc.ref.update({
    verified: true,
  })

  // Delete the OTP after successful verification
  await doc.ref.delete()

  return true
}

/**
 * Delete admin OTP (cleanup expired OTPs)
 */
export async function deleteExpiredAdminOTPs(): Promise<void> {
  const db = getFirestoreClient()
  const now = new Date()
  const snapshot = await db
    .collection("adminOTPs")
    .where("expiresAt", "<", now)
    .get()

  const batch = db.batch()
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()
}

/**
 * Get admin OTP by email (for checking if OTP exists)
 */
export async function getAdminOTP(email: string): Promise<AdminOTP | null> {
  const db = getFirestoreClient()
  const now = new Date()

  const snapshot = await db
    .collection("adminOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .where("verified", "==", false)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt.toDate()

  // If expired, delete and return null
  if (now > expiresAt) {
    await doc.ref.delete()
    return null
  }

  return {
    email: data.email,
    otp: data.otp,
    expiresAt,
    verified: data.verified,
    createdAt: data.createdAt.toDate(),
  }
}

/**
 * Forgot Password OTP interface
 */
export interface ForgotPasswordOTP {
  email: string
  otp: string
  expiresAt: Date
  verified: boolean
  attempts: number
  createdAt: Date
}

/**
 * Generate and store forgot password OTP
 * OTP expires in 10 minutes
 */
export async function createForgotPasswordOTP(email: string): Promise<string> {
  const db = getFirestoreClient()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000) // 10 minutes expiration

  // Generate 6-digit OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString()

  // Delete any existing OTPs for this email
  const existingSnapshot = await db
    .collection("forgotPasswordOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .get()

  const batch = db.batch()
  existingSnapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()

  // Create new OTP
  await db.collection("forgotPasswordOTPs").add({
    email: email.toLowerCase().trim(),
    otp,
    expiresAt,
    verified: false,
    attempts: 0,
    createdAt: now,
  })

  return otp
}

/**
 * Get forgot password OTP by email (for checking if OTP exists)
 */
export async function getForgotPasswordOTP(email: string): Promise<ForgotPasswordOTP | null> {
  const db = getFirestoreClient()
  const now = new Date()

  const snapshot = await db
    .collection("forgotPasswordOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .where("verified", "==", false)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt.toDate()

  // If expired, delete and return null
  if (now > expiresAt) {
    await doc.ref.delete()
    return null
  }

  return {
    email: data.email,
    otp: data.otp,
    expiresAt,
    verified: data.verified,
    attempts: data.attempts || 0,
    createdAt: data.createdAt.toDate(),
  }
}

/**
 * Verify forgot password OTP
 * Returns true if OTP is valid, false otherwise
 * Security: If no OTP exists for email, always return false with generic error
 */
export async function verifyForgotPasswordOTP(email: string, otp: string): Promise<{
  valid: boolean
  attemptsRemaining: number
}> {
  const db = getFirestoreClient()
  const now = new Date()

  // Get OTP by email
  const otpRecord = await getForgotPasswordOTP(email)

  // Security: If no OTP exists, return generic failure (don't reveal email existence)
  if (!otpRecord) {
    return { valid: false, attemptsRemaining: 0 }
  }

  // Check if OTP matches
  const snapshot = await db
    .collection("forgotPasswordOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .where("otp", "==", otp)
    .where("verified", "==", false)
    .limit(1)
    .get()

  if (snapshot.empty) {
    // Increment attempts on failure
    const doc = await db
      .collection("forgotPasswordOTPs")
      .where("email", "==", email.toLowerCase().trim())
      .where("verified", "==", false)
      .limit(1)
      .get()

    if (!doc.empty) {
      const otpDoc = doc.docs[0]
      const currentAttempts = (otpDoc.data().attempts || 0) + 1
      await otpDoc.ref.update({ attempts: currentAttempts })

      return { valid: false, attemptsRemaining: Math.max(0, 5 - currentAttempts) }
    }

    return { valid: false, attemptsRemaining: 0 }
  }

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt.toDate()

  // Check if OTP has expired
  if (now > expiresAt) {
    await doc.ref.delete()
    return { valid: false, attemptsRemaining: 0 }
  }

  // Mark OTP as verified and delete it (single-use)
  await doc.ref.delete()

  return { valid: true, attemptsRemaining: 5 }
}

/**
 * Delete forgot password OTP (cleanup after use or expiration)
 */
export async function deleteForgotPasswordOTP(email: string): Promise<void> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("forgotPasswordOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .get()

  const batch = db.batch()
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()
}

/**
 * Delete expired forgot password OTPs (cleanup job)
 */
export async function deleteExpiredForgotPasswordOTPs(): Promise<void> {
  const db = getFirestoreClient()
  const now = new Date()
  const snapshot = await db
    .collection("forgotPasswordOTPs")
    .where("expiresAt", "<", now)
    .get()

  const batch = db.batch()
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()
}

/**
 * Signup OTP interface
 */
export interface SignupOTP {
  email: string
  otp: string
  expiresAt: Date
  verified: boolean
  attempts: number
  createdAt: Date
}

/**
 * Generate and store signup OTP
 * OTP expires in 10 minutes
 */
export async function createSignupOTP(email: string): Promise<string> {
  const db = getFirestoreClient()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000)

  const otp = Math.floor(100000 + Math.random() * 900000).toString()

  const existingSnapshot = await db
    .collection("signupOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .get()

  const batch = db.batch()
  existingSnapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()

  await db.collection("signupOTPs").add({
    email: email.toLowerCase().trim(),
    otp,
    expiresAt,
    verified: false,
    attempts: 0,
    createdAt: now,
  })

  return otp
}

/**
 * Get signup OTP by email
 */
export async function getSignupOTP(email: string): Promise<SignupOTP | null> {
  const db = getFirestoreClient()
  const now = new Date()

  const snapshot = await db
    .collection("signupOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .where("verified", "==", false)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt.toDate()

  if (now > expiresAt) {
    await doc.ref.delete()
    return null
  }

  return {
    email: data.email,
    otp: data.otp,
    expiresAt,
    verified: data.verified,
    attempts: data.attempts || 0,
    createdAt: data.createdAt.toDate(),
  }
}

/**
 * Get verified signup OTP by email and code
 */
export async function getVerifiedSignupOTP(email: string, otp: string): Promise<SignupOTP | null> {
  const db = getFirestoreClient()
  const now = new Date()

  const snapshot = await db
    .collection("signupOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .where("otp", "==", otp)
    .where("verified", "==", true)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt.toDate()

  if (now > expiresAt) {
    await doc.ref.delete()
    return null
  }

  return {
    email: data.email,
    otp: data.otp,
    expiresAt,
    verified: data.verified,
    attempts: data.attempts || 0,
    createdAt: data.createdAt.toDate(),
  }
}

/**
 * Verify signup OTP
 */
export async function verifySignupOTP(email: string, otp: string): Promise<{
  valid: boolean
  attemptsRemaining: number
}> {
  const db = getFirestoreClient()
  const now = new Date()

  const otpRecord = await getSignupOTP(email)
  if (!otpRecord) {
    return { valid: false, attemptsRemaining: 0 }
  }

  const snapshot = await db
    .collection("signupOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .where("otp", "==", otp)
    .where("verified", "==", false)
    .limit(1)
    .get()

  if (snapshot.empty) {
    const doc = await db
      .collection("signupOTPs")
      .where("email", "==", email.toLowerCase().trim())
      .where("verified", "==", false)
      .limit(1)
      .get()

    if (!doc.empty) {
      const otpDoc = doc.docs[0]
      const currentAttempts = (otpDoc.data().attempts || 0) + 1
      await otpDoc.ref.update({ attempts: currentAttempts })
      return { valid: false, attemptsRemaining: Math.max(0, 5 - currentAttempts) }
    }

    return { valid: false, attemptsRemaining: 0 }
  }

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt.toDate()

  if (now > expiresAt) {
    await doc.ref.delete()
    return { valid: false, attemptsRemaining: 0 }
  }

  await doc.ref.update({ verified: true })
  return { valid: true, attemptsRemaining: 5 }
}

/**
 * Delete signup OTPs
 */
export async function deleteSignupOTPs(email: string): Promise<void> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("signupOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .get()

  const batch = db.batch()
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()
}

/**
 * Delete expired signup OTPs
 */
export async function deleteExpiredSignupOTPs(): Promise<void> {
  const db = getFirestoreClient()
  const now = new Date()
  const snapshot = await db
    .collection("signupOTPs")
    .where("expiresAt", "<", now)
    .get()

  const batch = db.batch()
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()
}

/**
 * Login OTP interface
 */
export interface LoginOTP {
  email: string
  otp: string
  expiresAt: Date
  verified: boolean
  attempts: number
  createdAt: Date
}

export interface LoginTrustedDevice {
  email: string
  tokenHash: string
  userAgentHash: string
  expiresAt: Date
  createdAt: Date
  lastUsedAt: Date
}

const hashValue = (value: string): string => {
  return createHash("sha256").update(value).digest("hex")
}

/**
 * Generate and store login OTP
 * OTP expires in 10 minutes
 */
export async function createLoginOTP(email: string): Promise<string> {
  const db = getFirestoreClient()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000)

  const otp = Math.floor(100000 + Math.random() * 900000).toString()

  const existingSnapshot = await db
    .collection("loginOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .get()

  const batch = db.batch()
  existingSnapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()

  await db.collection("loginOTPs").add({
    email: email.toLowerCase().trim(),
    otp,
    expiresAt,
    verified: false,
    attempts: 0,
    createdAt: now,
  })

  return otp
}

/**
 * Get login OTP by email
 */
export async function getLoginOTP(email: string): Promise<LoginOTP | null> {
  const db = getFirestoreClient()
  const now = new Date()

  const snapshot = await db
    .collection("loginOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .where("verified", "==", false)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt.toDate()

  if (now > expiresAt) {
    await doc.ref.delete()
    return null
  }

  return {
    email: data.email,
    otp: data.otp,
    expiresAt,
    verified: data.verified,
    attempts: data.attempts || 0,
    createdAt: data.createdAt.toDate(),
  }
}

/**
 * Verify login OTP
 */
export async function verifyLoginOTP(email: string, otp: string): Promise<{
  valid: boolean
  attemptsRemaining: number
}> {
  const db = getFirestoreClient()
  const now = new Date()

  const otpRecord = await getLoginOTP(email)
  if (!otpRecord) {
    return { valid: false, attemptsRemaining: 0 }
  }

  const snapshot = await db
    .collection("loginOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .where("otp", "==", otp)
    .where("verified", "==", false)
    .limit(1)
    .get()

  if (snapshot.empty) {
    const doc = await db
      .collection("loginOTPs")
      .where("email", "==", email.toLowerCase().trim())
      .where("verified", "==", false)
      .limit(1)
      .get()

    if (!doc.empty) {
      const otpDoc = doc.docs[0]
      const currentAttempts = (otpDoc.data().attempts || 0) + 1
      await otpDoc.ref.update({ attempts: currentAttempts })
      return { valid: false, attemptsRemaining: Math.max(0, 5 - currentAttempts) }
    }

    return { valid: false, attemptsRemaining: 0 }
  }

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt.toDate()

  if (now > expiresAt) {
    await doc.ref.delete()
    return { valid: false, attemptsRemaining: 0 }
  }

  await doc.ref.delete()
  return { valid: true, attemptsRemaining: 5 }
}

/**
 * Delete login OTPs
 */
export async function deleteLoginOTPs(email: string): Promise<void> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("loginOTPs")
    .where("email", "==", email.toLowerCase().trim())
    .get()

  const batch = db.batch()
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()
}

/**
 * Delete expired login OTPs
 */
export async function deleteExpiredLoginOTPs(): Promise<void> {
  const db = getFirestoreClient()
  const now = new Date()
  const snapshot = await db
    .collection("loginOTPs")
    .where("expiresAt", "<", now)
    .get()

  const batch = db.batch()
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref)
  })
  await batch.commit()
}

/**
 * Create a trusted device record for login OTP skip
 */
export async function createLoginTrustedDevice(
  email: string,
  token: string,
  userAgent: string,
  trustDays = 7,
): Promise<Date> {
  const db = getFirestoreClient()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + trustDays * 24 * 60 * 60 * 1000)

  await db.collection("loginTrustedDevices").add({
    email: email.toLowerCase().trim(),
    tokenHash: hashValue(token),
    userAgentHash: hashValue(userAgent || "unknown"),
    expiresAt,
    createdAt: now,
    lastUsedAt: now,
  })

  return expiresAt
}

/**
 * Validate a trusted device token for login OTP skip
 */
export async function isTrustedLoginDevice(
  email: string,
  token: string,
  userAgent: string,
): Promise<boolean> {
  if (!token) return false

  const db = getFirestoreClient()
  const normalizedEmail = email.toLowerCase().trim()
  const tokenHash = hashValue(token)

  const snapshot = await db
    .collection("loginTrustedDevices")
    .where("email", "==", normalizedEmail)
    .where("tokenHash", "==", tokenHash)
    .limit(1)
    .get()

  if (snapshot.empty) return false

  const doc = snapshot.docs[0]
  const data = doc.data()
  const expiresAt = data.expiresAt?.toDate?.() ?? new Date(data.expiresAt)

  if (new Date() > expiresAt) {
    await doc.ref.delete()
    return false
  }

  const expectedUserAgentHash = hashValue(userAgent || "unknown")
  if (data.userAgentHash !== expectedUserAgentHash) {
    return false
  }

  await doc.ref.update({ lastUsedAt: new Date() })
  return true
}

/**
 * Delete trusted device records for a user
 */
export async function deleteLoginTrustedDevices(email: string): Promise<void> {
  const db = getFirestoreClient()
  const normalizedEmail = email.toLowerCase().trim()
  const snapshot = await db
    .collection("loginTrustedDevices")
    .where("email", "==", normalizedEmail)
    .get()

  if (snapshot.empty) return

  const batch = db.batch()
  snapshot.docs.forEach((doc) => batch.delete(doc.ref))
  await batch.commit()
}

/**
 * Admin Invitation interface
 */
export interface AdminInvitation {
  id: string
  email: string
  status: "pending" | "accepted" | "declined" | "approved" | "rejected"
  invitedBy: string // Admin email who sent the invitation
  invitedByName?: string | null
  invitationToken: string
  expiresAt: Date
  respondedAt?: Date | null
  approvedAt?: Date | null
  approvedBy?: string | null
  approvedByName?: string | null
  createdAt: Date
  updatedAt: Date
}

/**
 * Create an admin invitation
 */
export async function createAdminInvitation(data: {
  email: string
  invitationToken: string
  expiresAt: Date
  invitedBy: string
  invitedByName?: string | null
}): Promise<AdminInvitation> {
  const db = getFirestoreClient()
  const now = new Date()

  const invitationData = {
    email: data.email.toLowerCase().trim(),
    status: "pending" as const,
    invitedBy: data.invitedBy,
    invitedByName: data.invitedByName || null,
    invitationToken: data.invitationToken,
    expiresAt: data.expiresAt,
    respondedAt: null,
    approvedAt: null,
    approvedBy: null,
    approvedByName: null,
    createdAt: now,
    updatedAt: now,
  }

  const docRef = await db.collection("adminInvitations").add(invitationData)

  return {
    id: docRef.id,
    ...invitationData,
  }
}

/**
 * Get admin invitation by token
 */
export async function getAdminInvitationByToken(
  token: string
): Promise<AdminInvitation | null> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("adminInvitations")
    .where("invitationToken", "==", token)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const doc = snapshot.docs[0]
  const data = doc.data()

  return {
    id: doc.id,
    email: data.email,
    status: data.status,
    invitedBy: data.invitedBy,
    invitedByName: data.invitedByName || null,
    invitationToken: data.invitationToken,
    expiresAt: data.expiresAt.toDate(),
    respondedAt: data.respondedAt?.toDate() || null,
    approvedAt: data.approvedAt?.toDate() || null,
    approvedBy: data.approvedBy || null,
    approvedByName: data.approvedByName || null,
    createdAt: data.createdAt.toDate(),
    updatedAt: data.updatedAt.toDate(),
  }
}

/**
 * Get admin invitation by email (most recent)
 */
export async function getAdminInvitationByEmail(
  email: string
): Promise<AdminInvitation | null> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("adminInvitations")
    .where("email", "==", email.toLowerCase().trim())
    .orderBy("createdAt", "desc")
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const doc = snapshot.docs[0]
  const data = doc.data()

  return {
    id: doc.id,
    email: data.email,
    status: data.status,
    invitedBy: data.invitedBy,
    invitedByName: data.invitedByName || null,
    invitationToken: data.invitationToken,
    expiresAt: data.expiresAt.toDate(),
    respondedAt: data.respondedAt?.toDate() || null,
    approvedAt: data.approvedAt?.toDate() || null,
    approvedBy: data.approvedBy || null,
    approvedByName: data.approvedByName || null,
    createdAt: data.createdAt.toDate(),
    updatedAt: data.updatedAt.toDate(),
  }
}

/**
 * Update admin invitation status
 */
export async function updateAdminInvitation(
  invitationId: string,
  data: {
    status?: "pending" | "accepted" | "declined" | "approved" | "rejected"
    respondedAt?: Date | null
    approvedAt?: Date | null
    approvedBy?: string | null
    approvedByName?: string | null
  }
): Promise<AdminInvitation> {
  const db = getFirestoreClient()
  const docRef = db.collection("adminInvitations").doc(invitationId)

  const updateData = {
    ...data,
    updatedAt: new Date(),
  }

  await docRef.update(updateData)

  const updatedDoc = await docRef.get()
  const invitationData = updatedDoc.data()!

  return {
    id: updatedDoc.id,
    email: invitationData.email,
    status: invitationData.status,
    invitedBy: invitationData.invitedBy,
    invitedByName: invitationData.invitedByName || null,
    invitationToken: invitationData.invitationToken,
    expiresAt: invitationData.expiresAt.toDate(),
    respondedAt: invitationData.respondedAt?.toDate() || null,
    approvedAt: invitationData.approvedAt?.toDate() || null,
    approvedBy: invitationData.approvedBy || null,
    approvedByName: invitationData.approvedByName || null,
    createdAt: invitationData.createdAt.toDate(),
    updatedAt: invitationData.updatedAt.toDate(),
  }
}

/**
 * Get all admin invitations
 */
export async function getAllAdminInvitations(): Promise<AdminInvitation[]> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("adminInvitations")
    .orderBy("createdAt", "desc")
    .get()

  return snapshot.docs.map((doc) => {
    const data = doc.data()
    return {
      id: doc.id,
      email: data.email,
      status: data.status,
      invitedBy: data.invitedBy,
      invitedByName: data.invitedByName || null,
      invitationToken: data.invitationToken,
      expiresAt: data.expiresAt.toDate(),
      respondedAt: data.respondedAt?.toDate() || null,
      approvedAt: data.approvedAt?.toDate() || null,
      approvedBy: data.approvedBy || null,
      approvedByName: data.approvedByName || null,
      createdAt: data.createdAt.toDate(),
      updatedAt: data.updatedAt.toDate(),
    }
  })
}

/**
 * Chat Session interface
 */
export interface ChatMessage {
  role: "user" | "assistant"
  content: string
}

export interface ChatSession {
  id: string
  userId: string
  title: string
  messages: ChatMessage[]
  createdAt: Date
  updatedAt: Date
}

/**
 * Create a new chat session
 */
export async function createChatSession(data: {
  userId: string
  title: string
  messages: ChatMessage[]
}): Promise<ChatSession> {
  const db = getFirestoreClient()
  const now = new Date()

  const sessionData = {
    userId: data.userId,
    title: data.title,
    messages: data.messages,
    createdAt: now,
    updatedAt: now,
  }

  const docRef = await db.collection("chatSessions").add(sessionData)

  return {
    id: docRef.id,
    ...sessionData,
  }
}

/**
 * Get all chat sessions for a user
 */
export async function getChatSessionsByUserId(userId: string): Promise<ChatSession[]> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("chatSessions")
    .where("userId", "==", userId)
    .orderBy("updatedAt", "desc")
    .get()

  if (snapshot.empty) {
    return []
  }

  return snapshot.docs.map((doc) => {
    const data = doc.data()
    return {
      id: doc.id,
      userId: data.userId,
      title: data.title,
      messages: data.messages || [],
      createdAt: data.createdAt?.toDate() || new Date(),
      updatedAt: data.updatedAt?.toDate() || new Date(),
    }
  })
}

/**
 * Get a single chat session by ID
 */
export async function getChatSessionById(
  sessionId: string,
  userId: string
): Promise<ChatSession | null> {
  const db = getFirestoreClient()
  const doc = await db.collection("chatSessions").doc(sessionId).get()

  if (!doc.exists) {
    return null
  }

  const data = doc.data()!

  // Verify the session belongs to the user
  if (data.userId !== userId) {
    return null
  }

  return {
    id: doc.id,
    userId: data.userId,
    title: data.title,
    messages: data.messages || [],
    createdAt: data.createdAt?.toDate() || new Date(),
    updatedAt: data.updatedAt?.toDate() || new Date(),
  }
}

/**
 * Update a chat session
 */
export async function updateChatSession(
  sessionId: string,
  userId: string,
  data: {
    title?: string
    messages?: ChatMessage[]
  }
): Promise<ChatSession | null> {
  const db = getFirestoreClient()
  const sessionRef = db.collection("chatSessions").doc(sessionId)

  // First verify the session exists and belongs to the user
  const existingDoc = await sessionRef.get()
  if (!existingDoc.exists || existingDoc.data()?.userId !== userId) {
    return null
  }

  const updateData = {
    ...data,
    updatedAt: new Date(),
  }

  await sessionRef.update(updateData)

  const updatedDoc = await sessionRef.get()
  const sessionData = updatedDoc.data()!

  return {
    id: updatedDoc.id,
    userId: sessionData.userId,
    title: sessionData.title,
    messages: sessionData.messages || [],
    createdAt: sessionData.createdAt?.toDate() || new Date(),
    updatedAt: sessionData.updatedAt?.toDate() || new Date(),
  }
}

/**
 * Delete a chat session
 */
export async function deleteChatSession(
  sessionId: string,
  userId: string
): Promise<boolean> {
  const db = getFirestoreClient()
  const sessionRef = db.collection("chatSessions").doc(sessionId)

  // First verify the session exists and belongs to the user
  const doc = await sessionRef.get()
  if (!doc.exists || doc.data()?.userId !== userId) {
    return false
  }

  await sessionRef.delete()
  return true
}

/**
 * Feedback link token: short-lived token for feedback form URL (replaces raw email in query).
 * Expiry: 3 minutes.
 */
const FEEDBACK_LINK_TOKEN_EXPIRY_MS = 15 * 60 * 1000 // 15 minutes

export interface FeedbackLinkTokenRecord {
  token: string
  email: string
  expiresAt: Date
  createdAt: Date
}

export async function createFeedbackLinkToken(email: string): Promise<string> {
  const db = getFirestoreClient()
  // Generate a short one-time key (6 chars, alphanumeric)
  const key = Math.random().toString(36).substring(2, 8).toUpperCase()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + FEEDBACK_LINK_TOKEN_EXPIRY_MS)

  await db.collection("feedbackKeys").add({
    key,
    email: email.toLowerCase().trim(),
    expiresAt,
    createdAt: now,
  })

  return key
}

export async function getEmailForFeedbackToken(token: string): Promise<string | null> {
  const db = getFirestoreClient()
  const snapshot = await db
    .collection("feedbackLinkTokens")
    .where("token", "==", token)
    .limit(1)
    .get()

  if (snapshot.empty) {
    return null
  }

  const data = snapshot.docs[0].data()
  const expiresAt = data.expiresAt?.toDate?.() ?? new Date(data.expiresAt)
  if (new Date() > expiresAt) {
    return null
  }

  return data.email ?? null
}