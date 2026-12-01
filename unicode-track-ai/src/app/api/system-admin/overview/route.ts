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
  source: "supabase" | "local";
  lecturersCount: number;
  studentsCount: number;
  departmentsCount: number;
}

export async function GET(_req: NextRequest) {
  try {
    const adminClient = isSupabaseConfigured() ? createAdminClient() : null;

    let universities: any[] = [];
    let faculties: any[] = [];
    let facultyAdmins: any[] = [];
    let lecturers: any[] = [];
    let students: any[] = [];
    let departments: any[] = [];
    let courses: any[] = [];
    let projects: any[] = [];

    if (adminClient) {
      try {
        const [uniRes, facRes, faRes, lecRes, stdRes, deptRes, crsRes, prjRes] =
          await Promise.allSettled([
            adminClient.from("universities").select("*"),
            adminClient.from("faculties").select("*"),
            adminClient.from("faculty_admins").select("*"),
            adminClient.from("lecturers").select("*"),
            adminClient.from("students").select("*"),
            adminClient.from("departments").select("*"),
            adminClient.from("courses").select("*"),
            adminClient.from("projects").select("*"),
          ]);

        if (uniRes.status === "fulfilled" && Array.isArray(uniRes.value.data)) universities = uniRes.value.data;
        if (facRes.status === "fulfilled" && Array.isArray(facRes.value.data)) faculties = facRes.value.data;
        if (faRes.status === "fulfilled" && Array.isArray(faRes.value.data)) facultyAdmins = faRes.value.data;
        if (lecRes.status === "fulfilled" && Array.isArray(lecRes.value.data)) lecturers = lecRes.value.data;
        if (stdRes.status === "fulfilled" && Array.isArray(stdRes.value.data)) students = stdRes.value.data;
        if (deptRes.status === "fulfilled" && Array.isArray(deptRes.value.data)) departments = deptRes.value.data;
        if (crsRes.status === "fulfilled" && Array.isArray(crsRes.value.data)) courses = crsRes.value.data;
        if (prjRes.status === "fulfilled" && Array.isArray(prjRes.value.data)) projects = prjRes.value.data;
      } catch (err: any) {
        console.warn("Supabase fetch warning:", err?.message || err);
      }
    }

    const uniById = new Map(universities.map((u: any) => [u.id, u]));
    const facById = new Map(faculties.map((f: any) => [f.id, f]));

    const enrichedAdmins: AdminUserRecord[] = facultyAdmins.map((fa: any) => {
      const fac = facById.get(fa.faculty_id);
      const uni = uniById.get(fa.university_id);
      const email = (fa.email || "").toLowerCase();
      const facId = fa.faculty_id;

      const admLecs = lecturers.filter(
        (l) => l.faculty_id === facId || (l.admin_email || "").toLowerCase() === email
      ).length;
      const admStds = students.filter(
        (s) => s.faculty_id === facId || (s.admin_email || "").toLowerCase() === email
      ).length;
      const admDepts = departments.filter(
        (d) => d.faculty_id === facId || (d.admin_email || "").toLowerCase() === email
      ).length;

      return {
        id: fa.id,
        email,
        universityName: uni?.name || "University",
        faculty: fac?.name || "Faculty",
        location: fac?.location || uni?.location || "Campus",
        status: (fa.status as any) || "Verified",
        registeredAt: fa.created_at || new Date().toISOString(),
        source: "supabase",
        lecturersCount: admLecs,
        studentsCount: admStds,
        departmentsCount: admDepts,
      };
    });

    const universitiesList: UniversitySummary[] = universities.map((u: any) => {
      const uniFacs = faculties.filter((f: any) => f.university_id === u.id);
      const uniFacIds = new Set(uniFacs.map((f: any) => f.id));
      const uniAdmins = facultyAdmins.filter((fa: any) => fa.university_id === u.id);

      return {
        id: u.id,
        name: u.name,
        location: u.location || "Main Campus",
        faculties: uniFacs.map((f: any) => f.name),
        adminEmails: uniAdmins.map((a: any) => a.email),
        adminsCount: uniAdmins.length,
        lecturersCount: lecturers.filter((l: any) => uniFacIds.has(l.faculty_id)).length,
        studentsCount: students.filter((s: any) => uniFacIds.has(s.faculty_id)).length,
        departmentsCount: departments.filter((d: any) => uniFacIds.has(d.faculty_id)).length,
        coursesCount: courses.filter((c: any) => uniFacIds.has(c.faculty_id)).length,
      };
    });

    return NextResponse.json({
      success: true,
      stats: {
        totalUniversities: universitiesList.length,
        totalFaculties: faculties.length,
        totalAdmins: enrichedAdmins.length,
        totalLecturers: lecturers.length,
        totalStudents: students.length,
        totalDepartments: departments.length,
        totalCourses: courses.length,
        totalProjects: projects.length,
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
      { success: false, error: err?.message || "Failed to retrieve real system statistics" },
      { status: 500 }
    );
  }
}
