import { StudentNotificationItem, NotificationCategory } from "@/types/notification";

const TIMELINE_NOTIFICATION_PROJECT_ID = "__notification__";
const TIMELINE_NOTIFICATION_ACTIVITY_TYPE = "student_notification";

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

/**
 * Inserts or updates a student notification in Supabase (`student_notifications` table,
 * with automatic fallback to `project_timeline_activities` if migration hasn't run).
 */
export async function saveStudentNotification(
  supabase: any,
  input: Omit<StudentNotificationItem, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  }
): Promise<StudentNotificationItem | null> {
  if (!supabase) return null;

  const itemIdSafe = String(input.itemId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "_");
  const id = input.id || `notif-${input.category}-${itemIdSafe}`;
  const createdAt = input.createdAt || new Date().toISOString();

  const notification: StudentNotificationItem = {
    id,
    category: input.category,
    itemId: input.itemId,
    title: input.title,
    message: input.message,
    courseCode: input.courseCode || undefined,
    departmentId: input.departmentId || undefined,
    departmentName: input.departmentName || undefined,
    batch: input.batch || undefined,
    targetUrl: input.targetUrl,
    createdBy: input.createdBy || undefined,
    adminEmail: input.adminEmail ? input.adminEmail.trim().toLowerCase() : undefined,
    createdAt,
  };

  const { error } = await supabase.from("student_notifications").upsert(
    {
      id: notification.id,
      category: notification.category,
      item_id: notification.itemId,
      title: notification.title,
      message: notification.message,
      course_code: notification.courseCode || null,
      department_id: notification.departmentId || null,
      department_name: notification.departmentName || null,
      batch: notification.batch || null,
      target_url: notification.targetUrl,
      created_by: notification.createdBy || null,
      admin_email: notification.adminEmail || null,
      created_at: notification.createdAt,
    },
    { onConflict: "category,item_id" }
  );

  if (error && isMissingTableError(error)) {
    await supabase.from("project_timeline_activities").upsert(
      {
        id: notification.id,
        project_id: TIMELINE_NOTIFICATION_PROJECT_ID,
        group_id: notification.departmentId || null,
        activity_type: TIMELINE_NOTIFICATION_ACTIVITY_TYPE,
        user_name: notification.createdBy || "Lecturer",
        user_role: notification.category,
        action_text: notification.title,
        target_text: JSON.stringify(notification),
        created_at: notification.createdAt,
      },
      { onConflict: "id" }
    );
  }

  return notification;
}

/**
 * Fetches all student notifications from Supabase (`student_notifications` or
 * `project_timeline_activities` fallback), sorted newest-first.
 */
export async function fetchStudentNotifications(
  supabase: any,
  adminEmail?: string
): Promise<StudentNotificationItem[]> {
  if (!supabase) return [];

  const normAdmin = adminEmail?.trim().toLowerCase();

  const { data, error } = await supabase
    .from("student_notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  let items: StudentNotificationItem[] = [];

  if (!error && Array.isArray(data)) {
    items = data.map((row: any) => ({
      id: row.id,
      category: row.category as NotificationCategory,
      itemId: row.item_id,
      title: row.title,
      message: row.message,
      courseCode: row.course_code || undefined,
      departmentId: row.department_id || undefined,
      departmentName: row.department_name || undefined,
      batch: row.batch || undefined,
      targetUrl: row.target_url,
      createdBy: row.created_by || undefined,
      adminEmail: row.admin_email || undefined,
      createdAt: row.created_at,
    }));
  } else if (isMissingTableError(error)) {
    const { data: fallbackRows } = await supabase
      .from("project_timeline_activities")
      .select("*")
      .eq("project_id", TIMELINE_NOTIFICATION_PROJECT_ID)
      .eq("activity_type", TIMELINE_NOTIFICATION_ACTIVITY_TYPE)
      .order("created_at", { ascending: false })
      .limit(100);

    for (const row of fallbackRows || []) {
      try {
        const parsed = JSON.parse(row.target_text);
        if (parsed && parsed.id && parsed.category) {
          items.push(parsed as StudentNotificationItem);
        }
      } catch {
        // Ignore malformed record
      }
    }
  }

  if (!normAdmin) return items;
  return items.filter(
    (n) => !n.adminEmail || n.adminEmail.trim().toLowerCase() === normAdmin
  );
}
