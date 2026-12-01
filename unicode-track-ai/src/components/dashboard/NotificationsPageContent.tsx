"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, ArrowRight, RefreshCw } from "lucide-react";
import { useStudentNotifications } from "@/lib/useStudentNotifications";
import {
  formatNotificationTime,
  getCategoryMeta,
} from "@/components/dashboard/StudentNotificationCenter";
import { NotificationCategory } from "@/types/notification";

export function NotificationsPageContent() {
  const {
    notifications,
    readIds,
    unreadCount,
    isLoading,
    markAsRead,
    markAllRead,
    refresh,
  } = useStudentNotifications();

  const [filter, setFilter] = useState<"all" | NotificationCategory>("all");

  const filtered =
    filter === "all"
      ? notifications
      : notifications.filter((n) => n.category === filter);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            Notifications
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            Live alerts for newly created quizzes, projects, and hackathons in your department and batch.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => refresh()}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Sync</span>
          </button>
          <button
            type="button"
            onClick={markAllRead}
            disabled={unreadCount === 0}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5 text-accent" />
            <span>Mark all read ({unreadCount})</span>
          </button>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex items-center gap-2 flex-wrap text-xs">
        {(
          [
            { key: "all", label: "All Updates" },
            { key: "quiz", label: "Quizzes" },
            { key: "project", label: "Projects" },
            { key: "hackathon", label: "Hackathons" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`px-3 py-1.5 rounded-full border font-semibold transition-all cursor-pointer ${
              filter === tab.key
                ? "bg-accent text-background border-accent"
                : "bg-muted text-muted-foreground border-border hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-border bg-card p-12 text-center space-y-2">
          <Bell className="w-9 h-9 text-muted-foreground/50 mx-auto" />
          <h3 className="text-sm font-bold text-foreground">All caught up</h3>
          <p className="text-xs text-muted-foreground">
            No notifications match your department and batch yet. New quizzes, projects, and hackathons will appear here live.
          </p>
        </div>
      ) : (
        <div className="rounded-[16px] border border-border bg-card divide-y divide-border overflow-hidden">
          {filtered.map((n) => {
            const isUnread = !readIds.has(n.id);
            const { label, actionLabel, Icon, badgeClass } = getCategoryMeta(
              n.category
            );

            return (
              <div
                key={n.id}
                className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                  isUnread ? "bg-accent/5" : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-muted border border-border flex items-center justify-center text-accent shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-foreground">{n.title}</p>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}
                      >
                        {label}
                      </span>
                      {n.batch && (
                        <span className="rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-mono text-muted-foreground">
                          Batch {n.batch}
                        </span>
                      )}
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-accent" />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{n.message}</p>
                    <p className="text-[11px] font-mono text-muted-foreground">
                      {formatNotificationTime(n.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <Link
                    href={n.targetUrl}
                    onClick={() => markAsRead(n.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-accent text-background text-xs font-bold hover:opacity-90 transition-opacity"
                  >
                    <span>{actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
