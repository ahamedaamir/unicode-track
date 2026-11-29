import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const email = searchParams.get("email");
    const trimmedEmail = (email || "").trim().toLowerCase();

    if (!trimmedEmail) {
      return NextResponse.json({ exists: false });
    }

    if (isSupabaseConfigured()) {
      const adminClient = createAdminClient();
      if (adminClient) {
        // 1. Check Supabase Auth users
        const { data: usersData } = await adminClient.auth.admin.listUsers();
        const authMatch = usersData?.users?.find(
          (u) => (u.email || "").toLowerCase() === trimmedEmail
        );
        if (authMatch) {
          const role = authMatch.user_metadata?.role || "admin";
          return NextResponse.json({
            exists: true,
            role,
            message: `An account with email '${trimmedEmail}' is already registered (${role}).`,
          });
        }

        // 2. Check students table
        const { data: studentMatch } = await adminClient
          .from("students")
          .select("id, email, full_name")
          .ilike("email", trimmedEmail)
          .maybeSingle();

        if (studentMatch) {
          return NextResponse.json({
            exists: true,
            role: "student",
            message: `A student account with email '${trimmedEmail}' already exists (${studentMatch.full_name || "Enrolled Student"}).`,
          });
        }

        // 3. Check lecturers table
        const { data: lecturerMatch } = await adminClient
          .from("lecturers")
          .select("id, email, name")
          .ilike("email", trimmedEmail)
          .maybeSingle();

        if (lecturerMatch) {
          return NextResponse.json({
            exists: true,
            role: "lecturer",
            message: `A lecturer account with email '${trimmedEmail}' already exists (${lecturerMatch.name || "Academic Lecturer"}).`,
          });
        }
      }
    }

    return NextResponse.json({ exists: false });
  } catch (err: any) {
    return NextResponse.json({ exists: false, error: err?.message });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const trimmedEmail = (body.email || "").trim().toLowerCase();

    if (!trimmedEmail) {
      return NextResponse.json({ exists: false });
    }

    if (isSupabaseConfigured()) {
      const adminClient = createAdminClient();
      if (adminClient) {
        // 1. Check Supabase Auth users
        const { data: usersData } = await adminClient.auth.admin.listUsers();
        const authMatch = usersData?.users?.find(
          (u) => (u.email || "").toLowerCase() === trimmedEmail
        );
        if (authMatch) {
          const role = authMatch.user_metadata?.role || "admin";
          return NextResponse.json({
            exists: true,
            role,
            message: `An account with email '${trimmedEmail}' is already registered (${role}).`,
          });
        }

        // 2. Check students table
        const { data: studentMatch } = await adminClient
          .from("students")
          .select("id, email, full_name")
          .ilike("email", trimmedEmail)
          .maybeSingle();

        if (studentMatch) {
          return NextResponse.json({
            exists: true,
            role: "student",
            message: `A student account with email '${trimmedEmail}' already exists (${studentMatch.full_name || "Enrolled Student"}).`,
          });
        }

        // 3. Check lecturers table
        const { data: lecturerMatch } = await adminClient
          .from("lecturers")
          .select("id, email, name")
          .ilike("email", trimmedEmail)
          .maybeSingle();

        if (lecturerMatch) {
          return NextResponse.json({
            exists: true,
            role: "lecturer",
            message: `A lecturer account with email '${trimmedEmail}' already exists (${lecturerMatch.name || "Academic Lecturer"}).`,
          });
        }
      }
    }

    return NextResponse.json({ exists: false });
  } catch (err: any) {
    return NextResponse.json({ exists: false, error: err?.message });
  }
}
