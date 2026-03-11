/**
 * Masks an email address for privacy while keeping it recognizable
 * @param email - The email address to mask
 * @returns Masked email in format: st**@g**.com
 * @example
 * maskEmail("student@gmail.com") // "st****@g****.com"
 * maskEmail("ab@cd.io") // "ab@c*.io"
 */
export function maskEmail(email: string): string {
  if (!email) return ""

  const [local, domain] = email.split("@")
  if (!local || !domain) return email

  const parts = domain.split(".")
  if (parts.length < 2) return email

  const tld = parts.pop() || ""
  const domainName = parts.join(".")

  // Show first 2 characters of local part, mask the rest
  const localVisible = local.slice(0, Math.min(2, local.length))
  const localMasked = localVisible + "*".repeat(Math.max(0, local.length - 2))

  // Show first 1 character of domain, mask the rest
  const domainVisible = domainName.slice(0, Math.min(1, domainName.length))
  const domainMasked = domainVisible + "*".repeat(Math.max(0, domainName.length - 1))

  return `${localMasked}@${domainMasked}.${tld}`
}
