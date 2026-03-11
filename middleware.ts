/**
 * Next.js middleware for route protection and session validation
 * NextAuth v5 (Auth.js) compatible
 */

import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  // Public routes that don't require authentication
  const publicRoutes = [
    "/",
    "/api/auth",
    "/api/admin/confirm",
    "/admin/verify-otp",
    "/verification-pending",
  ]

  // Check if route is public
  const isPublicRoute = publicRoutes.some(route => pathname === route || pathname.startsWith(route))
  
  // Skip static assets
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    /\.(svg|png|jpg|jpeg|gif|webp|ico)$/.test(pathname)
  ) {
    return NextResponse.next()
  }

  // Allow public routes
  if (isPublicRoute) {
    return NextResponse.next()
  }

  // Check for session token (try most common cookie name first)
  const sessionToken = 
    request.cookies.get("authjs.session-token")?.value || 
    request.cookies.get("__Secure-authjs.session-token")?.value ||
    request.cookies.get("next-auth.session-token")?.value

  // Redirect to login if no session token
  if (!sessionToken) {
    const loginUrl = new URL("/", request.url)
    loginUrl.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(loginUrl)
  }
  
  // Verify session server-side by calling internal validation endpoint
  try {
    const origin = new URL(request.url).origin
    const validateRes = await fetch(`${origin}/api/auth/validate`, {
      method: "GET",
      headers: {
        // Forward cookies so the server can verify the session
        cookie: request.headers.get("cookie") || "",
      },
    })

    if (validateRes.status !== 200) {
      const loginUrl = new URL("/", request.url)
      loginUrl.searchParams.set("callbackUrl", pathname)
      return NextResponse.redirect(loginUrl)
    }
  } catch (err) {
    // If validation fails due to network or unexpected error, redirect to login
    const loginUrl = new URL("/", request.url)
    loginUrl.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - api/auth (NextAuth routes)
     * - api/admin/confirm (admin confirmation endpoint - accessible via email links)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - root page (/) - login page
     * - public files (public folder)
     */
    "/((?!api/auth|api/admin/confirm|_next/static|_next/image|favicon.ico|^/$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}

