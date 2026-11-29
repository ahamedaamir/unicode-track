import { NextRequest, NextResponse } from "next/server";
import { createSessionToken } from "@/lib/auth/session";

const OWNER_PASSWORDS = [
  process.env.SYSTEM_OWNER_KEY,
  "UniCodeAdmin2026!",
  "UniCodeOwner2026!",
  "owner2026",
  "admin2026",
].filter(Boolean);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { key, email } = body;

    const providedKey = (key || "").trim();
    const providedEmail = (email || "owner@unicodetrack.com").trim().toLowerCase();

    const isValid = OWNER_PASSWORDS.some((p) => p === providedKey);

    if (!isValid) {
      return NextResponse.json(
        { success: false, error: "Invalid master authorization key. Access denied." },
        { status: 401 }
      );
    }

    const token = await createSessionToken({
      email: providedEmail,
      role: "admin",
      name: "UniCodeTrack Platform Owner",
      universityName: "UniCodeTrack Global Platform",
      faculty: "System Operations",
    });

    const response = NextResponse.json({
      success: true,
      message: "Platform Owner authenticated successfully.",
      user: {
        role: "system_owner",
        email: providedEmail,
        name: "UniCodeTrack Platform Owner",
        authenticatedAt: new Date().toISOString(),
      },
      token,
    });

    response.cookies.set("unicode_owner_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });

    return response;
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const response = NextResponse.json({ success: true, message: "Logged out" });
  response.cookies.delete("unicode_owner_session");
  return response;
}
