import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  checkGlobalEmailAvailability,
  checkUniversityFacultyAvailability,
  createFacultyAdminHierarchy,
  normalizeEmail,
} from "@/lib/supabase/identity";

// DELETE: Permanently delete a University / Faculty Admin
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let email = searchParams.get("email");
    let userId = searchParams.get("userId");
    let cascade = searchParams.get("cascade") === "true";

    if (!email && !userId) {
      try {
        const body = await req.json();
        email = body.email;
        userId = body.userId;
        cascade = Boolean(body.cascade);
      } catch {}
    }

    const trimmedEmail = normalizeEmail(email);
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
        let facultyIdToDelete: string | null = null;
        if (trimmedEmail) {
          const { data: fa } = await adminClient
            .from("faculty_admins")
            .select("id, faculty_id")
            .eq("normalized_email", trimmedEmail)
            .maybeSingle();
          if (fa) {
            userId = userId || fa.id;
            facultyIdToDelete = fa.faculty_id;
          }
        }

        if (!userId && trimmedEmail) {
          const { data: usersData } = await adminClient.auth.admin.listUsers();
          const matching = usersData?.users?.find(
            (u) => normalizeEmail(u.email) === trimmedEmail
          );
          if (matching) userId = matching.id;
        }

        if (cascade && facultyIdToDelete) {
          const { data: facProfiles } = await adminClient
            .from("user_profiles")
            .select("id")
            .eq("faculty_id", facultyIdToDelete);

          await Promise.allSettled([
            adminClient.from("quizzes").delete().eq("faculty_id", facultyIdToDelete),
            adminClient.from("projects").delete().eq("faculty_id", facultyIdToDelete),
            adminClient.from("students").delete().eq("faculty_id", facultyIdToDelete),
            adminClient.from("lecturers").delete().eq("faculty_id", facultyIdToDelete),
            adminClient.from("courses").delete().eq("faculty_id", facultyIdToDelete),
            adminClient.from("departments").delete().eq("faculty_id", facultyIdToDelete),
          ]);

          await adminClient.from("faculties").delete().eq("id", facultyIdToDelete);
          for (const p of facProfiles || []) {
            await adminClient.auth.admin.deleteUser(p.id).catch(() => {});
          }
          cascadeCount = 1;
        } else if (cascade && trimmedEmail) {
          await Promise.allSettled([
            adminClient.from("lecturers").delete().eq("admin_email", trimmedEmail),
            adminClient.from("students").delete().eq("admin_email", trimmedEmail),
            adminClient.from("departments").delete().eq("admin_email", trimmedEmail),
            adminClient.from("courses").delete().eq("admin_email", trimmedEmail),
            adminClient.from("projects").delete().eq("admin_email", trimmedEmail),
          ]);
        }

        if (userId) {
          const { error: delError } = await adminClient.auth.admin.deleteUser(userId);
          if (!delError) deletedFromAuth = true;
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

// POST: Direct onboard of a new Faculty Admin by the Platform Owner
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { universityName, faculty, location, email, password } = body;

    const trimmedEmail = normalizeEmail(email);
    const trimmedUni = (universityName || "").trim();
    const trimmedFaculty = (faculty || "Faculty of Computing").trim();

    if (!trimmedEmail || !password || !trimmedUni) {
      return NextResponse.json(
        { success: false, error: "University Name, Email, and Password are required." },
        { status: 400 }
      );
    }

    let userId: string | null = null;
    let universityId: string | null = null;
    let facultyId: string | null = null;
    let authCreated = false;

    if (isSupabaseConfigured()) {
      const adminClient = createAdminClient();
      if (adminClient) {
        const emailCheck = await checkGlobalEmailAvailability(adminClient, trimmedEmail);
        if (emailCheck.taken) {
          return NextResponse.json(
            { success: false, error: emailCheck.message },
            { status: 400 }
          );
        }

        const facCheck = await checkUniversityFacultyAvailability(
          adminClient,
          trimmedUni,
          trimmedFaculty
        );
        if (!facCheck.available) {
          return NextResponse.json(
            { success: false, error: facCheck.error },
            { status: 400 }
          );
        }

        const { data, error } = await adminClient.auth.admin.createUser({
          email: trimmedEmail,
          password,
          email_confirm: true,
          user_metadata: {
            role: "admin",
            university_name: trimmedUni,
            faculty: trimmedFaculty,
            location: (location || "Main Campus").trim(),
          },
        });

        if (error || !data?.user) {
          return NextResponse.json(
            { success: false, error: error?.message || "Failed to create admin user." },
            { status: 400 }
          );
        }

        userId = data.user.id;
        authCreated = true;

        try {
          const hierarchy = await createFacultyAdminHierarchy(adminClient, {
            userId,
            email: trimmedEmail,
            universityName: trimmedUni,
            facultyName: trimmedFaculty,
            location: location || "Main Campus",
          });
          universityId = hierarchy.university.id;
          facultyId = hierarchy.faculty.id;
        } catch (hierErr: any) {
          await adminClient.auth.admin.deleteUser(userId).catch(() => {});
          return NextResponse.json(
            { success: false, error: hierErr?.message || "Failed to link faculty hierarchy." },
            { status: 400 }
          );
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `Faculty Admin account '${trimmedEmail}' created successfully.`,
      admin: {
        id: userId || `admin-${Date.now()}`,
        email: trimmedEmail,
        universityId,
        universityName: trimmedUni,
        facultyId,
        faculty: trimmedFaculty,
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
