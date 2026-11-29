import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export interface UniversitySummary {
  id: string;
  name: string;
  location: string;
  faculties: string[];
  adminEmails: string[];
  adminsCount: number;
  lecturersCount: number;
  studentsCount: number;
  departmentsCount: number;
  coursesCount: number;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  universityName: string;
  faculty: string;
  location: string;
  status: "Active" | "Pending" | "Verified";
  registeredAt: string;
  source: "supabase" | "local" | "demo";
  lecturersCount: number;
  studentsCount: number;
  departmentsCount: number;
}

export async function GET(req: NextRequest) {
  try {
    const adminClient = isSupabaseConfigured() ? createAdminClient() : null;

    // In-memory aggregators
    const rawAdmins: AdminUserRecord[] = [];
    let lecturers: any[] = [];
    let students: any[] = [];
    let departments: any[] = [];
    let courses: any[] = [];
    let projects: any[] = [];

    // 1. Fetch from Supabase if configured
    if (adminClient) {
      try {
        // List Auth users
        const { data: usersData } = await adminClient.auth.admin.listUsers();
        if (usersData?.users) {
          for (const u of usersData.users) {
            const meta = u.user_metadata || {};
            if (meta.role === "admin" || meta.university_name) {
              rawAdmins.push({
                id: u.id,
                email: (u.email || "").toLowerCase(),
                universityName: meta.university_name || "University",
                faculty: meta.faculty || "Faculty of Computing",
                location: meta.location || "Main Campus",
                status: u.email_confirmed_at ? "Verified" : "Active",
                registeredAt: u.created_at || new Date().toISOString(),
                source: "supabase",
                lecturersCount: 0,
                studentsCount: 0,
                departmentsCount: 0,
              });
            }
          }
        }

        // Fetch DB tables
        const [lecRes, stdRes, deptRes, crsRes, prjRes] = await Promise.allSettled([
          adminClient.from("lecturers").select("*"),
          adminClient.from("students").select("*"),
          adminClient.from("departments").select("*"),
          adminClient.from("courses").select("*"),
          adminClient.from("projects").select("*"),
        ]);

        if (lecRes.status === "fulfilled" && lecRes.value.data) lecturers = lecRes.value.data;
        if (stdRes.status === "fulfilled" && stdRes.value.data) students = stdRes.value.data;
        if (deptRes.status === "fulfilled" && deptRes.value.data) departments = deptRes.value.data;
        if (crsRes.status === "fulfilled" && crsRes.value.data) courses = crsRes.value.data;
        if (prjRes.status === "fulfilled" && prjRes.value.data) projects = prjRes.value.data;
      } catch (err: any) {
        console.warn("Supabase fetch in system-admin overview error:", err?.message || err);
      }
    }

    // 2. Ensure base default admin exists if not in Supabase
    const defaultEmail = "admin@university.edu";
    if (!rawAdmins.some((a) => a.email === defaultEmail)) {
      rawAdmins.push({
        id: "admin-default-system",
        email: defaultEmail,
        universityName: "Apex Technological University",
        faculty: "Faculty of Computing & Information Systems",
        location: "Colombo, Sri Lanka",
        status: "Verified",
        registeredAt: "2026-11-20T08:00:00Z",
        source: "demo",
        lecturersCount: 4,
        studentsCount: 8,
        departmentsCount: 3,
      });
    }

    // 3. Count subordinate statistics per admin
    const enrichedAdmins = rawAdmins.map((adm) => {
      const email = adm.email.toLowerCase();
      const admLecs = lecturers.filter((l) => (l.admin_email || "").toLowerCase() === email).length;
      const admStds = students.filter((s) => (s.admin_email || "").toLowerCase() === email).length;
      const admDepts = departments.filter((d) => (d.admin_email || "").toLowerCase() === email).length;

      return {
        ...adm,
        lecturersCount: admLecs > 0 ? admLecs : adm.lecturersCount || 0,
        studentsCount: admStds > 0 ? admStds : adm.studentsCount || 0,
        departmentsCount: admDepts > 0 ? admDepts : adm.departmentsCount || 0,
      };
    });

    // 4. Group by University to generate Universities & Faculties Summary
    const uniMap: Record<string, UniversitySummary> = {};

    for (const adm of enrichedAdmins) {
      const uName = adm.universityName || "Independent University";
      if (!uniMap[uName]) {
        uniMap[uName] = {
          id: `uni-${encodeURIComponent(uName)}`,
          name: uName,
          location: adm.location || "Campus",
          faculties: [],
          adminEmails: [],
          adminsCount: 0,
          lecturersCount: 0,
          studentsCount: 0,
          departmentsCount: 0,
          coursesCount: 0,
        };
      }

      const uni = uniMap[uName];
      if (adm.faculty && !uni.faculties.includes(adm.faculty)) {
        uni.faculties.push(adm.faculty);
      }
      if (!uni.adminEmails.includes(adm.email)) {
        uni.adminEmails.push(adm.email);
        uni.adminsCount++;
      }
      uni.lecturersCount += adm.lecturersCount;
      uni.studentsCount += adm.studentsCount;
      uni.departmentsCount += adm.departmentsCount;
    }

    const universitiesList = Object.values(uniMap);

    // 5. Aggregate Global Platform Statistics
    const allFacultiesSet = new Set<string>();
    for (const u of universitiesList) {
      for (const f of u.faculties) {
        allFacultiesSet.add(`${u.name}::${f}`);
      }
    }

    const totalLecturers = lecturers.length > 0
      ? lecturers.length
      : enrichedAdmins.reduce((acc, a) => acc + a.lecturersCount, 0);

    const totalStudents = students.length > 0
      ? students.length
      : enrichedAdmins.reduce((acc, a) => acc + a.studentsCount, 0);

    const totalDepartments = departments.length > 0
      ? departments.length
      : enrichedAdmins.reduce((acc, a) => acc + a.departmentsCount, 0);

    const totalCourses = courses.length > 0 ? courses.length : 12;
    const totalProjects = projects.length > 0 ? projects.length : 6;

    return NextResponse.json({
      success: true,
      stats: {
        totalUniversities: universitiesList.length,
        totalFaculties: allFacultiesSet.size,
        totalAdmins: enrichedAdmins.length,
        totalLecturers,
        totalStudents,
        totalDepartments,
        totalCourses,
        totalProjects,
      },
      universities: universitiesList,
      admins: enrichedAdmins,
      database: {
        supabaseConnected: Boolean(adminClient),
        realtimeSync: true,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to retrieve system statistics" },
      { status: 500 }
    );
  }
}
