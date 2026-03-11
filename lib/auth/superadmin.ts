/**
 * Superadmin utility
 * 
 * Provides a failsafe admin account defined via environment variables.
 * The superadmin cannot be deleted, is hidden from the admin UI,
 * and always has admin-level access.
 */

import { comparePassword } from "./password"

const SUPERADMIN_EMAIL = process.env.SUPERADMIN_EMAIL?.toLowerCase().trim() || ""
const SUPERADMIN_PASSWORD_HASH_RAW = process.env.SUPERADMIN_PASSWORD_HASH || ""

// The hash is stored as Base64 in .env to avoid $ character issues with dotenv-expand
const SUPERADMIN_PASSWORD_HASH = SUPERADMIN_PASSWORD_HASH_RAW
    ? Buffer.from(SUPERADMIN_PASSWORD_HASH_RAW, "base64").toString("utf-8")
    : ""

/**
 * Check if superadmin is configured in environment variables
 */
export function isSuperadminConfigured(): boolean {
    return Boolean(SUPERADMIN_EMAIL && SUPERADMIN_PASSWORD_HASH)
}

/**
 * Check if the given email matches the superadmin email
 */
export function isSuperadminEmail(email: string): boolean {
    if (!isSuperadminConfigured()) return false
    return email.toLowerCase().trim() === SUPERADMIN_EMAIL
}

/**
 * Validate superadmin credentials
 * Returns true if email and password match the superadmin env config
 */
export async function validateSuperadminCredentials(
    email: string,
    password: string
): Promise<boolean> {
    if (!isSuperadminConfigured()) return false
    if (!isSuperadminEmail(email)) return false
    return comparePassword(password, SUPERADMIN_PASSWORD_HASH)
}

/**
 * Get the superadmin email (for exclusion from queries)
 */
export function getSuperadminEmail(): string {
    return SUPERADMIN_EMAIL
}
