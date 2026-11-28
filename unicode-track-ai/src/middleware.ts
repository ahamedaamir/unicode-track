import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken, SESSION_COOKIE_NAME } from "@/lib/auth/session";

/**
 * Next.js Edge Middleware for Backend Login Security
 * Strictly protects all dashboard routes from unauthorized direct URL access.
 * Prevents anyone from accessing /dashboard or /dashboard/* without valid credentials.
 */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // 1. Check if accessing protected dashboard routes
  const isDashboardRoute = pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const isChangePasswordRoute = pathname === "/change-password";

  if (isDashboardRoute || isChangePasswordRoute) {
    const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = sessionCookie ? await verifySessionToken(sessionCookie) : null;

    // If no valid authenticated session exists: strictly redirect to /login
    if (!session || !session.email || !session.role) {
      const loginUrl = new URL("/login", req.url);
      loginUrl.searchParams.set("redirect", pathname);

      const response = NextResponse.redirect(loginUrl);
      if (sessionCookie) {
        response.cookies.delete(SESSION_COOKIE_NAME);
      }
      return response;
    }

    // Role-based URL navigation protection
    if (session.role === "student") {
      const isAllowedForStudent =
        pathname === "/dashboard/student" ||
        pathname.startsWith("/dashboard/student/") ||
        pathname === "/dashboard/projects" ||
        pathname.startsWith("/dashboard/projects/") ||
        pathname === "/dashboard/courses" ||
        pathname.startsWith("/dashboard/courses/") ||
        pathname === "/dashboard/test" ||
        pathname.startsWith("/dashboard/test/") ||
        pathname === "/dashboard/quizzes" ||
        pathname.startsWith("/dashboard/quizzes/") ||
        pathname === "/dashboard/hackathons" ||
        pathname.startsWith("/dashboard/hackathons/") ||
        pathname === "/dashboard/settings" ||
        pathname === "/dashboard/profile" ||
        pathname === "/dashboard";

      // If a student tries to navigate to admin-only management URLs, redirect to student workspace
      if (!isAllowedForStudent) {
        return NextResponse.redirect(new URL("/dashboard/student", req.url));
      }
    } else if (session.role === "lecturer") {
      const isAdminOnly =
        pathname === "/dashboard/departments" ||
        pathname === "/dashboard/lecturers";

      if (isAdminOnly) {
        return NextResponse.redirect(new URL("/dashboard", req.url));
      }
    }

    // Valid authenticated session: permit access
    const response = NextResponse.next();
    response.headers.set("x-user-role", session.role);
    response.headers.set("x-user-email", session.email);
    return response;
  }

  // 2. If user already has a valid session and visits /login or /register, redirect to dashboard
  if (pathname === "/login" || pathname === "/register") {
    const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (sessionCookie) {
      const session = await verifySessionToken(sessionCookie);
      if (session && session.email && session.role) {
        const destination = session.role === "student" ? "/dashboard/student" : "/dashboard";
        return NextResponse.redirect(new URL(destination, req.url));
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard",
    "/dashboard/:path*",
    "/change-password",
    "/login",
    "/register",
  ],
};
