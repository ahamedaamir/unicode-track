import { NextRequest, NextResponse } from "next/server";
import { createClient as createStatelessClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { normalizeEmail } from "@/lib/supabase/identity";
import {
  createSessionToken,
  verifySessionToken,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from "@/lib/auth/session";

/**
 * POST /api/auth/change-password
 * Updates the password in Supabase Auth (auth.users) and role table (lecturers / students)
 * for admins, lecturers, and students.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, currentPassword, newPassword, role } = body;

    const trimmedEmail = normalizeEmail(email);
    if (!trimmedEmail || !newPassword || String(newPassword).length < 8) {
      return NextResponse.json(
        { success: false, error: "Valid email and password (min 8 characters) are required." },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ success: true, supabaseUpdated: false });
    }

    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json({ success: true, supabaseUpdated: false });
    }

    const { data: profile } = await adminClient
      .from("user_profiles")
      .select("id, role")
      .eq("normalized_email", trimmedEmail)
      .maybeSingle();

    const targetRole = profile?.role || role;
    let authUserId = profile?.id;

    if (!authUserId) {
      const { data: usersData } = await adminClient.auth.admin.listUsers();
      const found = usersData?.users?.find((u) => normalizeEmail(u.email) === trimmedEmail);
      authUserId = found?.id;
    }

    // Verify current password when provided
    if (typeof currentPassword === "string" && currentPassword.length > 0) {
      let verified = false;

      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (authUserId && supabaseUrl && anonKey) {
        const stateless = createStatelessClient(supabaseUrl, anonKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const { error: signInErr } = await stateless.auth.signInWithPassword({
          email: trimmedEmail,
          password: currentPassword,
        });
        if (!signInErr) {
          verified = true;
        }
      }

      if (!verified && targetRole === "student") {
        const { data: std } = await adminClient
          .from("students")
          .select("default_password")
          .ilike("email", trimmedEmail)
          .maybeSingle();
        if (std) {
          const expected = std.default_password || "12345678";
          if (currentPassword === expected) verified = true;
        }
      } else if (!verified && targetRole === "lecturer") {
        const { data: lec } = await adminClient
          .from("lecturers")
          .select("default_password")
          .ilike("email", trimmedEmail)
          .maybeSingle();
        if (lec) {
          const expected = lec.default_password || "12345678";
          if (currentPassword === expected) verified = true;
        }
      }

      if (!verified && (authUserId || targetRole === "student" || targetRole === "lecturer")) {
        return NextResponse.json(
          { success: false, error: "Current password is incorrect." },
          { status: 401 }
        );
      }
    }

    if (authUserId) {
      const { error: authErr } = await adminClient.auth.admin.updateUserById(authUserId, {
        password: newPassword,
      });
      if (authErr) {
        return NextResponse.json(
          { success: false, error: authErr.message || "Failed to update auth password." },
          { status: 400 }
        );
      }
    }

    if (targetRole === "student") {
      await adminClient
        .from("students")
        .update({
          default_password: newPassword,
          must_change_password: false,
        })
        .ilike("email", trimmedEmail);
    } else if (targetRole === "lecturer") {
      await adminClient
        .from("lecturers")
        .update({
          default_password: newPassword,
          has_changed_default_password: true,
          status: "Active",
        })
        .ilike("email", trimmedEmail);
    }

    const response = NextResponse.json({ success: true, supabaseUpdated: true });

    // Refresh session cookie to clear mustChangePassword flag if currently signed in
    const existingCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (existingCookie) {
      const session = await verifySessionToken(existingCookie);
      if (session && normalizeEmail(session.email) === trimmedEmail) {
        const refreshedToken = await createSessionToken({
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
          mustChangePassword: false,
        });
        response.cookies.set(SESSION_COOKIE_NAME, refreshedToken, SESSION_COOKIE_OPTIONS);
      }
    }

    return response;
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update password." },
      { status: 500 }
    );
  }
}
