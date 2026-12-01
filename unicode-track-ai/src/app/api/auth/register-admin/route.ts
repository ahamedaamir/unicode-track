import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  checkGlobalEmailAvailability,
  checkUniversityFacultyAvailability,
  createFacultyAdminHierarchy,
  normalizeEmail,
} from "@/lib/supabase/identity";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { universityName, faculty, location, email, password, fullName } = body;

    const trimmedEmail = normalizeEmail(email);
    const trimmedUni = (universityName || "").trim();
    const trimmedFaculty = (faculty || "Faculty of Computing").trim();

    if (!trimmedEmail || !password || !trimmedUni) {
      return NextResponse.json(
        { success: false, error: "University name, email, and password are required." },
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
        // 1. Enforce One email = One account = One role across all tables & auth.users
        const emailCheck = await checkGlobalEmailAvailability(adminClient, trimmedEmail);
        if (emailCheck.taken) {
          return NextResponse.json(
            { success: false, error: emailCheck.message },
            { status: 400 }
          );
        }

        // 2. Enforce Rule 1 & Rule 3: Same university + same faculty cannot register twice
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

        // 3. Create Supabase Auth user
        const { data: userData, error: createError } = await adminClient.auth.admin.createUser({
          email: trimmedEmail,
          password,
          email_confirm: true,
          user_metadata: {
            role: "admin",
            university_name: trimmedUni,
            faculty: trimmedFaculty,
            location: (location || "").trim(),
            full_name: (fullName || `${trimmedUni} Administrator`).trim(),
          },
        });

        if (createError || !userData?.user) {
          return NextResponse.json(
            {
              success: false,
              error: createError?.message || "Failed to create administrator account.",
            },
            { status: 400 }
          );
        }

        userId = userData.user.id;
        authCreated = true;

        // 4. Create relational hierarchy: universities -> faculties -> user_profiles -> faculty_admins
        try {
          const hierarchy = await createFacultyAdminHierarchy(adminClient, {
            userId,
            email: trimmedEmail,
            universityName: trimmedUni,
            facultyName: trimmedFaculty,
            location,
            fullName,
          });
          universityId = hierarchy.university.id;
          facultyId = hierarchy.faculty.id;
        } catch (hierErr: any) {
          // Roll back auth.users if relational hierarchy insert failed
          await adminClient.auth.admin.deleteUser(userId).catch(() => {});
          return NextResponse.json(
            {
              success: false,
              error: hierErr?.message || "Failed to register university & faculty.",
            },
            { status: 400 }
          );
        }
      } else {
        const supabase = createClient();
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              role: "admin",
              university_name: trimmedUni,
              faculty: trimmedFaculty,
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
    }

    return NextResponse.json({
      success: true,
      authCreated,
      user: {
        id: userId || `admin-${Date.now()}`,
        email: trimmedEmail,
        role: "admin",
        universityId,
        universityName: trimmedUni,
        facultyId,
        faculty: trimmedFaculty,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
