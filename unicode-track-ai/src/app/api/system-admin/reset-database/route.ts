import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export async function POST(req: NextRequest) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json({
        success: true,
        message: "Database tables cleared locally (Supabase not configured).",
      });
    }

    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { success: false, error: "Supabase service role admin client is not available." },
        { status: 500 }
      );
    }

    // 1. Wipe all data tables in safe foreign-key order
    const tables = [
      "student_notifications",
      "hackathons",
      "quiz_submissions",
      "quiz_questions",
      "quizzes",
      "er_diagram_feedback",
      "er_diagram_analysis",
      "er_diagram_submissions",
      "evaluation_criterion_scores",
      "project_evaluations",
      "rubric_criteria",
      "evaluation_rubrics",
      "project_timeline_activities",
      "repository_commits",
      "proposal_feedback",
      "group_proposals",
      "project_student_assignments",
      "project_workspaces",
      "group_members",
      "project_groups",
      "projects",
      "students",
      "lecturers",
      "courses",
      "departments",
      "faculty_admins",
      "user_profiles",
      "faculties",
      "universities",
    ];
    const results: Record<string, string> = {};

    for (const table of tables) {
      try {
        const { error } = await adminClient
          .from(table)
          .delete()
          .neq("id", "00000000-0000-0000-0000-000000000000");

        results[table] = error ? `Error: ${error.message}` : "WIPED";
      } catch (err: any) {
        results[table] = `Skipped / Not present: ${err.message}`;
      }
    }

    // 2. Wipe all University Admin Auth accounts from Supabase Auth
    let deletedAuthCount = 0;
    try {
      const { data: usersData } = await adminClient.auth.admin.listUsers();
      if (usersData?.users) {
        for (const u of usersData.users) {
          const { error: delError } = await adminClient.auth.admin.deleteUser(u.id);
          if (!delError) {
            deletedAuthCount++;
          }
        }
      }
    } catch (authErr: any) {
      console.warn("Auth users cleanup warning:", authErr.message);
    }

    return NextResponse.json({
      success: true,
      message: `System reset successful. Wiped all tables and ${deletedAuthCount} old administrator accounts. The system is completely fresh.`,
      results,
      deletedAuthCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to reset database." },
      { status: 500 }
    );
  }
}
