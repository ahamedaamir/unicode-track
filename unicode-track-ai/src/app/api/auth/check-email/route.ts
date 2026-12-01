import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  checkGlobalEmailAvailability,
  checkUniversityFacultyAvailability,
} from "@/lib/supabase/identity";

async function checkAvailability(params: {
  email?: string | null;
  universityName?: string | null;
  faculty?: string | null;
}) {
  if (!isSupabaseConfigured()) {
    return { exists: false, facultyTaken: false };
  }

  const adminClient = createAdminClient();
  if (!adminClient) {
    return { exists: false, facultyTaken: false };
  }

  if (params.email) {
    const emailRes = await checkGlobalEmailAvailability(adminClient, params.email);
    if (emailRes.taken) {
      return {
        exists: true,
        role: emailRes.role,
        message: emailRes.message,
      };
    }
  }

  if (params.universityName && params.faculty) {
    const facRes = await checkUniversityFacultyAvailability(
      adminClient,
      params.universityName,
      params.faculty
    );
    if (!facRes.available) {
      return {
        exists: false,
        facultyTaken: true,
        message: facRes.error,
      };
    }
  }

  return { exists: false, facultyTaken: false };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const result = await checkAvailability({
      email: searchParams.get("email"),
      universityName: searchParams.get("universityName"),
      faculty: searchParams.get("faculty"),
    });
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ exists: false, error: err?.message });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = await checkAvailability({
      email: body?.email,
      universityName: body?.universityName,
      faculty: body?.faculty,
    });
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ exists: false, error: err?.message });
  }
}
