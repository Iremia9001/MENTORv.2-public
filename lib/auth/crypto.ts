/**
 * Encryption/Decryption utilities for sensitive data storage
 * Uses AES-256-GCM for authenticated encryption
 */

import crypto from "crypto"

/**
 * Get or derive encryption key from environment
 * In production, should be stored in a secure vault (e.g., AWS Secrets Manager, Google Secret Manager)
 */
function getEncryptionKey(): Buffer {
  const keyEnv = process.env.ENCRYPTION_KEY
  if (!keyEnv) {
    throw new Error(
      "ENCRYPTION_KEY environment variable is required for token encryption"
    )
  }

  // Key should be 32 bytes (256 bits) for AES-256
  const buffer = Buffer.from(keyEnv, "base64")
  if (buffer.length !== 32) {
    throw new Error("ENCRYPTION_KEY must be a 32-byte (256-bit) base64-encoded string")
  }

  return buffer
}

/**
 * Encrypt sensitive data using AES-256-GCM
 * Returns IV + ciphertext + authTag combined as a single base64 string
 */
export function encryptToken(token: string): string {
  const key = getEncryptionKey()
  const iv = crypto.randomBytes(16) // 128-bit IV for GCM

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv)
  let encrypted = cipher.update(token, "utf8", "hex")
  encrypted += cipher.final("hex")

  const authTag = cipher.getAuthTag()

  // Combine: IV + authTag + ciphertext
  const combined = Buffer.concat([iv, authTag, Buffer.from(encrypted, "hex")])
  return combined.toString("base64")
}

/**
 * Decrypt token encrypted with encryptToken
 */
export function decryptToken(encryptedData: string): string {
  const key = getEncryptionKey()

  const combined = Buffer.from(encryptedData, "base64")

  // Extract: IV (16 bytes) + authTag (16 bytes) + ciphertext (rest)
  const iv = combined.slice(0, 16)
  const authTag = combined.slice(16, 32)
  const ciphertext = combined.slice(32)

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv)
  decipher.setAuthTag(authTag)

  let decrypted = decipher.update(ciphertext.toString("hex"), "hex", "utf8")
  decrypted += decipher.final("utf8")

  return decrypted
}

/**
 * Generate a secure encryption key for ENCRYPTION_KEY environment variable
 * Use this during setup to generate the key once, then store in env
 */
export function generateEncryptionKey(): string {
  const key = crypto.randomBytes(32) // 256 bits
  return key.toString("base64")
}
