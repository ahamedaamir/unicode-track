import crypto from "crypto";

export type UserRole = "admin" | "lecturer" | "student";

export function normalizeEmail(email?: string | null): string {
  return (email || "").trim().toLowerCase();
}

export function normalizeOrgName(name?: string | null): string {
  return (name || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function stableSlugId(prefix: string, seed: string): string {
  const hash = crypto.createHash("md5").update(seed).digest("hex").slice(0, 12);
  return `${prefix}-${hash}`;
}

export interface EmailCheckResult {
  taken: boolean;
  role?: UserRole;
  userId?: string;
  message?: string;
}

/**
 * Enforces "One email = One account = One role" across Supabase Auth,
 * user_profiles, faculty_admins, lecturers, and students.
 */
export async function checkGlobalEmailAvailability(
  adminClient: any,
  rawEmail: string,
  exclude?: { table?: "faculty_admins" | "lecturers" | "students"; id?: string; authUserId?: string }
): Promise<EmailCheckResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return { taken: false };

  // 1. Check unified user_profiles
  const { data: profileMatch } = await adminClient
    .from("user_profiles")
    .select("id, role, full_name")
    .eq("normalized_email", email)
    .maybeSingle();

  if (profileMatch && (!exclude?.authUserId || profileMatch.id !== exclude.authUserId)) {
    return {
      taken: true,
      role: profileMatch.role as UserRole,
      userId: profileMatch.id,
      message: `An account with email '${email}' is already registered (${profileMatch.role}). One email = One account = One role.`,
    };
  }

  // 2. Check faculty_admins
  const { data: adminMatch } = await adminClient
    .from("faculty_admins")
    .select("id, full_name")
    .eq("normalized_email", email)
    .maybeSingle();

  if (adminMatch && !(exclude?.table === "faculty_admins" && adminMatch.id === exclude.id)) {
    return {
      taken: true,
      role: "admin",
      userId: adminMatch.id,
      message: `Email '${email}' is already registered as a Faculty Administrator. One email = One account = One role.`,
    };
  }

  // 3. Check lecturers
  const { data: lecMatch } = await adminClient
    .from("lecturers")
    .select("id, name, auth_user_id")
    .ilike("email", email)
    .maybeSingle();

  if (lecMatch && !(exclude?.table === "lecturers" && lecMatch.id === exclude.id)) {
    return {
      taken: true,
      role: "lecturer",
      userId: lecMatch.auth_user_id || lecMatch.id,
      message: `Email '${email}' is already registered as a lecturer (${lecMatch.name || "Academic Lecturer"}). One email = One account = One role.`,
    };
  }

  // 4. Check students
  const { data: stdMatch } = await adminClient
    .from("students")
    .select("id, full_name, auth_user_id")
    .ilike("email", email)
    .maybeSingle();

  if (stdMatch && !(exclude?.table === "students" && stdMatch.id === exclude.id)) {
    return {
      taken: true,
      role: "student",
      userId: stdMatch.auth_user_id || stdMatch.id,
      message: `Email '${email}' is already registered as a student (${stdMatch.full_name || "Enrolled Student"}). One email = One account = One role.`,
    };
  }

  // 5. Fallback check on auth.users
  const { data: authData } = await adminClient.auth.admin.listUsers();
  const authMatch = authData?.users?.find(
    (u: any) => normalizeEmail(u.email) === email
  );
  if (authMatch && (!exclude?.authUserId || authMatch.id !== exclude.authUserId)) {
    const role = (authMatch.user_metadata?.role as UserRole) || "admin";
    return {
      taken: true,
      role,
      userId: authMatch.id,
      message: `An account with email '${email}' already exists in authentication (${role}). One email = One account = One role.`,
    };
  }

  return { taken: false };
}

/**
 * Checks Rule 1 & Rule 3: Same university + same faculty cannot register twice,
 * and one faculty has only one administrator.
 */
export async function checkUniversityFacultyAvailability(
  adminClient: any,
  universityName: string,
  facultyName: string
): Promise<{ available: boolean; universityId?: string; error?: string }> {
  const uniNorm = normalizeOrgName(universityName);
  const facNorm = normalizeOrgName(facultyName);
  if (!uniNorm || !facNorm) {
    return { available: false, error: "University name and faculty name are required." };
  }

  const { data: uni } = await adminClient
    .from("universities")
    .select("id, name")
    .eq("normalized_name", uniNorm)
    .maybeSingle();

  if (!uni) {
    return { available: true };
  }

  const { data: fac } = await adminClient
    .from("faculties")
    .select("id, name")
    .eq("university_id", uni.id)
    .eq("normalized_name", facNorm)
    .maybeSingle();

  if (fac) {
    return {
      available: false,
      universityId: uni.id,
      error: `Faculty "${facultyName.trim()}" under "${uni.name}" is already registered. Each faculty can only have one administrator.`,
    };
  }

  return { available: true, universityId: uni.id };
}

/**
 * Creates/resolves university + faculty + user_profiles + faculty_admins for a new Faculty Admin.
 */
export async function createFacultyAdminHierarchy(
  adminClient: any,
  params: {
    userId: string;
    email: string;
    universityName: string;
    facultyName: string;
    location?: string;
    fullName?: string;
  }
) {
  const email = normalizeEmail(params.email);
  const uniName = params.universityName.trim();
  const uniNorm = normalizeOrgName(uniName);
  const facName = params.facultyName.trim();
  const facNorm = normalizeOrgName(facName);
  const location = (params.location || "").trim() || null;
  const fullName = (params.fullName || `${uniName} Administrator`).trim();

  // 1. Upsert/find university (Rule 2: same university can have multiple faculties)
  let { data: uni } = await adminClient
    .from("universities")
    .select("*")
    .eq("normalized_name", uniNorm)
    .maybeSingle();

  if (!uni) {
    const uniId = stableSlugId("uni", uniNorm);
    const { data: insertedUni, error: uniErr } = await adminClient
      .from("universities")
      .insert({
        id: uniId,
        name: uniName,
        normalized_name: uniNorm,
        location,
      })
      .select("*")
      .single();

    if (uniErr) {
      // Handle concurrent insert on normalized_name
      const { data: retryUni } = await adminClient
        .from("universities")
        .select("*")
        .eq("normalized_name", uniNorm)
        .maybeSingle();
      if (!retryUni) throw new Error(uniErr.message || "Failed to register university.");
      uni = retryUni;
    } else {
      uni = insertedUni;
    }
  }

  // 2. Insert faculty (Rule 1: unique(university_id, normalized_name))
  const facId = stableSlugId("fac", `${uni.id}::${facNorm}`);
  const { data: faculty, error: facErr } = await adminClient
    .from("faculties")
    .insert({
      id: facId,
      university_id: uni.id,
      name: facName,
      normalized_name: facNorm,
      location,
    })
    .select("*")
    .single();

  if (facErr || !faculty) {
    throw new Error(
      `Faculty "${facName}" under "${uni.name}" is already registered.`
    );
  }

  // 3. Insert user_profiles
  const { error: profErr } = await adminClient.from("user_profiles").insert({
    id: params.userId,
    email,
    normalized_email: email,
    role: "admin",
    faculty_id: faculty.id,
    department_id: null,
    full_name: fullName,
    is_active: true,
  });

  if (profErr) {
    await adminClient.from("faculties").delete().eq("id", faculty.id);
    throw new Error(profErr.message || "Failed to create user profile.");
  }

  // 4. Insert faculty_admins (Rule 3: 1-to-1 with faculty)
  const { error: adminErr } = await adminClient.from("faculty_admins").insert({
    id: params.userId,
    faculty_id: faculty.id,
    university_id: uni.id,
    email,
    normalized_email: email,
    full_name: fullName,
    status: "Verified",
  });

  if (adminErr) {
    await adminClient.from("user_profiles").delete().eq("id", params.userId);
    await adminClient.from("faculties").delete().eq("id", faculty.id);
    throw new Error(adminErr.message || "Failed to register faculty administrator.");
  }

  return { university: uni, faculty };
}

/**
 * Provisions a Supabase Auth account + user_profiles row for a lecturer or student.
 */
export async function provisionAuthUserAndProfile(
  adminClient: any,
  params: {
    email: string;
    password: string;
    role: "lecturer" | "student";
    facultyId: string;
    departmentId: string;
    fullName: string;
    adminEmail: string;
  }
): Promise<string> {
  const email = normalizeEmail(params.email);

  const { data: userData, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password: params.password,
    email_confirm: true,
    user_metadata: {
      role: params.role,
      faculty_id: params.facultyId,
      department_id: params.departmentId,
      full_name: params.fullName,
      admin_email: normalizeEmail(params.adminEmail),
    },
  });

  if (createError || !userData?.user) {
    throw new Error(createError?.message || `Failed to create ${params.role} auth account.`);
  }

  const userId = userData.user.id;
  const { error: profileErr } = await adminClient.from("user_profiles").insert({
    id: userId,
    email,
    normalized_email: email,
    role: params.role,
    faculty_id: params.facultyId,
    department_id: params.departmentId,
    full_name: params.fullName,
    is_active: true,
  });

  if (profileErr) {
    await adminClient.auth.admin.deleteUser(userId).catch(() => {});
    throw new Error(profileErr.message || `Failed to create ${params.role} profile.`);
  }

  return userId;
}

/**
 * Resolves full faculty/university/role context for any authenticated user or session.
 */
export async function resolveUserContext(adminClient: any, params: { userId?: string; email?: string }) {
  const email = normalizeEmail(params.email);
  let profile: any = null;

  if (params.userId) {
    const { data } = await adminClient
      .from("user_profiles")
      .select("*")
      .eq("id", params.userId)
      .maybeSingle();
    profile = data;
  }

  if (!profile && email) {
    const { data } = await adminClient
      .from("user_profiles")
      .select("*")
      .eq("normalized_email", email)
      .maybeSingle();
    profile = data;
  }

  if (!profile) return null;

  const [{ data: faculty }, { data: facultyAdmin }] = await Promise.all([
    adminClient.from("faculties").select("*").eq("id", profile.faculty_id).maybeSingle(),
    adminClient.from("faculty_admins").select("*").eq("faculty_id", profile.faculty_id).maybeSingle(),
  ]);

  const university = faculty
    ? (await adminClient.from("universities").select("*").eq("id", faculty.university_id).maybeSingle()).data
    : null;

  return {
    profile,
    faculty,
    university,
    facultyAdmin,
  };
}
