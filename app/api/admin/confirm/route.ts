import { NextResponse } from "next/server"
import { getVerificationToken, deleteVerificationToken, getAdminInvitationByToken, updateAdminInvitation } from "@/lib/auth/firestore"
import { getUserByEmail, updateUser, createUser, createActivityLog } from "@/lib/auth/firestore"

/**
 * Generate name from email (e.g., "john.doe@example.com" -> "John Doe")
 */
function generateNameFromEmail(email: string): string {
  const localPart = email.split("@")[0]
  const nameParts = localPart.split(/[._-]/)
  const capitalized = nameParts.map(
    (part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
  )
  return capitalized.join(" ") || email.split("@")[0]
}

/**
 * Generate avatar URL using UI Avatars service
 */
function generateAvatarUrl(email: string, name: string): string {
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=667eea&color=fff&size=128&bold=true`
}

/**
 * GET /api/admin/confirm
 * Handle Yes/No response from email links
 * Accepts: ?token=xxx&email=xxx&action=accept|decline
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const token = searchParams.get("token")
    const email = searchParams.get("email")
    const action = searchParams.get("action") // "accept" or "decline"

    if (!token || !email || !action) {
      return new NextResponse(
        `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <title>Invalid Request</title>
            <style>
              body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
              .container { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; max-width: 500px; }
              h1 { color: #ef4444; margin: 0 0 20px 0; }
              p { color: #666; margin: 10px 0; }
            </style>
          </head>
          <body>
            <div class="container">
              <h1>Invalid Request</h1>
              <p>Missing required parameters. Please use the links provided in the email.</p>
            </div>
          </body>
        </html>
        `,
        {
          status: 400,
          headers: { "Content-Type": "text/html" },
        }
      )
    }

    // Get and verify the token
    const verificationToken = await getVerificationToken(token)

    if (!verificationToken) {
      return new NextResponse(
        `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <title>Invalid Link</title>
            <style>
              body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
              .container { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; max-width: 500px; }
              h1 { color: #ef4444; margin: 0 0 20px 0; }
              p { color: #666; margin: 10px 0; }
            </style>
          </head>
          <body>
            <div class="container">
              <h1>Invalid or Expired Link</h1>
              <p>This invitation link is invalid or has expired.</p>
            </div>
          </body>
        </html>
        `,
        {
          status: 400,
          headers: { "Content-Type": "text/html" },
        }
      )
    }

    // Check if token is for admin invitation
    if (verificationToken.type !== "admin-invitation") {
      return new NextResponse(
        `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <title>Invalid Link</title>
            <style>
              body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
              .container { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; max-width: 500px; }
              h1 { color: #ef4444; margin: 0 0 20px 0; }
              p { color: #666; margin: 10px 0; }
            </style>
          </head>
          <body>
            <div class="container">
              <h1>Invalid Link</h1>
              <p>This link is not valid for admin invitations.</p>
            </div>
          </body>
        </html>
        `,
        {
          status: 400,
          headers: { "Content-Type": "text/html" },
        }
      )
    }

    // Check if token is expired
    if (verificationToken.expires < new Date()) {
      await deleteVerificationToken(token)
      return new NextResponse(
        `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <title>Expired Link</title>
            <style>
              body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
              .container { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; max-width: 500px; }
              h1 { color: #ef4444; margin: 0 0 20px 0; }
              p { color: #666; margin: 10px 0; }
            </style>
          </head>
          <body>
            <div class="container">
              <h1>Link Expired</h1>
              <p>This invitation link has expired. Please contact an administrator for a new invitation.</p>
            </div>
          </body>
        </html>
        `,
        {
          status: 400,
          headers: { "Content-Type": "text/html" },
        }
      )
    }

    // Verify email matches
    const normalizedEmail = email.toLowerCase().trim()
    if (verificationToken.identifier.toLowerCase() !== normalizedEmail) {
      return new NextResponse(
        `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <title>Email Mismatch</title>
            <style>
              body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
              .container { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; max-width: 500px; }
              h1 { color: #ef4444; margin: 0 0 20px 0; }
              p { color: #666; margin: 10px 0; }
            </style>
          </head>
          <body>
            <div class="container">
              <h1>Email Mismatch</h1>
              <p>The email does not match the invitation.</p>
            </div>
          </body>
        </html>
        `,
        {
          status: 400,
          headers: { "Content-Type": "text/html" },
        }
      )
    }

    // Handle decline action
    if (action === "decline") {
      // Update invitation status to declined
      const invitation = await getAdminInvitationByToken(token)
      if (invitation) {
        await updateAdminInvitation(invitation.id, {
          status: "declined",
          respondedAt: new Date(),
        })
      }
      
      await deleteVerificationToken(token)
      return new NextResponse(
        `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <title>Admin Access Declined</title>
            <style>
              body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
              .container { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; max-width: 500px; }
              h1 { color: #667eea; margin: 0 0 20px 0; }
              p { color: #666; margin: 10px 0; }
            </style>
          </head>
          <body>
            <div class="container">
              <h1>Admin Access Declined</h1>
              <p>You have declined the administrator invitation.</p>
              <p style="font-size: 14px; color: #999;">You can safely close this page.</p>
            </div>
          </body>
        </html>
        `,
        {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }
      )
    }

    // Handle accept action
    if (action === "accept") {
      // Get or create the user (but don't grant admin role yet)
      let user = await getUserByEmail(normalizedEmail)

      // Generate name and image from email
      const generatedName = generateNameFromEmail(normalizedEmail)
      const generatedImage = generateAvatarUrl(normalizedEmail, generatedName)

      if (!user) {
        // Create a new user (without admin role - pending approval)
        user = await createUser({
          email: normalizedEmail,
          name: generatedName,
          image: generatedImage,
          role: "user", // Will be updated when admin approves
          emailVerified: true,
        })
      } else {
        // Update existing user (preserve existing name/image if they exist, but don't grant admin yet)
        await updateUser(user.id, {
          emailVerified: true,
          name: user.name || generatedName,
          image: user.image || generatedImage,
        })
      }

      // Update invitation status to accepted (pending admin approval)
      const invitation = await getAdminInvitationByToken(token)
      if (invitation) {
        await updateAdminInvitation(invitation.id, {
          status: "accepted",
          respondedAt: new Date(),
        })
      }

      // Delete the used token
      await deleteVerificationToken(token)

      // Log activity: Admin invitation accepted (pending approval)
      await createActivityLog({
        type: "admin_added",
        description: `Admin invitation accepted by ${normalizedEmail} (pending approval)`,
        userId: user.id,
        userEmail: normalizedEmail,
        performedBy: normalizedEmail, // User confirmed themselves
        performedByName: generatedName,
      })

      return new NextResponse(
        `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <title>Admin Invitation Accepted</title>
            <style>
              body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
              .container { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; max-width: 500px; }
              h1 { color: #667eea; margin: 0 0 20px 0; }
              p { color: #666; margin: 10px 0; }
              .success-icon { font-size: 48px; margin-bottom: 20px; }
            </style>
          </head>
          <body>
            <div class="container">
              <div class="success-icon">✅</div>
              <h1>Invitation Accepted!</h1>
              <p>Your acceptance has been recorded.</p>
              <p style="font-size: 14px; color: #999;">An administrator will review your request and grant access if approved.</p>
              <p style="font-size: 14px; color: #999;">You will be notified once your admin access is activated.</p>
            </div>
          </body>
        </html>
        `,
        {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }
      )
    }

    // Invalid action
    return new NextResponse(
      `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>Invalid Action</title>
          <style>
            body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
            .container { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; max-width: 500px; }
            h1 { color: #ef4444; margin: 0 0 20px 0; }
            p { color: #666; margin: 10px 0; }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>Invalid Action</h1>
            <p>Please use the Yes or No links from the email.</p>
          </div>
        </body>
      </html>
      `,
      {
        status: 400,
        headers: { "Content-Type": "text/html" },
      }
    )
  } catch (error) {
    console.error("Error processing admin confirmation:", error)
    return new NextResponse(
      `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>Error</title>
          <style>
            body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
            .container { background: white; padding: 40px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; max-width: 500px; }
            h1 { color: #ef4444; margin: 0 0 20px 0; }
            p { color: #666; margin: 10px 0; }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>Error</h1>
            <p>An error occurred while processing your request. Please try again later.</p>
          </div>
        </body>
      </html>
      `,
      {
        status: 500,
        headers: { "Content-Type": "text/html" },
      }
    )
  }
}

/**
 * POST /api/admin/confirm
 * Confirm admin invitation and grant admin role (kept for backward compatibility)
 */
export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { token, email } = body

    if (!token || !email) {
      return NextResponse.json(
        { error: "Token and email are required" },
        { status: 400 }
      )
    }

    // Get and verify the token
    const verificationToken = await getVerificationToken(token)

    if (!verificationToken) {
      return NextResponse.json(
        { error: "Invalid or expired confirmation link" },
        { status: 400 }
      )
    }

    // Check if token is for admin invitation
    if (verificationToken.type !== "admin-invitation") {
      return NextResponse.json(
        { error: "Invalid token type" },
        { status: 400 }
      )
    }

    // Check if token is expired
    if (verificationToken.expires < new Date()) {
      await deleteVerificationToken(token)
      return NextResponse.json(
        { error: "Confirmation link has expired" },
        { status: 400 }
      )
    }

    // Verify email matches
    const normalizedEmail = email.toLowerCase().trim()
    if (verificationToken.identifier.toLowerCase() !== normalizedEmail) {
      return NextResponse.json(
        { error: "Email does not match the invitation" },
        { status: 400 }
      )
    }

    // Get or create the user (but don't grant admin role yet)
    let user = await getUserByEmail(normalizedEmail)

    // Generate name and image from email
    const generatedName = generateNameFromEmail(normalizedEmail)
    const generatedImage = generateAvatarUrl(normalizedEmail, generatedName)

    if (!user) {
      // Create a new user (without admin role - pending approval)
      user = await createUser({
        email: normalizedEmail,
        name: generatedName,
        image: generatedImage,
        role: "user", // Will be updated when admin approves
        emailVerified: true,
      })
    } else {
      // Update existing user (preserve existing name/image if they exist, but don't grant admin yet)
      await updateUser(user.id, {
        emailVerified: true,
        name: user.name || generatedName,
        image: user.image || generatedImage,
      })
    }

    // Update invitation status to accepted (pending admin approval)
    const invitation = await getAdminInvitationByToken(token)
    if (invitation) {
      await updateAdminInvitation(invitation.id, {
        status: "accepted",
        respondedAt: new Date(),
      })
    }

    // Delete the used token
    await deleteVerificationToken(token)

    return NextResponse.json({
      success: true,
      message: "Admin invitation accepted! An administrator will review your request and grant access if approved.",
    })
  } catch (error) {
    console.error("Error confirming admin access:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}

