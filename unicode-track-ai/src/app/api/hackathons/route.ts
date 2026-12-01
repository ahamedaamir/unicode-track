import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { Hackathon } from "@/types/hackathon";
import { saveStudentNotification } from "@/lib/notifications";

const TIMELINE_HACKATHON_PROJECT_ID = "__hackathon__";
const TIMELINE_HACKATHON_ACTIVITY_TYPE = "hackathon_record";

function getSupabaseClient() {
  const admin = createAdminClient();
  if (admin) return admin;
  if (isSupabaseConfigured()) return createClient();
  return null;
}

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const msg = String(error.message || "").toLowerCase();
  const code = String(error.code || "");
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

function mapHackathonRow(row: any): Hackathon {
  return {
    id: row.id,
    title: row.title,
    tagline: row.tagline || row.title,
    description: row.description || "",
    theme: row.theme || "",
    organizer: row.organizer || "",
    organizerEmail: row.organizer_email || "",
    departmentId: row.department_id || undefined,
    targetDepartment: row.target_department || "All Departments",
    targetBatch: row.target_batch || "All Batches",
    adminEmail: row.admin_email || undefined,
    status: row.status || "active",
    startDate: row.start_date || "",
    endDate: row.end_date || "",
    registrationDeadline: row.registration_deadline || "",
    duration: row.duration || "",
    prizePool: row.prize_pool || "",
    minTeamSize: Number(row.min_team_size || 1),
    maxTeamSize: Number(row.max_team_size || 4),
    categories: Array.isArray(row.categories) ? row.categories : [],
    rules: Array.isArray(row.rules) ? row.rules : [],
    bannerGradient: row.banner_gradient || undefined,
    teams: Array.isArray(row.teams) ? row.teams : [],
    createdAt: row.created_at || new Date().toISOString(),
  };
}

async function fetchAllHackathons(supabase: any, adminEmail?: string): Promise<Hackathon[]> {
  const { data, error } = await supabase
    .from("hackathons")
    .select("*")
    .order("created_at", { ascending: false });

  let list: Hackathon[] = [];

  if (!error && Array.isArray(data)) {
    list = data.map(mapHackathonRow);
  } else if (isMissingTableError(error)) {
    const { data: fallbackRows } = await supabase
      .from("project_timeline_activities")
      .select("*")
      .eq("project_id", TIMELINE_HACKATHON_PROJECT_ID)
      .eq("activity_type", TIMELINE_HACKATHON_ACTIVITY_TYPE)
      .order("created_at", { ascending: false });

    for (const row of fallbackRows || []) {
      try {
        const parsed = JSON.parse(row.target_text);
        if (parsed && parsed.id && parsed.title) {
          list.push(parsed as Hackathon);
        }
      } catch {
        // Ignore malformed row
      }
    }
  }

  const normAdmin = adminEmail?.trim().toLowerCase();
  if (!normAdmin) return list;
  return list.filter(
    (h) => !h.adminEmail || h.adminEmail.trim().toLowerCase() === normAdmin
  );
}

async function upsertHackathonRecord(supabase: any, hack: Hackathon) {
  const { error } = await supabase.from("hackathons").upsert(
    {
      id: hack.id,
      title: hack.title,
      tagline: hack.tagline || hack.title,
      description: hack.description || "",
      theme: hack.theme || "",
      organizer: hack.organizer || "",
      organizer_email: hack.organizerEmail || "",
      department_id: hack.departmentId || null,
      target_department: hack.targetDepartment || "All Departments",
      target_batch: hack.targetBatch || "All Batches",
      admin_email: hack.adminEmail ? hack.adminEmail.trim().toLowerCase() : null,
      status: hack.status || "active",
      start_date: hack.startDate || "",
      end_date: hack.endDate || "",
      registration_deadline: hack.registrationDeadline || "",
      duration: hack.duration || "",
      prize_pool: hack.prizePool || "",
      min_team_size: Number(hack.minTeamSize || 1),
      max_team_size: Number(hack.maxTeamSize || 4),
      categories: Array.isArray(hack.categories) ? hack.categories : [],
      rules: Array.isArray(hack.rules) ? hack.rules : [],
      banner_gradient: hack.bannerGradient || null,
      teams: Array.isArray(hack.teams) ? hack.teams : [],
      created_at: hack.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error && isMissingTableError(error)) {
    const fallbackRes = await supabase.from("project_timeline_activities").upsert(
      {
        id: hack.id,
        project_id: TIMELINE_HACKATHON_PROJECT_ID,
        group_id: hack.departmentId || null,
        activity_type: TIMELINE_HACKATHON_ACTIVITY_TYPE,
        user_name: hack.organizer || "Lecturer",
        user_role: hack.status || "active",
        action_text: hack.title,
        target_text: JSON.stringify(hack),
        created_at: hack.createdAt || new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    return fallbackRes.error;
  }

  return error;
}

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: false,
        hackathons: [],
      });
    }

    const { searchParams } = new URL(req.url);
    const adminEmail = searchParams.get("adminEmail") || undefined;
    const hackathons = await fetchAllHackathons(supabase, adminEmail);

    return NextResponse.json({
      success: true,
      supabaseConfigured: true,
      hackathons,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to fetch hackathons." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const hackathon: Hackathon = body?.hackathon;

    if (!hackathon || !hackathon.id || !hackathon.title) {
      return NextResponse.json(
        { success: false, error: "Hackathon id and title are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: false,
        hackathon,
      });
    }

    const err = await upsertHackathonRecord(supabase, hackathon);
    if (err) {
      return NextResponse.json(
        { success: false, error: err.message || "Failed to save hackathon." },
        { status: 500 }
      );
    }

    const batchLabel =
      hackathon.targetBatch && hackathon.targetBatch !== "All Batches"
        ? `Batch ${hackathon.targetBatch}`
        : "All Batches";
    const deptLabel = hackathon.targetDepartment || "All Departments";

    await saveStudentNotification(supabase, {
      category: "hackathon",
      itemId: hackathon.id,
      title: `New Hackathon: ${hackathon.title}`,
      message: `${hackathon.organizer || "Your lecturer"} launched a hackathon (${deptLabel} · ${batchLabel}). Register your team now!`,
      departmentId: hackathon.departmentId,
      departmentName: hackathon.targetDepartment,
      batch: hackathon.targetBatch || "All Batches",
      targetUrl: "/dashboard/hackathons",
      createdBy: hackathon.organizer || "Lecturer",
      adminEmail: hackathon.adminEmail,
    });

    return NextResponse.json({
      success: true,
      supabaseConfigured: true,
      hackathon,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to create hackathon." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const hackathon: Hackathon = body?.hackathon;

    if (!hackathon || !hackathon.id) {
      return NextResponse.json(
        { success: false, error: "Hackathon object with id is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: false,
        hackathon,
      });
    }

    const err = await upsertHackathonRecord(supabase, hackathon);
    if (err) {
      return NextResponse.json(
        { success: false, error: err.message || "Failed to update hackathon." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      supabaseConfigured: true,
      hackathon,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update hackathon." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Hackathon id is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ success: true, supabaseConfigured: false });
    }

    const { error } = await supabase.from("hackathons").delete().eq("id", id);
    if (error && isMissingTableError(error)) {
      await supabase
        .from("project_timeline_activities")
        .delete()
        .eq("id", id)
        .eq("project_id", TIMELINE_HACKATHON_PROJECT_ID);
    }

    return NextResponse.json({ success: true, supabaseConfigured: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to delete hackathon." },
      { status: 500 }
    );
  }
}
