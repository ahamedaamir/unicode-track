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

export async function GET(req: NextRequest) {
  try {
    const adminClient = isSupabaseConfigured() ? createAdminClient() : null;

    // Real data containers
    const rawAdmins: AdminUserRecord[] = [];
    let lecturers: any[] = [];
    let students: any[] = [];
    let departments: any[] = [];
    let courses: any[] = [];
    let projects: any[] = [];

    // 1. Fetch real records from Supabase
    if (adminClient) {
      try {
        // List real Auth users
        const { data: usersData } = await adminClient.auth.admin.listUsers();
        if (usersData?.users) {
          for (const u of usersData.users) {
            const meta = u.user_metadata || {};
            const email = (u.email || "").toLowerCase();

            // Exclude master platform owner (admin@gmail.com) from university administrators list
            if (email === "admin@gmail.com" || email === "owner@unicodetrack.com") {
              continue;
            }

            // Consider university admins who have role 'admin' or university metadata
            if (meta.role === "admin" || meta.university_name) {
              rawAdmins.push({
                id: u.id,
                email,
                universityName: (meta.university_name || "Unassigned University").trim(),
                faculty: (meta.faculty || "Faculty of Technology").trim(),
                location: (meta.location || "Campus").trim(),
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

        // Fetch real database tables
        const [lecRes, stdRes, deptRes, crsRes, prjRes] = await Promise.allSettled([
          adminClient.from("lecturers").select("*"),
          adminClient.from("students").select("*"),
          adminClient.from("departments").select("*"),
          adminClient.from("courses").select("*"),
          adminClient.from("projects").select("*"),
        ]);

        if (lecRes.status === "fulfilled" && Array.isArray(lecRes.value.data)) lecturers = lecRes.value.data;
        if (stdRes.status === "fulfilled" && Array.isArray(stdRes.value.data)) students = stdRes.value.data;
        if (deptRes.status === "fulfilled" && Array.isArray(deptRes.value.data)) departments = deptRes.value.data;
        if (crsRes.status === "fulfilled" && Array.isArray(crsRes.value.data)) courses = crsRes.value.data;
        if (prjRes.status === "fulfilled" && Array.isArray(prjRes.value.data)) projects = prjRes.value.data;
      } catch (err: any) {
        console.warn("Supabase fetch warning:", err?.message || err);
      }
    }

    // 2. Count real subordinate statistics per admin
    const enrichedAdmins = rawAdmins.map((adm) => {
      const email = adm.email.toLowerCase();
      const admLecs = lecturers.filter((l) => (l.admin_email || "").toLowerCase() === email).length;
      const admStds = students.filter((s) => (s.admin_email || "").toLowerCase() === email).length;
      const admDepts = departments.filter((d) => (d.admin_email || "").toLowerCase() === email).length;

      return {
        ...adm,
        lecturersCount: admLecs,
        studentsCount: admStds,
        departmentsCount: admDepts,
      };
    });

    // 3. Group by University to generate Universities & Faculties Summary
    const uniMap: Record<string, UniversitySummary> = {};

    for (const adm of enrichedAdmins) {
      const uName = adm.universityName || "Independent University";
      if (!uniMap[uName]) {
        uniMap[uName] = {
          id: `uni-${encodeURIComponent(uName)}`,
          name: uName,
          location: adm.location || "Main Campus",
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

      const admCrs = courses.filter((c) => (c.admin_email || "").toLowerCase() === adm.email.toLowerCase()).length;
      uni.coursesCount += admCrs;
    }

    const universitiesList = Object.values(uniMap);

    // 4. Compute 100% Real Global Platform Totals
    const allFacultiesSet = new Set<string>();
    for (const u of universitiesList) {
      for (const f of u.faculties) {
        allFacultiesSet.add(`${u.name}::${f}`);
      }
    }

    return NextResponse.json({
      success: true,
      stats: {
        totalUniversities: universitiesList.length,
        totalFaculties: allFacultiesSet.size,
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
