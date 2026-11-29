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

    // Wipe tables in safe foreign-key order
    const tables = ["projects", "students", "lecturers", "courses", "departments"];
    const results: Record<string, string> = {};

    for (const table of tables) {
      try {
        const { error } = await adminClient
          .from(table)
          .delete()
          .neq("id", "00000000-0000-0000-0000-000000000000");

        results[table] = error ? `Error: ${error.message}` : "WIPED";
      } catch (err: any) {
        results[table] = `Failed: ${err.message}`;
      }
    }

    return NextResponse.json({
      success: true,
      message: "All Supabase tables have been cleared. The system is ready for fresh data insertion.",
      results,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to reset database tables." },
      { status: 500 }
    );
  }
}
