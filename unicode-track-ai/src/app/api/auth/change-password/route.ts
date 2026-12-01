import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { normalizeEmail } from "@/lib/supabase/identity";

/**
 * POST /api/auth/change-password
 * Updates the password in Supabase Auth (auth.users) and role table (lecturers / students).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, newPassword, role } = body;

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

    return NextResponse.json({ success: true, supabaseUpdated: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update password." },
      { status: 500 }
    );
  }
}
