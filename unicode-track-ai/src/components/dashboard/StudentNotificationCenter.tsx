"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Bell,
  FileQuestion,
  FolderGit2,
  Trophy,
  X,
  ArrowRight,
  CheckCheck,
} from "lucide-react";
import { useAdminData } from "@/context/AdminDataContext";
import { useStudentNotifications } from "@/lib/useStudentNotifications";
import { NotificationCategory } from "@/types/notification";

export function formatNotificationTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function getCategoryMeta(category: NotificationCategory) {
  if (category === "quiz") {
    return {
      label: "Quiz",
      actionLabel: "Open Quiz",
      Icon: FileQuestion,
      badgeClass: "bg-amber-500/10 text-amber-400 border-amber-500/30",
    };
  }
  if (category === "hackathon") {
    return {
      label: "Hackathon",
      actionLabel: "Open Hackathon",
      Icon: Trophy,
      badgeClass: "bg-purple-500/10 text-purple-400 border-purple-500/30",
    };
  }
  return {
    label: "Project",
    actionLabel: "Open Project",
    Icon: FolderGit2,
    badgeClass: "bg-accent-soft text-accent border-accent-border",
  };
}

export function StudentNotificationBell() {
  const { activeRole } = useAdminData();
  const { notifications, readIds, unreadCount, markAsRead, markAllRead } =
    useStudentNotifications();
  const [open, setOpen] = useState(false);

  if (activeRole !== "student") return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
        aria-label="Student Notifications"
      >
        <Bell className="w-4 h-4 text-accent" />
        <span className="hidden sm:inline text-xs font-semibold text-foreground">
          Alerts
        </span>
        {unreadCount > 0 && (
          <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-background font-mono text-[10px] font-bold">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-card rounded-[16px] shadow-2xl border border-border p-3.5 z-50 animate-in fade-in-50">
          <div className="flex items-center justify-between pb-2.5 border-b border-border text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-foreground">Live Updates</span>
              {unreadCount > 0 && (
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="text-[11px] text-accent font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCheck className="w-3 h-3" />
                  Mark read
                </button>
              )}
              <Link
                href="/dashboard/notifications"
                onClick={() => setOpen(false)}
                className="text-[11px] text-muted-foreground hover:text-foreground font-medium"
              >
                View all
              </Link>
            </div>
          </div>

          <div className="divide-y divide-border mt-1 max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No new quizzes, projects, or hackathons yet.
              </div>
            ) : (
              notifications.slice(0, 8).map((n) => {
                const isUnread = !readIds.has(n.id);
                const { label, Icon, badgeClass } = getCategoryMeta(n.category);
                return (
                  <Link
                    key={n.id}
                    href={n.targetUrl}
                    onClick={() => {
                      markAsRead(n.id);
                      setOpen(false);
                    }}
                    className={`block py-2.5 px-2 rounded-lg transition-colors hover:bg-muted/70 ${
                      isUnread ? "bg-accent/5" : ""
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0 mt-0.5 text-accent">
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${badgeClass}`}
                          >
                            {label}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {formatNotificationTime(n.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-foreground truncate">
                          {n.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground line-clamp-2">
                          {n.message}
                        </p>
                      </div>
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-accent shrink-0 mt-2" />
                      )}
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function StudentLiveNotificationToast() {
  const { activeRole } = useAdminData();
  const { latestPopup, markAsRead, dismissPopup } = useStudentNotifications();

  if (activeRole !== "student" || !latestPopup) return null;

  const { label, actionLabel, Icon, badgeClass } = getCategoryMeta(
    latestPopup.category
  );

  return (
    <div className="fixed top-4 right-4 z-[60] max-w-sm w-[calc(100%-2rem)] bg-card border-2 border-accent/60 rounded-[16px] p-4 shadow-2xl animate-in slide-in-from-top-3">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-accent-soft border border-accent-border text-accent flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${badgeClass}`}
            >
              New {label} Published
            </span>
            <button
              type="button"
              onClick={dismissPopup}
              className="text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs font-bold text-foreground truncate">
            {latestPopup.title}
          </p>
          <p className="text-[11px] text-muted-foreground leading-snug">
            {latestPopup.message}
          </p>
          <div className="pt-1.5 flex items-center gap-2">
            <Link
              href={latestPopup.targetUrl}
              onClick={() => markAsRead(latestPopup.id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] bg-accent text-background text-[11px] font-bold hover:opacity-90 transition-opacity"
            >
              <span>{actionLabel}</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
            <button
              type="button"
              onClick={() => markAsRead(latestPopup.id)}
              className="text-[11px] text-muted-foreground hover:text-foreground px-2 py-1 cursor-pointer"
            >
              Mark read
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
