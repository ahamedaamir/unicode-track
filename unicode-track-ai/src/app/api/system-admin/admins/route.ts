import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/client";

// DELETE: Permanently delete a University Admin
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let email = searchParams.get("email");
    let userId = searchParams.get("userId");
    let cascade = searchParams.get("cascade") === "true";

    // Also check body if not in query params
    if (!email && !userId) {
      try {
        const body = await req.json();
        email = body.email;
        userId = body.userId;
        cascade = Boolean(body.cascade);
      } catch {}
    }

    const trimmedEmail = (email || "").trim().toLowerCase();
    if (!trimmedEmail && !userId) {
      return NextResponse.json(
        { success: false, error: "Admin email or userId is required for deletion." },
        { status: 400 }
      );
    }

    let deletedFromAuth = false;
    let cascadeCount = 0;

    if (isSupabaseConfigured()) {
      const adminClient = createAdminClient();
      if (adminClient) {
        try {
          // If userId not provided, locate it via email
          if (!userId && trimmedEmail) {
            const { data: usersData } = await adminClient.auth.admin.listUsers();
            const matching = usersData?.users?.find(
              (u) => (u.email || "").toLowerCase() === trimmedEmail
            );
            if (matching) {
              userId = matching.id;
            }
          }

          // Delete from Supabase Auth
          if (userId) {
            const { error: delError } = await adminClient.auth.admin.deleteUser(userId);
            if (!delError) {
              deletedFromAuth = true;
            } else {
              console.warn("Supabase auth user delete warning:", delError.message);
            }
          }

          // Cascade deletion if requested and email is known
          if (cascade && trimmedEmail) {
            const [delLec, delStd, delDept, delCrs, delPrj] = await Promise.allSettled([
              adminClient.from("lecturers").delete().eq("admin_email", trimmedEmail),
              adminClient.from("students").delete().eq("admin_email", trimmedEmail),
              adminClient.from("departments").delete().eq("admin_email", trimmedEmail),
              adminClient.from("courses").delete().eq("admin_email", trimmedEmail),
              adminClient.from("projects").delete().eq("admin_email", trimmedEmail),
            ]);

            cascadeCount = [delLec, delStd, delDept, delCrs, delPrj].filter(
              (r) => r.status === "fulfilled"
            ).length;
          }
        } catch (err: any) {
          console.error("Supabase admin deletion error:", err?.message || err);
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `Administrator '${trimmedEmail || userId}' successfully deleted.`,
      email: trimmedEmail,
      deletedFromAuth,
      cascadeCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to delete university admin" },
      { status: 500 }
    );
  }
}

// POST: Direct onboard of a new University Admin by the Platform Owner
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { universityName, faculty, location, email, password } = body;

    const trimmedEmail = (email || "").trim().toLowerCase();
    if (!trimmedEmail || !password || !universityName) {
      return NextResponse.json(
        { success: false, error: "University Name, Email, and Password are required." },
        { status: 400 }
      );
    }

    let userId: string | null = null;
    let authCreated = false;

    if (isSupabaseConfigured()) {
      const adminClient = createAdminClient();
      if (adminClient) {
        try {
          // 1. Cross-role check: students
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

          // 2. Cross-role check: lecturers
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

          // 3. Auth list check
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

          const { data, error } = await adminClient.auth.admin.createUser({
            email: trimmedEmail,
            password,
            email_confirm: true,
            user_metadata: {
              role: "admin",
              university_name: universityName.trim(),
              faculty: (faculty || "Faculty of Computing").trim(),
              location: (location || "Main Campus").trim(),
            },
          });

          if (!error && data?.user) {
            userId = data.user.id;
            authCreated = true;
          } else if (error) {
            return NextResponse.json(
              { success: false, error: error.message },
              { status: 400 }
            );
          }
        } catch (err: any) {
          console.error("Owner create admin error:", err?.message || err);
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `University Admin account '${trimmedEmail}' created successfully.`,
      admin: {
        id: userId || `admin-${Date.now()}`,
        email: trimmedEmail,
        universityName: universityName.trim(),
        faculty: (faculty || "Faculty of Computing").trim(),
        location: (location || "Main Campus").trim(),
        status: "Verified",
        registeredAt: new Date().toISOString(),
        authCreated,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
