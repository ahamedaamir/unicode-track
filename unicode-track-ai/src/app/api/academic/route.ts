import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { verifySessionToken, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import {
  checkGlobalEmailAvailability,
  normalizeEmail,
  provisionAuthUserAndProfile,
  resolveUserContext,
} from "@/lib/supabase/identity";

async function resolveCallerSession(req: NextRequest, adminClient: any) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session || !session.email || !session.role) return null;

  const ctx = await resolveUserContext(adminClient, {
    userId: session.role === "admin" ? session.id : undefined,
    email: session.email,
  });

  const facultyId = session.facultyId || ctx?.profile?.faculty_id || "";
  const adminEmail = normalizeEmail(
    ctx?.facultyAdmin?.email || session.adminEmail || (session.role === "admin" ? session.email : "")
  );

  return {
    session,
    facultyId,
    adminEmail,
  };
}

async function verifyDepartmentInFaculty(
  adminClient: any,
  departmentId: string,
  facultyId: string,
  adminEmail: string
) {
  const { data: dept } = await adminClient
    .from("departments")
    .select("*")
    .eq("id", departmentId)
    .maybeSingle();

  if (!dept) {
    return { valid: false, error: "Selected department does not exist." };
  }

  if (facultyId && dept.faculty_id && dept.faculty_id !== facultyId) {
    return {
      valid: false,
      error: "Access denied. Department does not belong to your faculty.",
    };
  }

  if (
    !dept.faculty_id &&
    adminEmail &&
    dept.admin_email &&
    normalizeEmail(dept.admin_email) !== adminEmail
  ) {
    return {
      valid: false,
      error: "Access denied. Department does not belong to your faculty.",
    };
  }

  return { valid: true, dept };
}

export async function GET(req: NextRequest) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: false,
        departments: [],
        courses: [],
        lecturers: [],
        students: [],
      });
    }

    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { success: false, error: "Supabase admin client unavailable." },
        { status: 500 }
      );
    }

    const caller = await resolveCallerSession(req, adminClient);
    if (!caller) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { facultyId, adminEmail } = caller;
    if (!facultyId && !adminEmail) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: true,
        departments: [],
        courses: [],
        lecturers: [],
        students: [],
      });
    }

    const filterByFaculty = (query: any) => {
      if (facultyId && adminEmail) {
        return query.or(`faculty_id.eq.${facultyId},and(faculty_id.is.null,admin_email.eq.${adminEmail})`);
      }
      if (facultyId) return query.eq("faculty_id", facultyId);
      return query.eq("admin_email", adminEmail);
    };

    const [deptRes, crsRes, lecRes, stdRes] = await Promise.all([
      filterByFaculty(adminClient.from("departments").select("*")),
      filterByFaculty(adminClient.from("courses").select("*")),
      filterByFaculty(adminClient.from("lecturers").select("*")),
      filterByFaculty(adminClient.from("students").select("*")),
    ]);

    return NextResponse.json({
      success: true,
      supabaseConfigured: true,
      facultyId,
      adminEmail,
      departments: deptRes.data || [],
      courses: crsRes.data || [],
      lecturers: lecRes.data || [],
      students: stdRes.data || [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load faculty academic data." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { entity, data } = body || {};

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ success: true, supabaseConfigured: false, data });
    }

    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { success: false, error: "Supabase admin client unavailable." },
        { status: 500 }
      );
    }

    const caller = await resolveCallerSession(req, adminClient);
    if (!caller || caller.session.role !== "admin") {
      return NextResponse.json(
        {
          success: false,
          error: "Access denied. Only a Faculty Administrator can create departments, courses, lecturers, and students.",
        },
        { status: 403 }
      );
    }

    const { facultyId, adminEmail } = caller;
    if (!facultyId) {
      return NextResponse.json(
        { success: false, error: "Faculty association not found for administrator." },
        { status: 400 }
      );
    }

    if (entity === "department") {
      const name = (data?.name || "").trim();
      if (!name) {
        return NextResponse.json({ success: false, error: "Department name is required." }, { status: 400 });
      }
      const { data: inserted, error } = await adminClient
        .from("departments")
        .insert({
          id: data.id || `dept-${Date.now()}`,
          name,
          faculty_id: facultyId,
          admin_email: adminEmail,
        })
        .select("*")
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }
      return NextResponse.json({ success: true, supabaseConfigured: true, record: inserted });
    }

    if (entity === "course") {
      if (!data?.departmentId) {
        return NextResponse.json({ success: false, error: "Department is required." }, { status: 400 });
      }
      const deptCheck = await verifyDepartmentInFaculty(
        adminClient,
        data.departmentId,
        facultyId,
        adminEmail
      );
      if (!deptCheck.valid) {
        return NextResponse.json({ success: false, error: deptCheck.error }, { status: 403 });
      }

      const { data: inserted, error } = await adminClient
        .from("courses")
        .insert({
          id: data.id || `crs-${Date.now()}`,
          code: data.code,
          course_code: data.code,
          name: data.name,
          course_name: data.name,
          department_id: data.departmentId,
          faculty_id: facultyId,
          academic_year: Number(data.academicYear || 1),
          semester: Number(data.semester || 1),
          admin_email: adminEmail,
        })
        .select("*")
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }
      return NextResponse.json({ success: true, supabaseConfigured: true, record: inserted });
    }

    if (entity === "lecturer") {
      const email = normalizeEmail(data?.email);
      const name = (data?.name || "").trim();
      const departmentId = data?.departmentId;
      const defaultPassword = data?.defaultPassword || "12345678";

      if (!name || !email) {
        return NextResponse.json({ success: false, error: "Lecturer name and email are required." }, { status: 400 });
      }
      if (!departmentId) {
        return NextResponse.json(
          { success: false, error: "Every lecturer must belong to a department in your faculty." },
          { status: 400 }
        );
      }

      const deptCheck = await verifyDepartmentInFaculty(adminClient, departmentId, facultyId, adminEmail);
      if (!deptCheck.valid) {
        return NextResponse.json({ success: false, error: deptCheck.error }, { status: 403 });
      }

      const emailCheck = await checkGlobalEmailAvailability(adminClient, email);
      if (emailCheck.taken) {
        return NextResponse.json({ success: false, error: emailCheck.message }, { status: 400 });
      }

      let authUserId: string;
      try {
        authUserId = await provisionAuthUserAndProfile(adminClient, {
          email,
          password: defaultPassword,
          role: "lecturer",
          facultyId,
          departmentId,
          fullName: name,
          adminEmail,
        });
      } catch (authErr: any) {
        return NextResponse.json({ success: false, error: authErr?.message }, { status: 400 });
      }

      const { data: inserted, error } = await adminClient
        .from("lecturers")
        .insert({
          id: data.id || `lec-${Date.now()}`,
          auth_user_id: authUserId,
          name,
          email,
          position: data.position || "Senior",
          department_id: departmentId,
          faculty_id: facultyId,
          assigned_courses: Array.isArray(data.assignedCourses) ? data.assignedCourses : [],
          status: data.status || "Pending First Login",
          default_password: defaultPassword,
          has_changed_default_password: false,
          admin_email: adminEmail,
        })
        .select("*")
        .single();

      if (error) {
        await adminClient.auth.admin.deleteUser(authUserId).catch(() => {});
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }
      return NextResponse.json({ success: true, supabaseConfigured: true, record: inserted });
    }

    if (entity === "student") {
      const email = normalizeEmail(data?.email);
      const fullName = (data?.fullName || "").trim();
      const studentId = (data?.studentId || "").trim();
      const departmentId = data?.departmentId;
      const defaultPassword = data?.defaultPassword || "12345678";

      if (!studentId || !fullName || !email) {
        return NextResponse.json(
          { success: false, error: "Student ID, full name, and email are required." },
          { status: 400 }
        );
      }
      if (!departmentId) {
        return NextResponse.json(
          { success: false, error: "Every student must belong to a department in your faculty." },
          { status: 400 }
        );
      }

      const deptCheck = await verifyDepartmentInFaculty(adminClient, departmentId, facultyId, adminEmail);
      if (!deptCheck.valid) {
        return NextResponse.json({ success: false, error: deptCheck.error }, { status: 403 });
      }

      const emailCheck = await checkGlobalEmailAvailability(adminClient, email);
      if (emailCheck.taken) {
        return NextResponse.json({ success: false, error: emailCheck.message }, { status: 400 });
      }

      let authUserId: string;
      try {
        authUserId = await provisionAuthUserAndProfile(adminClient, {
          email,
          password: defaultPassword,
          role: "student",
          facultyId,
          departmentId,
          fullName,
          adminEmail,
        });
      } catch (authErr: any) {
        return NextResponse.json({ success: false, error: authErr?.message }, { status: 400 });
      }

      const { data: inserted, error } = await adminClient
        .from("students")
        .insert({
          id: data.id || `std-${Date.now().toString(36)}`,
          auth_user_id: authUserId,
          student_id: studentId,
          full_name: fullName,
          email,
          department_id: departmentId,
          department: deptCheck.dept?.name || "Department",
          faculty_id: facultyId,
          academic_year: Number(data.academicYear || 1),
          semester: Number(data.semester || 1),
          default_password: defaultPassword,
          account_status: "active",
          must_change_password: true,
          admin_email: adminEmail,
        })
        .select("*")
        .single();

      if (error) {
        await adminClient.auth.admin.deleteUser(authUserId).catch(() => {});
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }
      return NextResponse.json({ success: true, supabaseConfigured: true, record: inserted });
    }

    return NextResponse.json({ success: false, error: `Unsupported entity: ${entity}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Server error." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { entity, id, updates } = body || {};

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ success: true, supabaseConfigured: false });
    }

    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json({ success: false, error: "Admin client unavailable." }, { status: 500 });
    }

    const caller = await resolveCallerSession(req, adminClient);
    if (!caller || caller.session.role !== "admin") {
      return NextResponse.json({ success: false, error: "Access denied." }, { status: 403 });
    }

    const { facultyId, adminEmail } = caller;

    if (entity === "department") {
      const { error } = await adminClient
        .from("departments")
        .update({ name: updates.name })
        .eq("id", id)
        .eq("faculty_id", facultyId);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      return NextResponse.json({ success: true });
    }

    if (entity === "course") {
      if (updates.departmentId) {
        const deptCheck = await verifyDepartmentInFaculty(adminClient, updates.departmentId, facultyId, adminEmail);
        if (!deptCheck.valid) return NextResponse.json({ success: false, error: deptCheck.error }, { status: 403 });
      }
      const payload: any = {};
      if (updates.code !== undefined) {
        payload.code = updates.code;
        payload.course_code = updates.code;
      }
      if (updates.name !== undefined) {
        payload.name = updates.name;
        payload.course_name = updates.name;
      }
      if (updates.departmentId !== undefined) payload.department_id = updates.departmentId;
      if (updates.academicYear !== undefined) payload.academic_year = updates.academicYear;
      if (updates.semester !== undefined) payload.semester = updates.semester;

      const { error } = await adminClient
        .from("courses")
        .update(payload)
        .eq("id", id)
        .eq("faculty_id", facultyId);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      return NextResponse.json({ success: true });
    }

    if (entity === "lecturer") {
      const { data: existing } = await adminClient
        .from("lecturers")
        .select("*")
        .eq("id", id)
        .eq("faculty_id", facultyId)
        .maybeSingle();
      if (!existing) return NextResponse.json({ success: false, error: "Lecturer not found in your faculty." }, { status: 404 });

      if (updates.departmentId) {
        const deptCheck = await verifyDepartmentInFaculty(adminClient, updates.departmentId, facultyId, adminEmail);
        if (!deptCheck.valid) return NextResponse.json({ success: false, error: deptCheck.error }, { status: 403 });
      }

      if (updates.email) {
        const norm = normalizeEmail(updates.email);
        const check = await checkGlobalEmailAvailability(adminClient, norm, {
          table: "lecturers",
          id,
          authUserId: existing.auth_user_id,
        });
        if (check.taken) return NextResponse.json({ success: false, error: check.message }, { status: 400 });
      }

      const payload: any = {};
      if (updates.name !== undefined) payload.name = updates.name;
      if (updates.email !== undefined) payload.email = normalizeEmail(updates.email);
      if (updates.position !== undefined) payload.position = updates.position;
      if (updates.departmentId !== undefined) payload.department_id = updates.departmentId;
      if (updates.assignedCourses !== undefined) payload.assigned_courses = updates.assignedCourses;
      if (updates.status !== undefined) payload.status = updates.status;

      const { error } = await adminClient.from("lecturers").update(payload).eq("id", id).eq("faculty_id", facultyId);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });

      if (existing.auth_user_id) {
        const profUpdates: any = {};
        if (updates.name !== undefined) profUpdates.full_name = updates.name;
        if (updates.departmentId !== undefined) profUpdates.department_id = updates.departmentId;
        if (updates.status !== undefined) profUpdates.is_active = updates.status !== "Deactivated";
        if (updates.email !== undefined) {
          const norm = normalizeEmail(updates.email);
          profUpdates.email = norm;
          profUpdates.normalized_email = norm;
          await adminClient.auth.admin.updateUserById(existing.auth_user_id, { email: norm }).catch(() => {});
        }
        if (Object.keys(profUpdates).length > 0) {
          await adminClient.from("user_profiles").update(profUpdates).eq("id", existing.auth_user_id);
        }
      }

      return NextResponse.json({ success: true });
    }

    if (entity === "student") {
      const { data: existing } = await adminClient
        .from("students")
        .select("*")
        .or(`student_id.eq.${id},id.eq.${id}`)
        .eq("faculty_id", facultyId)
        .maybeSingle();
      if (!existing) return NextResponse.json({ success: false, error: "Student not found in your faculty." }, { status: 404 });

      let deptName: string | undefined;
      if (updates.departmentId) {
        const deptCheck = await verifyDepartmentInFaculty(adminClient, updates.departmentId, facultyId, adminEmail);
        if (!deptCheck.valid) return NextResponse.json({ success: false, error: deptCheck.error }, { status: 403 });
        deptName = deptCheck.dept?.name;
      }

      if (updates.email) {
        const norm = normalizeEmail(updates.email);
        const check = await checkGlobalEmailAvailability(adminClient, norm, {
          table: "students",
          id: existing.id,
          authUserId: existing.auth_user_id,
        });
        if (check.taken) return NextResponse.json({ success: false, error: check.message }, { status: 400 });
      }

      const payload: any = {};
      if (updates.studentId !== undefined) payload.student_id = updates.studentId;
      if (updates.fullName !== undefined) payload.full_name = updates.fullName;
      if (updates.email !== undefined) payload.email = normalizeEmail(updates.email);
      if (updates.departmentId !== undefined) {
        payload.department_id = updates.departmentId;
        if (deptName) payload.department = deptName;
      }
      if (updates.academicYear !== undefined) payload.academic_year = updates.academicYear;
      if (updates.semester !== undefined) payload.semester = updates.semester;
      if (updates.accountStatus !== undefined) payload.account_status = updates.accountStatus;

      const { error } = await adminClient.from("students").update(payload).eq("id", existing.id);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });

      if (existing.auth_user_id) {
        const profUpdates: any = {};
        if (updates.fullName !== undefined) profUpdates.full_name = updates.fullName;
        if (updates.departmentId !== undefined) profUpdates.department_id = updates.departmentId;
        if (updates.accountStatus !== undefined) profUpdates.is_active = updates.accountStatus !== "inactive";
        if (updates.email !== undefined) {
          const norm = normalizeEmail(updates.email);
          profUpdates.email = norm;
          profUpdates.normalized_email = norm;
          await adminClient.auth.admin.updateUserById(existing.auth_user_id, { email: norm }).catch(() => {});
        }
        if (Object.keys(profUpdates).length > 0) {
          await adminClient.from("user_profiles").update(profUpdates).eq("id", existing.auth_user_id);
        }
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: `Unsupported entity: ${entity}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Update failed." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const entity = searchParams.get("entity");
    const id = searchParams.get("id");

    if (!entity || !id) {
      return NextResponse.json({ success: false, error: "entity and id are required." }, { status: 400 });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ success: true, supabaseConfigured: false });
    }

    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json({ success: false, error: "Admin client unavailable." }, { status: 500 });
    }

    const caller = await resolveCallerSession(req, adminClient);
    if (!caller || caller.session.role !== "admin") {
      return NextResponse.json({ success: false, error: "Access denied." }, { status: 403 });
    }

    const { facultyId } = caller;

    if (entity === "department") {
      const { error } = await adminClient.from("departments").delete().eq("id", id).eq("faculty_id", facultyId);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      return NextResponse.json({ success: true });
    }

    if (entity === "course") {
      const { error } = await adminClient.from("courses").delete().eq("id", id).eq("faculty_id", facultyId);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      return NextResponse.json({ success: true });
    }

    if (entity === "lecturer") {
      const { data: existing } = await adminClient
        .from("lecturers")
        .select("id, auth_user_id")
        .eq("id", id)
        .eq("faculty_id", facultyId)
        .maybeSingle();

      const { error } = await adminClient.from("lecturers").delete().eq("id", id).eq("faculty_id", facultyId);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });

      if (existing?.auth_user_id) {
        await adminClient.auth.admin.deleteUser(existing.auth_user_id).catch(() => {});
      }
      return NextResponse.json({ success: true });
    }

    if (entity === "student") {
      const { data: existing } = await adminClient
        .from("students")
        .select("id, auth_user_id")
        .or(`student_id.eq.${id},id.eq.${id}`)
        .eq("faculty_id", facultyId)
        .maybeSingle();

      if (existing) {
        const { error } = await adminClient.from("students").delete().eq("id", existing.id);
        if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
        if (existing.auth_user_id) {
          await adminClient.auth.admin.deleteUser(existing.auth_user_id).catch(() => {});
        }
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: `Unsupported entity: ${entity}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Delete failed." }, { status: 500 });
  }
}
