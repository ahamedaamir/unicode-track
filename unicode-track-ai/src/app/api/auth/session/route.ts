import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  verifySessionToken,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from "@/lib/auth/session";

/**
 * POST /api/auth/session
 * Establishes an authenticated backend session with signed HTTP cookie
 * when valid user credentials have been confirmed.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, role, id, name, adminEmail, universityName, faculty } = body;

    const trimmedEmail = email?.trim().toLowerCase();
    if (!trimmedEmail || !role) {
      return NextResponse.json(
        { success: false, error: "Email and role are required to establish session." },
        { status: 400 }
      );
    }

    if (!["admin", "lecturer", "student"].includes(role)) {
      return NextResponse.json(
        { success: false, error: "Invalid role specified." },
        { status: 400 }
      );
    }

    // Generate cryptographically signed token
    const token = await createSessionToken({
      id: id || `usr-${Date.now()}`,
      email: trimmedEmail,
      role,
      name: name || "University User",
      adminEmail: adminEmail || "admin@university.edu",
      universityName,
      faculty,
    });

    const response = NextResponse.json({
      success: true,
      message: "Session established successfully.",
      user: {
        email: trimmedEmail,
        role,
        name: name || "University User",
      },
    });

    // Set secure HTTP session cookie
    response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
    return response;
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to establish session." },
      { status: 500 }
    );
  }
}

/**
 * GET /api/auth/session
 * Checks whether the incoming request possesses a valid, unexpired session cookie.
 */
export async function GET(req: NextRequest) {
  try {
    const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (!sessionCookie) {
      return NextResponse.json({ authenticated: false });
    }

    const session = await verifySessionToken(sessionCookie);
    if (!session || !session.email || !session.role) {
      const response = NextResponse.json({ authenticated: false });
      response.cookies.delete(SESSION_COOKIE_NAME);
      return response;
    }

    return NextResponse.json({
      authenticated: true,
      user: {
        id: session.id,
        email: session.email,
        role: session.role,
        name: session.name,
        adminEmail: session.adminEmail,
        universityName: session.universityName,
        faculty: session.faculty,
      },
    });
  } catch {
    return NextResponse.json({ authenticated: false });
  }
}

/**
 * DELETE /api/auth/session
 * Destroys the active session cookie.
 */
export async function DELETE() {
  const response = NextResponse.json({ success: true, message: "Logged out." });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
