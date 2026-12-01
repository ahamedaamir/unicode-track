export type NotificationCategory = "quiz" | "project" | "hackathon";

export interface StudentNotificationItem {
  id: string;
  category: NotificationCategory;
  itemId: string;
  title: string;
  message: string;
  courseCode?: string;
  departmentId?: string;
  departmentName?: string;
  batch?: string;
  targetUrl: string;
  createdBy?: string;
  adminEmail?: string;
  createdAt: string;
}
