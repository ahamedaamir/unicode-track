import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  verifySessionToken,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveUserContext } from "@/lib/supabase/identity";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      email,
      role,
      id,
      name,
      adminEmail,
      universityId,
      universityName,
      facultyId,
      faculty,
      departmentId,
      mustChangePassword,
    } = body;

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

    let resolvedFacultyId = facultyId;
    let resolvedUniversityId = universityId;
    let resolvedUniName = universityName;
    let resolvedFacultyName = faculty;
    let resolvedAdminEmail = adminEmail;
    let resolvedDeptId = departmentId;

    const adminClient = createAdminClient();
    if (adminClient) {
      const ctx = await resolveUserContext(adminClient, { email: trimmedEmail });
      if (ctx) {
        resolvedFacultyId = resolvedFacultyId || ctx.profile?.faculty_id;
        resolvedDeptId = resolvedDeptId || ctx.profile?.department_id;
        resolvedUniversityId = resolvedUniversityId || ctx.university?.id;
        resolvedUniName = resolvedUniName || ctx.university?.name;
        resolvedFacultyName = resolvedFacultyName || ctx.faculty?.name;
        resolvedAdminEmail = resolvedAdminEmail || ctx.facultyAdmin?.email;
      }
    }

    const token = await createSessionToken({
      id: id || `usr-${Date.now()}`,
      email: trimmedEmail,
      role,
      name: name || "University User",
      adminEmail: resolvedAdminEmail || (role === "admin" ? trimmedEmail : ""),
      universityId: resolvedUniversityId,
      universityName: resolvedUniName,
      facultyId: resolvedFacultyId,
      faculty: resolvedFacultyName,
      departmentId: resolvedDeptId,
      mustChangePassword: Boolean(mustChangePassword),
    });

    const response = NextResponse.json({
      success: true,
      message: "Session established successfully.",
      user: {
        email: trimmedEmail,
        role,
        name: name || "University User",
        adminEmail: resolvedAdminEmail,
        universityId: resolvedUniversityId,
        universityName: resolvedUniName,
        facultyId: resolvedFacultyId,
        faculty: resolvedFacultyName,
        departmentId: resolvedDeptId,
        mustChangePassword: Boolean(mustChangePassword),
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
    return response;
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to establish session." },
      { status: 500 }
    );
  }
}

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

    let resolvedMustChange = Boolean(session.mustChangePassword);
    const adminClient = createAdminClient();
    if (adminClient && (session.role === "student" || session.role === "lecturer")) {
      try {
        if (session.role === "student") {
          const { data: std } = await adminClient
            .from("students")
            .select("must_change_password")
            .ilike("email", session.email)
            .maybeSingle();
          if (std && typeof std.must_change_password === "boolean") {
            resolvedMustChange = std.must_change_password;
          }
        } else if (session.role === "lecturer") {
          const { data: lec } = await adminClient
            .from("lecturers")
            .select("has_changed_default_password")
            .ilike("email", session.email)
            .maybeSingle();
          if (lec && typeof lec.has_changed_default_password === "boolean") {
            resolvedMustChange = !lec.has_changed_default_password;
          }
        }
      } catch {
        // Keep token fallback if DB lookup fails
      }
    }

    return NextResponse.json({
      authenticated: true,
      user: {
        id: session.id,
        email: session.email,
        role: session.role,
        name: session.name,
        adminEmail: session.adminEmail,
        universityId: session.universityId,
        universityName: session.universityName,
        facultyId: session.facultyId,
        faculty: session.faculty,
        departmentId: session.departmentId,
        mustChangePassword: resolvedMustChange,
      },
    });
  } catch {
    return NextResponse.json({ authenticated: false });
  }
}
