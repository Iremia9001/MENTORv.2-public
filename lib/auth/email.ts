/**
 * Email service for sending verification and password reset emails
 * Supports both nodemailer (SMTP) and Gmail API
 */

import { google } from "googleapis"
import { randomBytes } from "crypto"
import * as nodemailer from "nodemailer"

let gmailClient: any = null
let smtpTransporter: nodemailer.Transporter | null = null

/**
 * Initialize Gmail API client
 */
function getGmailClient() {
  if (gmailClient) {
    return gmailClient
  }

  const clientId = process.env.GMAIL_API_CLIENT_ID
  const clientSecret = process.env.GMAIL_API_CLIENT_SECRET
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Missing Gmail API configuration. Please set GMAIL_API_CLIENT_ID, GMAIL_API_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN in your environment variables."
    )
  }

  const oauth2Client = new google.auth.OAuth2(
    clientId,
    clientSecret,
    process.env.NEXTAUTH_URL || "http://localhost:3000"
  )

  oauth2Client.setCredentials({
    refresh_token: refreshToken,
  })

  gmailClient = google.gmail({ version: "v1", auth: oauth2Client })
  return gmailClient
}

/**
 * Initialize SMTP transporter using nodemailer
 */
function getSMTPTransporter(): nodemailer.Transporter {
  if (smtpTransporter) {
    return smtpTransporter
  }

  const emailUser = process.env.EMAIL_USER
  const emailPass = process.env.EMAIL_PASS

  if (!emailUser || !emailPass) {
    throw new Error(
      "Missing SMTP configuration. Please set EMAIL_USER and EMAIL_PASS in your environment variables."
    )
  }

  // Remove spaces from app password if present
  const cleanPassword = emailPass.replace(/\s+/g, "")

  smtpTransporter = nodemailer.createTransport({
    service: "gmail",
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    auth: {
      user: emailUser,
      pass: cleanPassword,
    },
  })

  return smtpTransporter
}

/**
 * Send email via nodemailer (SMTP) or Gmail API (fallback)
 */
async function sendEmail(
  to: string,
  subject: string,
  htmlBody: string,
  textBody: string
): Promise<void> {
  // Allow non-blocking (fire-and-forget) email sends to reduce request latency.
  // Set EMAIL_SEND_BLOCKING=true to preserve previous blocking behavior.
  const isBlocking = process.env.EMAIL_SEND_BLOCKING === "true"

  // Try SMTP first if EMAIL_USER and EMAIL_PASS are configured
  if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    const transporter = getSMTPTransporter()
    const fromEmail = process.env.EMAIL_USER

    const sendPromise = transporter.sendMail({
      from: `"MENTOR" <${fromEmail}>`,
      to,
      subject,
      html: htmlBody,
      text: textBody,
    })

    if (isBlocking) {
      try {
        await sendPromise
        return
      } catch (error: any) {
        const errorMessage = error?.message || String(error)
        console.error("Failed to send email via SMTP:", {
          error: errorMessage,
          code: error?.code,
          responseCode: error?.responseCode,
          command: error?.command,
        })
        // Fall through to try Gmail API if SMTP fails
      }
    } else {
      // Non-blocking: try SMTP, if it fails immediately, we can fallback.
      // If it fails later, the catch inside will handle it.
      try {
        await sendPromise
        return
      } catch (error: any) {
        console.error("Immediate SMTP failure, falling back to Gmail API:", error?.message)
        // Fall through to try Gmail API
      }
    }
  }

  // Fallback to Gmail API if SMTP is not configured or fails
  try {
    const gmail = getGmailClient()
    const fromEmail = process.env.GMAIL_FROM_EMAIL || process.env.GMAIL_API_CLIENT_ID?.split("@")[0] || "noreply"

    // Create email message
    const message = [
      `From: ${fromEmail} <${fromEmail}@gmail.com>`,
      `To: ${to}`,
      `Subject: ${subject}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/html; charset=utf-8`,
      ``,
      htmlBody,
    ].join("\n")

    // Encode message in base64url format
    const encodedMessage = Buffer.from(message)
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")

    const sendPromise = gmail.users.messages.send({
      userId: "me",
      requestBody: {
        raw: encodedMessage,
      },
    })

    if (isBlocking) {
      await sendPromise
      return
    } else {
      sendPromise
        .then(() => { })
        .catch((error: any) => {
          const errorMessage = error?.message || String(error)
          const errorDetails = error?.response?.data || error?.errors || errorMessage
          console.error("Async Gmail API send error:", { error: errorMessage, details: errorDetails })
        })
      return
    }
  } catch (error: any) {
    const errorMessage = error?.message || String(error)
    const errorDetails = error?.response?.data || error?.errors || errorMessage

    console.error("Failed to send email via Gmail API:", {
      error: errorMessage,
      details: errorDetails,
      stack: error?.stack,
    })

    // Provide more helpful error message
    if (errorMessage.includes("Missing Gmail API configuration")) {
      throw new Error("Email configuration error: Missing Gmail API credentials. Please set GMAIL_API_CLIENT_ID, GMAIL_API_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN environment variables.")
    }

    throw new Error(`Failed to send email: ${errorMessage}. Please check your email configuration.`)
  }
}

/**
 * Generate verification token
 */
export function generateVerificationToken(): string {
  return randomBytes(32).toString("hex")
}

/**
 * Send email verification email
 */
export async function sendVerificationEmail(
  email: string,
  token: string
): Promise<void> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000"
  const verificationUrl = `${baseUrl}/api/auth/verify-email?token=${token}&email=${encodeURIComponent(email)}`

  const subject = "Verify your email address"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #FDB913; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(253, 185, 19, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Email Verification</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #2E5AAC; margin-top: 0; font-size: 24px; font-weight: 600;">Verify Your Email Address</h2>
          <p style="color: #666; font-size: 16px; margin-bottom: 30px;">Thank you for signing up! Please verify your email address by clicking the button below:</p>
          <div style="text-align: center; margin: 40px 0;">
            <a href="${verificationUrl}" style="background: #2E5AAC; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600; font-size: 16px; box-shadow: 0 4px 6px rgba(46, 90, 172, 0.3); transition: transform 0.2s;">Verify Email</a>
          </div>
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">Or copy and paste this link:</p>
            <p style="font-size: 12px; color: #999; word-break: break-all; margin: 0; font-family: monospace;">${verificationUrl}</p>
          </div>
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
            <p style="font-size: 14px; color: #666; margin: 8px 0;">⏱ This link will expire in 24 hours.</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">🔒 If you didn't create an account, you can safely ignore this email.</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Verify Your Email Address

Thank you for signing up! Please verify your email address by visiting this link:

${verificationUrl}

This link will expire in 24 hours.

If you didn't create an account, you can safely ignore this email.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send password reset email
 */
export async function sendPasswordResetEmail(
  email: string,
  token: string
): Promise<void> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000"
  const resetUrl = `${baseUrl}/reset-password?token=${token}&email=${encodeURIComponent(email)}`

  const subject = "Reset your password"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #2E5AAC; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(46, 90, 172, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #2E5AAC; margin-top: 0; font-size: 24px; font-weight: 600;">Reset Your Password</h2>
          <p style="color: #666; font-size: 16px; margin-bottom: 30px;">You requested to reset your password. Click the button below to create a new password:</p>
          <div style="text-align: center; margin: 40px 0;">
            <a href="${resetUrl}" style="background: #2E5AAC; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600; font-size: 16px; box-shadow: 0 4px 6px rgba(46, 90, 172, 0.3);">Reset Password</a>
          </div>
          <p style="font-size: 14px; color: #666;">Or copy and paste this link into your browser:</p>
          <p style="font-size: 12px; color: #999; word-break: break-all;">${resetUrl}</p>
          <p style="font-size: 14px; color: #666; margin-top: 30px;">This link will expire in 24 hours.</p>
          <p style="font-size: 14px; color: #666;">If you didn't request a password reset, you can safely ignore this email.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Reset Your Password

You requested to reset your password. Visit this link to create a new password:

${resetUrl}

This link will expire in 24 hours.

If you didn't request a password reset, you can safely ignore this email.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send admin invitation email with confirmation link
 */
export async function sendAdminInvitationEmail(
  email: string,
  token: string
): Promise<void> {
  // Use BASE_URL from environment variables
  const baseUrl = process.env.BASE_URL || process.env.NETWORK_URL || process.env.NEXTAUTH_URL || "http://localhost:3000"
  const yesUrl = `${baseUrl}/api/admin/confirm?token=${token}&email=${encodeURIComponent(email)}&action=accept`
  const noUrl = `${baseUrl}/api/admin/confirm?token=${token}&email=${encodeURIComponent(email)}&action=decline`

  const subject = "Admin Access Invitation - MENTOR"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #FDB913; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(253, 185, 19, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Admin Permission Request</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #764ba2; margin-top: 0; font-size: 24px; font-weight: 600;">Administrator Access Invitation</h2>
          <p style="color: #666; font-size: 16px;">Hello,</p>
          <p style="color: #666; font-size: 16px; margin-bottom: 20px;">Your account has been given administrator permissions for the MENTOR platform.</p>
          <p style="color: #666; font-size: 14px; margin-bottom: 30px;">If this is a mistake, please disregard this email.</p>
          <p style="font-size: 16px; color: #333; margin: 30px 0; font-weight: 600;">Would you like to accept administrator access?</p>
          <div style="text-align: center; margin: 40px 0; display: flex; gap: 15px; justify-content: center; flex-wrap: wrap;">
            <a href="${yesUrl}" style="background: #22c55e; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; display: inline-flex; align-items: center; gap: 8px; font-weight: 600; font-size: 16px; box-shadow: 0 4px 6px rgba(34, 197, 94, 0.3);">
              <span style="font-size: 18px;">✓</span>
              Yes, Accept
            </a>
            <a href="${noUrl}" style="background: #ef4444; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; display: inline-flex; align-items: center; gap: 8px; font-weight: 600; font-size: 16px; box-shadow: 0 4px 6px rgba(239, 68, 68, 0.3);">
              <span style="font-size: 18px;">✕</span>
              No, Decline
            </a>
          </div>
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
            <p style="font-size: 14px; color: #666; margin: 8px 0;">⏱ This invitation will expire in 7 days.</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">🔒 If you did not expect this invitation, you can safely ignore this email or click "No, Decline".</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Administrator Access Invitation - MENTOR

Hello,

Your account has been given administrator permissions for the MENTOR platform.

If this is a mistake, please disregard this email.

Would you like to accept administrator access?

Click Yes: ${yesUrl}
Click No: ${noUrl}

This invitation will expire in 7 days.

If you did not expect this invitation, you can safely ignore this email.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send admin OTP email
 */
export async function sendAdminOTPEmail(email: string, otp: string): Promise<void> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000"

  const subject = "Admin Login Verification Code - MENTOR"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #FDB913; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(253, 185, 19, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Email Verification</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #2E5AAC; margin-top: 0; font-size: 24px; font-weight: 600;">Admin Login Verification</h2>
          <p style="color: #666; font-size: 16px; margin-bottom: 10px;">Hello,</p>
          <p style="color: #666; font-size: 16px; margin-bottom: 30px;">You have requested to log in as an administrator. Please use the following verification code to complete your login:</p>
          <div style="text-align: center; margin: 40px 0;">
            <div style="background: #e3f2fd; border: 3px solid #90caf9; border-radius: 12px; padding: 30px 20px; display: inline-block; box-shadow: 0 4px 12px rgba(144, 202, 249, 0.3);">
              <p style="font-size: 42px; font-weight: 700; letter-spacing: 12px; color: #2196f3; margin: 0; font-family: 'Courier New', monospace; text-align: center;">${otp}</p>
            </div>
          </div>
          <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #856404; margin: 0; font-weight: 600;">⏱ This code will expire in 10 minutes.</p>
          </div>
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">🔒 Security Notice</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• Never share this code with anyone</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• If you did not attempt to log in, please ignore this email or contact support immediately</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• MENTOR staff will never ask for your verification code</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Admin Login Verification Code - MENTOR

Hello,

You have requested to log in as an administrator. Please use the following verification code to complete your login:

${otp}

This code will expire in 10 minutes.

If you did not attempt to log in, please ignore this email or contact support immediately.

For security reasons, never share this code with anyone.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send signup OTP email
 */
export async function sendSignupOTPEmail(email: string, otp: string): Promise<void> {
  const subject = "Verify your email to finish signup - MENTOR"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #0f9a88; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(15, 154, 136, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Email Verification</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #0f9a88; margin-top: 0; font-size: 24px; font-weight: 600;">Confirm your email</h2>
          <p style="color: #666; font-size: 16px; margin-bottom: 30px;">Use this code to finish creating your account:</p>
          <div style="text-align: center; margin: 40px 0;">
            <div style="background: #e6fffb; border: 3px solid #5eead4; border-radius: 12px; padding: 30px 20px; display: inline-block; box-shadow: 0 4px 12px rgba(94, 234, 212, 0.3);">
              <p style="font-size: 42px; font-weight: 700; letter-spacing: 12px; color: #0f766e; margin: 0; font-family: 'Courier New', monospace; text-align: center;">${otp}</p>
            </div>
          </div>
          <div style="background: #f8f9fa; padding: 16px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0; font-weight: 600;">This code expires in 10 minutes.</p>
          </div>
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">Security tips</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• Never share this code</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• If you did not request this, you can ignore this email</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Verify your email to finish signup

Use this code to finish creating your account:

${otp}

This code expires in 10 minutes.

If you did not request this, you can ignore this email.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send login OTP email
 */
export async function sendLoginOTPEmail(email: string, otp: string): Promise<void> {
  const subject = "Verify your email to finish signing in"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #0f9a88; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(15, 154, 136, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Sign-in Verification</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #0f9a88; margin-top: 0; font-size: 24px; font-weight: 600;">Verify your email</h2>
          <p style="color: #666; font-size: 16px; margin-bottom: 30px;">Use this code to finish signing in:</p>
          <div style="text-align: center; margin: 40px 0;">
            <div style="background: #e6fffb; border: 3px solid #5eead4; border-radius: 12px; padding: 30px 20px; display: inline-block; box-shadow: 0 4px 12px rgba(94, 234, 212, 0.3);">
              <p style="font-size: 42px; font-weight: 700; letter-spacing: 12px; color: #0f766e; margin: 0; font-family: 'Courier New', monospace; text-align: center;">${otp}</p>
            </div>
          </div>
          <div style="background: #f8f9fa; padding: 16px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0; font-weight: 600;">This code expires in 10 minutes.</p>
          </div>
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">Security tips</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• Never share this code</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• If you did not request this, you can ignore this email</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Verify your email to finish signing in

Use this code to finish signing in:

${otp}

This code expires in 10 minutes.

If you did not request this, you can ignore this email.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send forgot password OTP email
 */
export async function sendForgotPasswordOTPEmail(
  email: string,
  otp: string,
  securityInfo?: {
    isSuspicious: boolean
    location?: string
    deviceInfo?: { browser: string; os: string; device: string }
    timestamp?: Date
  }
): Promise<void> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000"

  const subject = "Password Reset Verification Code - MENTOR"
  const formattedTimestamp = securityInfo?.timestamp?.toLocaleString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  })

  // Add security warning to subject if suspicious activity detected
  const securitySubject = securityInfo?.isSuspicious ? " [Security Alert]" : ""
  const fullSubject = subject + securitySubject

  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: ${securityInfo?.isSuspicious ? '#dc3545' : '#2E5AAC'}; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(${securityInfo?.isSuspicious ? '220, 53, 69' : '46, 90, 172'}, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Password Reset${securityInfo?.isSuspicious ? ' - Security Alert' : ''}</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: ${securityInfo?.isSuspicious ? '#dc3545' : '#2E5AAC'}; margin-top: 0; font-size: 24px; font-weight: 600;">Password Reset Verification</h2>
          <p style="color: #666; font-size: 16px; margin-bottom: 10px;">Hello,</p>
          <p style="color: #666; font-size: 16px; margin-bottom: 30px;">${securityInfo?.isSuspicious ? 'We detected unusual activity and sent this password reset verification.' : 'You requested to reset your password. Please use the following verification code to continue:'}</p>
          
          ${securityInfo?.isSuspicious ? `
          <div style="background: #f8d7da; border-left: 4px solid #dc3545; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 16px; color: #721c24; margin: 0; font-weight: 600;">⚠️ Security Alert Detected</p>
            <p style="font-size: 14px; color: #721c24; margin: 8px 0;">This password reset was requested from an unrecognized device or location.</p>
          </div>
          ` : ''}

          <div style="text-align: center; margin: 40px 0;">
            <div style="background: #e3f2fd; border: 3px solid #90caf9; border-radius: 12px; padding: 30px 20px; display: inline-block; box-shadow: 0 4px 12px rgba(144, 202, 249, 0.3);">
              <p style="font-size: 42px; font-weight: 700; letter-spacing: 12px; color: #2196f3; margin: 0; font-family: 'Courier New', monospace; text-align: center;">${otp}</p>
            </div>
          </div>

          <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 30px 0; border-left: 4px solid #${securityInfo?.isSuspicious ? 'dc3545' : '17a2b8'};">
            <h3 style="margin-top: 0; color: #${securityInfo?.isSuspicious ? 'dc3545' : '2E5AAC'}; font-size: 18px;">Request Details</h3>
            ${securityInfo.location ? `<p style="margin: 8px 0;"><strong>Location:</strong> ${securityInfo.location}</p>` : ''}
            ${securityInfo.deviceInfo ? `<p style="margin: 8px 0;"><strong>Device:</strong> ${securityInfo.deviceInfo.device}</p>` : ''}
            ${securityInfo.deviceInfo ? `<p style="margin: 8px 0;"><strong>Browser:</strong> ${securityInfo.deviceInfo.browser}</p>` : ''}
            ${securityInfo.deviceInfo ? `<p style="margin: 8px 0;"><strong>Operating System:</strong> ${securityInfo.deviceInfo.os}</p>` : ''}
            ${formattedTimestamp ? `<p style="margin: 8px 0;"><strong>Time:</strong> ${formattedTimestamp}</p>` : ''}
          </div>

          ${securityInfo?.isSuspicious ? `
          <div style="background: #d1ecf1; border-left: 4px solid #17a2b8; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 16px; color: #0c5460; margin: 0; font-weight: 600;">✅ If this was you:</p>
            <p style="font-size: 14px; color: #0c5460; margin: 8px 0;">Use the verification code above to reset your password.</p>
          </div>
          
          <div style="background: #f8d7da; border-left: 4px solid #dc3545; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 16px; color: #721c24; margin: 0; font-weight: 600;">🚨 If this wasn't you:</p>
            <p style="font-size: 14px; color: #721c24; margin: 8px 0;">Do not use this code. Someone else may be trying to access your account. Please change your password immediately if you suspect unauthorized access.</p>
          </div>
          ` : `
          <div style="background: #d1ecf1; border-left: 4px solid #17a2b8; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 16px; color: #0c5460; margin: 0; font-weight: 600;">🔒 Security Information:</p>
            <p style="font-size: 14px; color: #0c5460; margin: 8px 0;">For your security, we've included details about this password reset request above. If anything looks unfamiliar, please contact support immediately.</p>
          </div>
          `}

          <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #856404; margin: 0; font-weight: 600;">⏱ This code will expire in 10 minutes.</p>
          </div>
          
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">🔒 Security Notice</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• Never share this code with anyone</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• If you did not request a password reset, please ignore this email or contact support immediately</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">• MENTOR staff will never ask for your verification code</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Password Reset Verification Code - MENTOR${securityInfo?.isSuspicious ? ' [Security Alert]' : ''}

Hello,

${securityInfo?.isSuspicious ? 'We detected unusual activity and sent this password reset verification.' : 'You requested to reset your password. Please use the following verification code to continue:'}

${otp}

${securityInfo?.isSuspicious ? `
SECURITY ALERT: This password reset was requested from an unrecognized device or location.

Request Details:
${securityInfo.location ? `Location: ${securityInfo.location}` : ''}
${securityInfo.deviceInfo ? `Device: ${securityInfo.deviceInfo.device}` : ''}
${securityInfo.deviceInfo ? `Browser: ${securityInfo.deviceInfo.browser}` : ''}
${securityInfo.deviceInfo ? `Operating System: ${securityInfo.deviceInfo.os}` : ''}
${formattedTimestamp ? `Time: ${formattedTimestamp}` : ''}

If this was you: Use the verification code above to reset your password.
If this wasn't you: Do not use this code. Someone else may be trying to access your account.
` : `
Request Details:
${securityInfo.location ? `Location: ${securityInfo.location}` : ''}
${securityInfo.deviceInfo ? `Device: ${securityInfo.deviceInfo.device}` : ''}
${securityInfo.deviceInfo ? `Browser: ${securityInfo.deviceInfo.browser}` : ''}
${securityInfo.deviceInfo ? `Operating System: ${securityInfo.deviceInfo.os}` : ''}
${formattedTimestamp ? `Time: ${formattedTimestamp}` : ''}

For your security, we've included details about this password reset request above. If anything looks unfamiliar, please contact support immediately.
`}

This code will expire in 10 minutes.

If you did not request a password reset, please ignore this email or contact support immediately.

For security reasons, never share this code with anyone.
  `

  await sendEmail(email, fullSubject, htmlBody, textBody)
}

/**
 * Send password change confirmation email
 */
export async function sendPasswordChangeConfirmationEmail(email: string, hasExistingPassword: boolean): Promise<void> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000"
  const timestamp = new Date().toLocaleString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  })

  const actionText = hasExistingPassword ? "changed" : "created"
  const subject = `Password Successfully ${actionText === "changed" ? "Changed" : "Created"} - MENTOR`

  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #22c55e; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(34, 197, 94, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Password ${actionText === "changed" ? "Updated" : "Created"}</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #22c55e; margin-top: 0; font-size: 24px; font-weight: 600;">Password Successfully ${actionText === "changed" ? "Changed" : "Created"}</h2>
          <p style="color: #666; font-size: 16px; margin-bottom: 10px;">Hello,</p>
          <p style="color: #666; font-size: 16px; margin-bottom: 30px;">Your password for your MENTOR account has been successfully ${actionText}.</p>
          <div style="background: #f0fdf4; border-left: 4px solid #22c55e; padding: 20px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #166534; margin: 0 0 10px 0; font-weight: 600;">✓ Password Status: ${actionText === "changed" ? "Updated" : "Created"}</p>
            <p style="font-size: 14px; color: #166534; margin: 0 0 10px 0;">Timestamp: ${timestamp}</p>
          </div>
          <div style="text-align: center; margin: 40px 0;">
            <a href="${baseUrl}" style="background: #22c55e; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600; font-size: 16px; box-shadow: 0 4px 6px rgba(34, 197, 94, 0.3);">
              Sign In to Your Account
            </a>
          </div>
          <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #856404; margin: 0; font-weight: 600;">🔒 Security Notice</p>
            <p style="font-size: 14px; color: #856404; margin: 8px 0 0 0;">If you did not ${actionText === "changed" ? "change" : "create"} your password, please contact support immediately and change your password from a secure device.</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Password Successfully ${actionText === "changed" ? "Changed" : "Created"} - MENTOR

Hello,

Your password for your MENTOR account has been successfully ${actionText}.

Password Status: ${actionText === "changed" ? "Updated" : "Created"}
Timestamp: ${timestamp}

Sign in to your account: ${baseUrl}

Security Notice:
If you did not ${actionText === "changed" ? "change" : "create"} your password, please contact support immediately and change your password from a secure device.

© ${new Date().getFullYear()} MENTOR. All rights reserved.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Get human-readable reason and description for admin removal
 */
function getRemovalReasonDetails(reason: string): { title: string; description: string } {
  const reasonMap: Record<string, { title: string; description: string }> = {
    unauthorized_access_attempt: {
      title: "Unauthorized Access Attempt",
      description: "Tried to access or do something they were not allowed to do."
    },
    misuse_of_administrative_privileges: {
      title: "Misuse of Administrative Privileges",
      description: "Used admin powers in a way that did not follow the rules or intended purpose."
    },
    violation_of_security_policy: {
      title: "Violation of Security Policy",
      description: "Broke security rules or did something that put the system at risk."
    },
    inactivity_or_no_longer_needed: {
      title: "Inactivity or No Longer Needed",
      description: "No longer needs admin access due to job changes, not being active, or organization changes."
    }
  }

  // If it's a known reason, return the mapped values
  if (reasonMap[reason]) {
    return reasonMap[reason]
  }

  // Otherwise, it's a custom "other" reason - use as-is
  return {
    title: reason,
    description: ""
  }
}

/**
 * Send admin removal notification email
 */
export async function sendAdminRemovalEmail(
  email: string,
  reason: string,
  removedBy: string
): Promise<void> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000"
  const reasonDetails = getRemovalReasonDetails(reason)
  const reasonTitle = reasonDetails.title
  const reasonDescription = reasonDetails.description

  const subject = "Admin Access Revoked - MENTOR"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #ef4444; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(239, 68, 68, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Admin Access Revoked</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #ef4444; margin-top: 0; font-size: 24px; font-weight: 600;">Administrator Access Revoked</h2>
          <p style="color: #666; font-size: 16px;">Hello,</p>
          <p style="color: #666; font-size: 16px; margin-bottom: 20px;">Your administrator privileges for the MENTOR platform have been revoked effective immediately.</p>
          
          <div style="background: #fef2f2; border-left: 4px solid #ef4444; padding: 20px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #991b1b; margin: 0 0 10px 0; font-weight: 600;">Reason for Removal:</p>
            <p style="font-size: 16px; color: #7f1d1d; margin: 0 0 10px 0; font-weight: 500;">${reasonTitle}</p>
            ${reasonDescription ? `<p style="font-size: 14px; color: #7f1d1d; margin: 0;">${reasonDescription}</p>` : ''}
          </div>
          
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">What This Means:</p>
            <ul style="font-size: 14px; color: #666; margin: 0; padding-left: 20px;">
              <li>You no longer have access to administrator features and the admin dashboard</li>
              <li>Your account remains active with standard user privileges</li>
              <li>You can continue to use the platform as a regular user</li>
            </ul>
          </div>
          
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
            <p style="font-size: 14px; color: #666; margin: 8px 0;">Removed by: ${removedBy}</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">Date: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</p>
          </div>
          
          <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #856404; margin: 0;">If you have questions or believe this was done in error, please contact the system administrator.</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Admin Access Revoked - MENTOR

Hello,

Your administrator privileges for the MENTOR platform have been revoked effective immediately.

Reason for Removal:
${reasonTitle}${reasonDescription ? '\n' + reasonDescription : ''}

What This Means:
- You no longer have access to administrator features and the admin dashboard
- Your account remains active with standard user privileges
- You can continue to use the platform as a regular user

Removed by: ${removedBy}
Date: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}

If you have questions or believe this was done in error, please contact the system administrator.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send account deletion notification email
 */
export async function sendAccountDeletedEmail(email: string, adminName?: string | null): Promise<void> {
  const subject = "Your Account Has Been Deleted - MENTOR"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #ef4444; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(239, 68, 68, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Account Deleted</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #ef4444; margin-top: 0; font-size: 24px; font-weight: 600;">Your Account Has Been Deleted</h2>
          <p style="color: #666; font-size: 16px;">Hello,</p>
          <p style="color: #666; font-size: 16px; margin-bottom: 20px;">We are writing to inform you that your MENTOR account has been permanently deleted and is no longer accessible.</p>
          
          <div style="background: #fef2f2; border-left: 4px solid #ef4444; padding: 20px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #991b1b; margin: 0 0 10px 0; font-weight: 600;">What Was Deleted:</p>
            <ul style="font-size: 14px; color: #7f1d1d; margin: 0; padding-left: 20px;">
              <li>Your account profile and authentication credentials</li>
              <li>All your notes, summaries, and study materials</li>
              <li>All your quizzes and quiz results</li>
              <li>All your chat sessions and conversations</li>
              <li>Any other personal data associated with your account</li>
            </ul>
          </div>
          
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">Important Information:</p>
            <ul style="font-size: 14px; color: #666; margin: 0; padding-left: 20px;">
              <li>This action is permanent and cannot be undone</li>
              <li>You will not be able to log in or recover any data</li>
              <li>If you created this account using Google Sign-in, your Google account data remains intact</li>
            </ul>
          </div>
          
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
            <p style="font-size: 14px; color: #666; margin: 8px 0;">Deleted by: System Administrator${adminName ? ` (${adminName})` : ''}</p>
            <p style="font-size: 14px; color: #666; margin: 8px 0;">Date: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })} at ${new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
          
          <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #856404; margin: 0;">If you believe your account was deleted in error, please contact support immediately with this email and the deletion date.</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Account Deleted - MENTOR

Hello,

We are writing to inform you that your MENTOR account has been permanently deleted and is no longer accessible.

What Was Deleted:
- Your account profile and authentication credentials
- All your notes, summaries, and study materials
- All your quizzes and quiz results
- All your chat sessions and conversations
- Any other personal data associated with your account

Important Information:
- This action is permanent and cannot be undone
- You will not be able to log in or recover any data
- If you created this account using Google Sign-in, your Google account data remains intact

Deleted by: System Administrator${adminName ? ` (${adminName})` : ''}
Date: ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })} at ${new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}

If you believe your account was deleted in error, please contact support immediately with this email and the deletion date.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send verification approval email
 */
export async function sendVerificationApprovalEmail(email: string, name?: string | null): Promise<void> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000"

  const subject = "Account Verification Approved - MENTOR"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #22c55e; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(34, 197, 94, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Account Verified</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #22c55e; margin-top: 0; font-size: 24px; font-weight: 600;">Your Account Has Been Verified!</h2>
          <p style="color: #666; font-size: 16px;">Hello${name ? ` ${name}` : ""},</p>
          <p style="color: #666; font-size: 16px; margin-bottom: 20px;">Great news! Your account verification has been approved. Your uploaded ID document has been reviewed and accepted.</p>
          
          <div style="background: #f0fdf4; border-left: 4px solid #22c55e; padding: 20px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #166534; margin: 0 0 10px 0; font-weight: 600;">✓ Account Status: Verified</p>
            <p style="font-size: 14px; color: #166534; margin: 0;">You now have full access to all platform features.</p>
          </div>
          
          <div style="text-align: center; margin: 40px 0;">
            <a href="${baseUrl}" style="background: #22c55e; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600; font-size: 16px; box-shadow: 0 4px 6px rgba(34, 197, 94, 0.3);">
              Access Your Account
            </a>
          </div>
          
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">What's Next?</p>
            <ul style="font-size: 14px; color: #666; margin: 0; padding-left: 20px;">
              <li>You can now log in to your account</li>
              <li>Access all features and services</li>
              <li>Start using the platform immediately</li>
            </ul>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Account Verification Approved - MENTOR

Hello${name ? ` ${name}` : ""},

Great news! Your account verification has been approved. Your uploaded ID document has been reviewed and accepted.

Account Status: Verified
You now have full access to all platform features.

Access your account: ${baseUrl}

What's Next?
- You can now log in to your account
- Access all features and services
- Start using the platform immediately

© ${new Date().getFullYear()} MENTOR. All rights reserved.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Get human-readable reason for verification rejection
 */
function getRejectionReasonDetails(reason: string): { title: string; description: string } {
  const reasonMap: Record<string, { title: string; description: string }> = {
    image_not_readable: {
      title: "ID Image Not Readable",
      description: "The uploaded ID image is blurry, unclear, or cannot be read properly."
    },
    invalid_id_type: {
      title: "Invalid ID Type",
      description: "The uploaded document is not a valid student ID or acceptable identification document."
    },
    id_information_not_visible: {
      title: "ID Information Not Visible",
      description: "Required information such as name, photo, or student ID number is not clearly visible."
    },
    image_quality_issues: {
      title: "Image Quality Issues",
      description: "The image quality is too poor, too dark, or has other technical issues that prevent verification."
    },
    other: {
      title: "Other Reason",
      description: "Please see the custom reason provided below."
    }
  }

  if (reasonMap[reason]) {
    return reasonMap[reason]
  }

  return {
    title: reason,
    description: ""
  }
}

/**
 * Send verification rejection email
 */
export async function sendVerificationRejectionEmail(
  email: string,
  reason: string,
  name?: string | null
): Promise<void> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000"
  const reasonDetails = getRejectionReasonDetails(reason)
  const reasonTitle = reasonDetails.title
  const reasonDescription = reasonDetails.description

  const subject = "Account Verification Rejected - MENTOR"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #ef4444; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(239, 68, 68, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Verification Rejected</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #ef4444; margin-top: 0; font-size: 24px; font-weight: 600;">Account Verification Rejected</h2>
          <p style="color: #666; font-size: 16px;">Hello${name ? ` ${name}` : ""},</p>
          <p style="color: #666; font-size: 16px; margin-bottom: 20px;">We regret to inform you that your account verification has been rejected. Your uploaded ID document did not meet our verification requirements.</p>
          
          <div style="background: #fef2f2; border-left: 4px solid #ef4444; padding: 20px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 14px; color: #991b1b; margin: 0 0 10px 0; font-weight: 600;">Reason for Rejection:</p>
            <p style="font-size: 16px; color: #7f1d1d; margin: 0 0 10px 0; font-weight: 500;">${reasonTitle}</p>
            ${reasonDescription ? `<p style="font-size: 14px; color: #7f1d1d; margin: 0;">${reasonDescription}</p>` : ''}
          </div>
          
          <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 20px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 16px; color: #856404; margin: 0 0 10px 0; font-weight: 600;">📋 What You Need to Do:</p>
            <p style="font-size: 14px; color: #856404; margin: 0 0 15px 0;">Please register again with a <strong>clear, readable student ID</strong> that meets the following requirements:</p>
            <ul style="font-size: 14px; color: #856404; margin: 0; padding-left: 20px;">
              <li>High-quality, clear image (not blurry)</li>
              <li>All text and information clearly visible</li>
              <li>Valid student ID or acceptable identification document</li>
              <li>Good lighting and proper orientation</li>
            </ul>
          </div>
          
          <div style="text-align: center; margin: 40px 0;">
            <a href="${baseUrl}" style="background: #2E5AAC; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600; font-size: 16px; box-shadow: 0 4px 6px rgba(46, 90, 172, 0.3);">
              Register Again
            </a>
          </div>
          
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
            <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">Important Notes:</p>
            <ul style="font-size: 14px; color: #666; margin: 0; padding-left: 20px;">
              <li>Make sure your student ID is fully visible and readable</li>
              <li>Use good lighting when taking the photo</li>
              <li>Ensure the image is not blurry or distorted</li>
              <li>All text and numbers should be clearly legible</li>
            </ul>
          </div>
          
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
            <p style="font-size: 14px; color: #666; margin: 8px 0;">If you have questions or need assistance, please contact our support team.</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Account Verification Rejected - MENTOR

Hello${name ? ` ${name}` : ""},

We regret to inform you that your account verification has been rejected. Your uploaded ID document did not meet our verification requirements.

Reason for Rejection:
${reasonTitle}${reasonDescription ? '\n' + reasonDescription : ''}

What You Need to Do:
Please register again with a clear, readable student ID that meets the following requirements:
- High-quality, clear image (not blurry)
- All text and information clearly visible
- Valid student ID or acceptable identification document
- Good lighting and proper orientation

Register again: ${baseUrl}

Important Notes:
- Make sure your student ID is fully visible and readable
- Use good lighting when taking the photo
- Ensure the image is not blurry or distorted
- All text and numbers should be clearly legible

If you have questions or need assistance, please contact our support team.

© ${new Date().getFullYear()} MENTOR. All rights reserved.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send security alert email for suspicious forgot password activity
 */
export async function sendSecurityAlertEmail(
  email: string,
  location: string,
  deviceInfo: { browser: string; os: string; device: string },
  timestamp: Date,
  reason: string
): Promise<void> {
  const subject = "Security Alert: Password Reset Activity - MENTOR"
  const formattedTimestamp = timestamp.toLocaleString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  })

  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #dc3545; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(220, 53, 69, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Security Alert</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #dc3545; margin-top: 0; font-size: 24px; font-weight: 600;">Password Reset Activity Detected</h2>
          <p style="color: #666; font-size: 16px; margin-bottom: 30px;">We detected unusual password reset activity on your account.</p>
          
          <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 30px 0; border-left: 4px solid #dc3545;">
            <h3 style="margin-top: 0; color: #dc3545; font-size: 18px;">Activity Details</h3>
            <p style="margin: 8px 0;"><strong>Location:</strong> ${location}</p>
            <p style="margin: 8px 0;"><strong>Device:</strong> ${deviceInfo.device}</p>
            <p style="margin: 8px 0;"><strong>Browser:</strong> ${deviceInfo.browser}</p>
            <p style="margin: 8px 0;"><strong>Operating System:</strong> ${deviceInfo.os}</p>
            <p style="margin: 8px 0;"><strong>Time:</strong> ${formattedTimestamp}</p>
            <p style="margin: 8px 0;"><strong>Reason:</strong> ${reason}</p>
          </div>
          
          <div style="background: #d1ecf1; border-left: 4px solid #17a2b8; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 16px; color: #0c5460; margin: 0; font-weight: 600;">✅ If this was you:</p>
            <p style="font-size: 14px; color: #0c5460; margin: 8px 0;">No action is needed. Your account is secure.</p>
          </div>
          
          <div style="background: #f8d7da; border-left: 4px solid #dc3545; padding: 16px; border-radius: 6px; margin: 30px 0;">
            <p style="font-size: 16px; color: #721c24; margin: 0; font-weight: 600;">⚠️ If this wasn't you:</p>
            <p style="font-size: 14px; color: #721c24; margin: 8px 0;">Please change your password immediately and contact support if you suspect unauthorized access.</p>
          </div>
          
          <div style="text-align: center; margin: 40px 0;">
            <a href="${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/settings" 
               style="background: #dc3545; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; display: inline-block;">
              Review Account Settings
            </a>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
          <p style="font-size: 12px; color: #999; margin: 4px 0 0 0;">This is an automated security notification.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Security Alert: Password Reset Activity - MENTOR

We detected unusual password reset activity on your account.

Activity Details:
- Location: ${location}
- Device: ${deviceInfo.device}
- Browser: ${deviceInfo.browser}
- Operating System: ${deviceInfo.os}
- Time: ${formattedTimestamp}
- Reason: ${reason}

If this was you: No action is needed. Your account is secure.

If this wasn't you: Please change your password immediately and contact support if you suspect unauthorized access.

Review your account: ${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/settings

© ${new Date().getFullYear()} MENTOR. All rights reserved.
This is an automated security notification.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}

/**
 * Send Account Deletion OTP Email
 */
export async function sendDeletionOtpEmail(email: string, otp: string): Promise<void> {
  const subject = "Pemanent Account Deletion Verification Code - MENTOR"
  const htmlBody = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f8f9fa;">
        <div style="background: #dc3545; padding: 40px 30px; text-align: center; border-radius: 12px 12px 0 0; box-shadow: 0 4px 6px rgba(220, 53, 69, 0.2);">
          <h1 style="color: white; margin: 0; font-size: 32px; font-weight: 700; letter-spacing: -0.5px;">MENTOR</h1>
          <p style="color: white; margin: 8px 0 0 0; font-size: 16px; font-weight: 500;">Account Deletion Warning</p>
        </div>
        <div style="background: white; padding: 40px 30px; border-radius: 0 0 12px 12px; border: 1px solid #e0e0e0; border-top: none; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <h2 style="color: #dc3545; margin-top: 0; font-size: 24px; font-weight: 600;">Permanent Deletion Verification</h2>
          <p style="color: #666; font-size: 16px; margin-bottom: 30px;">You are attempting to permanently delete your MENTOR account. This action cannot be undone. Use the following verification code to confirm deletion:</p>
          <div style="text-align: center; margin: 40px 0;">
            <div style="background: #f8d7da; border: 3px solid #f5c6cb; border-radius: 12px; padding: 30px 20px; display: inline-block; box-shadow: 0 4px 12px rgba(220, 53, 69, 0.1);">
              <p style="font-size: 42px; font-weight: 700; letter-spacing: 12px; color: #721c24; margin: 0; font-family: 'Courier New', monospace; text-align: center;">${otp}</p>
            </div>
          </div>
          <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 16px; border-radius: 6px; margin: 30px 0;">
             <p style="font-size: 14px; color: #856404; margin: 0; font-weight: 600;">⏱ This code will expire in 10 minutes.</p>
          </div>
          <div style="background: #f8d7da; border-left: 4px solid #dc3545; padding: 16px; border-radius: 6px; margin: 30px 0;">
             <p style="font-size: 14px; color: #721c24; margin: 0; font-weight: 600;">⚠️ Critical Warning</p>
             <p style="font-size: 14px; color: #721c24; margin: 8px 0;">Deleting your account will instantly wipe ALL of your saved data, including notes, quizzes, chats, and insights. It cannot be recovered.</p>
          </div>
          <div style="background: #f9f9f9; padding: 20px; border-radius: 8px; margin: 30px 0;">
             <p style="font-size: 14px; color: #666; margin: 0 0 10px 0; font-weight: 600;">🔒 Security Notice</p>
             <p style="font-size: 14px; color: #666; margin: 8px 0;">• Never share this code</p>
             <p style="font-size: 14px; color: #666; margin: 8px 0;">• If you did not request this, please change your password immediately and contact support</p>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; padding: 20px;">
          <p style="font-size: 12px; color: #999; margin: 0;">© ${new Date().getFullYear()} MENTOR. All rights reserved.</p>
        </div>
      </body>
    </html>
  `

  const textBody = `
Permanent Account Deletion Verification Code - MENTOR

You are attempting to permanently delete your MENTOR account. This action cannot be undone. Use the following verification code to confirm deletion:

${otp}

This code expires in 10 minutes.

CRITICAL WARNING: Deleting your account will instantly wipe ALL of your saved data. If you did not request this, please change your password immediately.
  `

  await sendEmail(email, subject, htmlBody, textBody)
}
