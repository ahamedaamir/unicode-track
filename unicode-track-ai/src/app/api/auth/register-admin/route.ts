import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { universityName, faculty, location, email, password } = body;

    const trimmedEmail = email?.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      return NextResponse.json(
        { success: false, error: "Email and password are required." },
        { status: 400 }
      );
    }

    let userId: string | null = null;
    let authCreated = false;

    if (isSupabaseConfigured()) {
      try {
        const adminClient = createAdminClient();
        if (adminClient) {
          // 1. Cross-Role Check: Verify email is not already in students table
          const { data: stdMatch } = await adminClient
            .from("students")
            .select("id, email, full_name")
            .ilike("email", trimmedEmail)
            .maybeSingle();

          if (stdMatch) {
            return NextResponse.json(
              {
                success: false,
                error: `A user with email '${trimmedEmail}' is already registered as a student (${stdMatch.full_name || "Enrolled Student"}). Duplicate users cannot be created.`,
              },
              { status: 400 }
            );
          }

          // 2. Cross-Role Check: Verify email is not already in lecturers table
          const { data: lecMatch } = await adminClient
            .from("lecturers")
            .select("id, email, name")
            .ilike("email", trimmedEmail)
            .maybeSingle();

          if (lecMatch) {
            return NextResponse.json(
              {
                success: false,
                error: `A user with email '${trimmedEmail}' is already registered as a lecturer (${lecMatch.name || "Academic Lecturer"}). Duplicate users cannot be created.`,
              },
              { status: 400 }
            );
          }

          // 3. Auth Check: Verify email does not already exist in Supabase Auth
          const { data: existingUsers } = await adminClient.auth.admin.listUsers();
          const existing = existingUsers?.users?.find(
            (u) => (u.email || "").toLowerCase() === trimmedEmail
          );
          if (existing) {
            return NextResponse.json(
              {
                success: false,
                error: `An administrator account with email '${trimmedEmail}' already exists. Duplicate users cannot be created.`,
              },
              { status: 400 }
            );
          }

          // 4. Attempt to create the user with admin privileges and auto-confirmed email
          const { data: userData, error: createError } = await adminClient.auth.admin.createUser({
            email: trimmedEmail,
            password,
            email_confirm: true,
            user_metadata: {
              role: "admin",
              university_name: universityName || "University",
              faculty: faculty || "Faculty of Computing",
              location: location || "",
            },
          });

          if (!createError && userData?.user) {
            userId = userData.user.id;
            authCreated = true;
          } else if (createError) {
            return NextResponse.json(
              {
                success: false,
                error: createError.message || "Failed to create administrator account",
              },
              { status: 400 }
            );
          }
        } else {
          // Fallback to regular signUp
          const supabase = createClient();
          const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
            email: trimmedEmail,
            password,
            options: {
              data: {
                role: "admin",
                university_name: universityName || "University",
              },
            },
          });
          if (signUpError) {
            return NextResponse.json(
              { success: false, error: signUpError.message },
              { status: 400 }
            );
          }
          if (signUpData?.user) {
            userId = signUpData.user.id;
            authCreated = true;
          }
        }
      } catch (err: any) {
        console.error("Supabase admin registration warning:", err?.message || err);
        return NextResponse.json(
          { success: false, error: err?.message || "Registration failed" },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      authCreated,
      user: {
        id: userId || `admin-${Date.now()}`,
        email: trimmedEmail,
        role: "admin",
        universityName: universityName || "University",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
