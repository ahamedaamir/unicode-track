import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { createClient as createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSessionToken, SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS } from "@/lib/auth/session";
import {
  normalizeEmail,
  provisionAuthUserAndProfile,
  resolveUserContext,
} from "@/lib/supabase/identity";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password } = body;

    const trimmedEmail = normalizeEmail(email);
    if (!trimmedEmail || !password) {
      return NextResponse.json(
        { success: false, error: "Email and password are required." },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { success: false, error: "Supabase authentication is not configured." },
        { status: 500 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const adminClient = createAdminClient();

    // 1. Primary Supabase Auth sign-in for ALL users (admin, lecturer, student)
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });

    if (!authError && authData?.user && adminClient) {
      const ctx = await resolveUserContext(adminClient, {
        userId: authData.user.id,
        email: trimmedEmail,
      });

      const meta = authData.user.user_metadata || {};
      const role = (ctx?.profile?.role || meta.role || "admin") as "admin" | "lecturer" | "student";
      const facultyId = ctx?.profile?.faculty_id || meta.faculty_id || undefined;
      const universityId = ctx?.university?.id || undefined;
      const universityName = ctx?.university?.name || meta.university_name || "University";
      const facultyName = ctx?.faculty?.name || meta.faculty || "Faculty";
      const facultyAdminEmail = ctx?.facultyAdmin?.email || meta.admin_email || (role === "admin" ? trimmedEmail : "");

      if (ctx?.profile && ctx.profile.is_active === false) {
        return NextResponse.json(
          { success: false, error: "This account has been deactivated by your faculty administrator." },
          { status: 403 }
        );
      }

      if (role === "admin") {
        const displayName = ctx?.profile?.full_name || `${universityName} Administrator`;
        const token = await createSessionToken({
          id: authData.user.id,
          email: trimmedEmail,
          role: "admin",
          name: displayName,
          adminEmail: trimmedEmail,
          universityId,
          universityName,
          facultyId,
          faculty: facultyName,
        });

        const response = NextResponse.json({
          success: true,
          user: {
            id: authData.user.id,
            email: trimmedEmail,
            role: "admin",
            name: displayName,
            universityId,
            universityName,
            facultyId,
            faculty: facultyName,
            adminEmail: trimmedEmail,
          },
        });
        response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
        return response;
      }

      if (role === "lecturer") {
        const { data: lecturerData } = await adminClient
          .from("lecturers")
          .select("*")
          .ilike("email", trimmedEmail)
          .maybeSingle();

        if (lecturerData?.status === "Deactivated") {
          return NextResponse.json(
            { success: false, error: "This lecturer account has been deactivated by the faculty administrator." },
            { status: 403 }
          );
        }

        const displayName = lecturerData?.name || ctx?.profile?.full_name || "Academic Lecturer";
        const departmentId = lecturerData?.department_id || ctx?.profile?.department_id || undefined;
        const resolvedAdminEmail = facultyAdminEmail || lecturerData?.admin_email || "";

        const mustChange = lecturerData ? !Boolean(lecturerData.has_changed_default_password) : false;

        const token = await createSessionToken({
          id: lecturerData?.id || authData.user.id,
          email: trimmedEmail,
          role: "lecturer",
          name: displayName,
          adminEmail: resolvedAdminEmail,
          universityId,
          universityName,
          facultyId: lecturerData?.faculty_id || facultyId,
          faculty: facultyName,
          departmentId,
          mustChangePassword: mustChange,
        });

        const response = NextResponse.json({
          success: true,
          user: {
            id: lecturerData?.id || authData.user.id,
            authUserId: authData.user.id,
            email: trimmedEmail,
            role: "lecturer",
            name: displayName,
            position: lecturerData?.position,
            departmentId,
            facultyId: lecturerData?.faculty_id || facultyId,
            universityId,
            universityName,
            faculty: facultyName,
            adminEmail: resolvedAdminEmail,
            hasChangedDefaultPassword: Boolean(lecturerData?.has_changed_default_password),
            mustChangePassword: mustChange,
          },
        });
        response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
        return response;
      }

      if (role === "student") {
        const { data: studentData } = await adminClient
          .from("students")
          .select("*")
          .ilike("email", trimmedEmail)
          .maybeSingle();

        if (studentData?.account_status === "inactive") {
          return NextResponse.json(
            { success: false, error: "This student account has been deactivated by the faculty administrator." },
            { status: 403 }
          );
        }

        const displayName = studentData?.full_name || ctx?.profile?.full_name || "Enrolled Student";
        const departmentId = studentData?.department_id || ctx?.profile?.department_id || undefined;
        const resolvedAdminEmail = facultyAdminEmail || studentData?.admin_email || "";

        const mustChange = studentData ? Boolean(studentData.must_change_password) : false;

        const token = await createSessionToken({
          id: studentData?.id || authData.user.id,
          email: trimmedEmail,
          role: "student",
          name: displayName,
          adminEmail: resolvedAdminEmail,
          universityId,
          universityName,
          facultyId: studentData?.faculty_id || facultyId,
          faculty: facultyName,
          departmentId,
          mustChangePassword: mustChange,
        });

        const response = NextResponse.json({
          success: true,
          user: {
            id: studentData?.id || authData.user.id,
            authUserId: authData.user.id,
            email: trimmedEmail,
            role: "student",
            name: displayName,
            studentId: studentData?.student_id,
            departmentId,
            academicYear: studentData?.academic_year || 1,
            semester: studentData?.semester || 1,
            facultyId: studentData?.faculty_id || facultyId,
            universityId,
            universityName,
            faculty: facultyName,
            mustChangePassword: mustChange,
            adminEmail: resolvedAdminEmail,
          },
        });
        response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
        return response;
      }
    }

    // 2. Legacy student/lecturer migration fallback:
    // If a student or lecturer exists in table without an auth.users record yet,
    // verify default_password, provision their Supabase Auth + user_profiles row, and sign in.
    if (adminClient) {
      const { data: studentData } = await adminClient
        .from("students")
        .select("*")
        .ilike("email", trimmedEmail)
        .maybeSingle();

      if (studentData && !studentData.auth_user_id) {
        if (studentData.account_status === "inactive") {
          return NextResponse.json(
            { success: false, error: "This student account has been deactivated by the faculty administrator." },
            { status: 403 }
          );
        }
        const validStudentPassword = studentData.default_password || "";
        if (password === validStudentPassword || (validStudentPassword === "" && password === "12345678")) {
          const ctx = await resolveUserContext(adminClient, { email: studentData.admin_email });
          const facultyId = studentData.faculty_id || ctx?.profile?.faculty_id;
          if (facultyId && studentData.department_id) {
            try {
              const authUserId = await provisionAuthUserAndProfile(adminClient, {
                email: trimmedEmail,
                password,
                role: "student",
                facultyId,
                departmentId: studentData.department_id,
                fullName: studentData.full_name || "Enrolled Student",
                adminEmail: studentData.admin_email || "",
              });
              await adminClient
                .from("students")
                .update({ auth_user_id: authUserId, faculty_id: facultyId })
                .eq("id", studentData.id);
            } catch {
              // Continue establishing session if auth already existed
            }
          }

          const mustChange = Boolean(studentData.must_change_password);
          const token = await createSessionToken({
            id: studentData.id,
            email: trimmedEmail,
            role: "student",
            name: studentData.full_name || "Enrolled Student",
            adminEmail: studentData.admin_email || "",
            facultyId: facultyId || undefined,
            departmentId: studentData.department_id || undefined,
            mustChangePassword: mustChange,
          });

          const response = NextResponse.json({
            success: true,
            user: {
              id: studentData.id,
              email: trimmedEmail,
              role: "student",
              name: studentData.full_name || "Enrolled Student",
              studentId: studentData.student_id,
              departmentId: studentData.department_id,
              facultyId: facultyId || undefined,
              mustChangePassword: mustChange,
              adminEmail: studentData.admin_email || "",
            },
          });
          response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
          return response;
        }
      }

      const { data: lecturerData } = await adminClient
        .from("lecturers")
        .select("*")
        .ilike("email", trimmedEmail)
        .maybeSingle();

      if (lecturerData && !lecturerData.auth_user_id) {
        if (lecturerData.status === "Deactivated") {
          return NextResponse.json(
            { success: false, error: "This lecturer account has been deactivated by the faculty administrator." },
            { status: 403 }
          );
        }
        const validLecturerPassword = lecturerData.default_password || "12345678";
        if (password === validLecturerPassword) {
          const ctx = await resolveUserContext(adminClient, { email: lecturerData.admin_email });
          const facultyId = lecturerData.faculty_id || ctx?.profile?.faculty_id;
          if (facultyId && lecturerData.department_id) {
            try {
              const authUserId = await provisionAuthUserAndProfile(adminClient, {
                email: trimmedEmail,
                password,
                role: "lecturer",
                facultyId,
                departmentId: lecturerData.department_id,
                fullName: lecturerData.name || "Academic Lecturer",
                adminEmail: lecturerData.admin_email || "",
              });
              await adminClient
                .from("lecturers")
                .update({ auth_user_id: authUserId, faculty_id: facultyId })
                .eq("id", lecturerData.id);
            } catch { }
          }

          const mustChange = !Boolean(lecturerData.has_changed_default_password);
          const token = await createSessionToken({
            id: lecturerData.id,
            email: trimmedEmail,
            role: "lecturer",
            name: lecturerData.name || "Academic Lecturer",
            adminEmail: lecturerData.admin_email || "",
            facultyId: facultyId || undefined,
            departmentId: lecturerData.department_id || undefined,
            mustChangePassword: mustChange,
          });

          const response = NextResponse.json({
            success: true,
            user: {
              id: lecturerData.id,
              email: trimmedEmail,
              role: "lecturer",
              name: lecturerData.name || "Academic Lecturer",
              position: lecturerData.position,
              departmentId: lecturerData.department_id,
              facultyId: facultyId || undefined,
              adminEmail: lecturerData.admin_email || "",
              hasChangedDefaultPassword: Boolean(lecturerData.has_changed_default_password),
              mustChangePassword: mustChange,
            },
          });
          response.cookies.set(SESSION_COOKIE_NAME, token, SESSION_COOKIE_OPTIONS);
          return response;
        }
      }
    }

    return NextResponse.json(
      { success: false, error: "Invalid university email or password. Please verify your credentials." },
      { status: 401 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
