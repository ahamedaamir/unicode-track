import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  fetchStudentNotifications,
  saveStudentNotification,
} from "@/lib/notifications";

function getSupabaseClient() {
  const admin = createAdminClient();
  if (admin) return admin;
  if (isSupabaseConfigured()) return createClient();
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: false,
        notifications: [],
      });
    }

    const { searchParams } = new URL(req.url);
    const adminEmail = searchParams.get("adminEmail") || undefined;

    const notifications = await fetchStudentNotifications(supabase, adminEmail);
    return NextResponse.json({
      success: true,
      supabaseConfigured: true,
      notifications,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to fetch notifications." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const notification = body?.notification || body;

    if (
      !notification ||
      !notification.category ||
      !notification.itemId ||
      !notification.title ||
      !notification.message ||
      !notification.targetUrl
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid notification payload." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: false,
        notification,
      });
    }

    const saved = await saveStudentNotification(supabase, notification);
    return NextResponse.json({
      success: true,
      supabaseConfigured: true,
      notification: saved,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to save notification." },
      { status: 500 }
    );
  }
}
