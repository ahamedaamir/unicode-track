"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useAdminData } from "@/context/AdminDataContext";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { matchesStudentTarget } from "@/lib/departmentUtils";
import { StudentNotificationItem } from "@/types/notification";

const READ_STORAGE_PREFIX = "unicodetrack_read_notifications_v1_";
const DISMISSED_POPUP_KEY = "unicodetrack_dismissed_notif_popups_v1";

function loadIdSet(storage: Storage | undefined, key: string): Set<string> {
  if (!storage) return new Set();
  try {
    const raw = storage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch {}
  return new Set();
}

function saveIdSet(storage: Storage | undefined, key: string, set: Set<string>) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(Array.from(set)));
  } catch {}
}

export function useStudentNotifications() {
  const {
    activeRole,
    activeStudentEmail,
    activeStudentId,
    effectiveAdminEmail,
    students,
    departments,
  } = useAdminData();

  const isStudent = activeRole === "student";
  const [rawNotifications, setRawNotifications] = useState<StudentNotificationItem[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [latestPopup, setLatestPopup] = useState<StudentNotificationItem | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef<boolean>(false);

  const currentStudent = useMemo(() => {
    const emailLower = activeStudentEmail?.trim().toLowerCase();
    return (
      students.find(
        (s) =>
          (emailLower && s.email?.toLowerCase() === emailLower) ||
          (activeStudentId && (s.studentId === activeStudentId || s.id === activeStudentId))
      ) || null
    );
  }, [students, activeStudentEmail, activeStudentId]);

  const studentBatch = useMemo(() => {
    if (!currentStudent) return "";
    return `${Number(currentStudent.academicYear || 1)}.${Number(currentStudent.semester || 1)}`;
  }, [currentStudent]);

  const studentDeptId = useMemo(() => {
    if (!currentStudent) return "";
    return currentStudent.departmentId || (currentStudent as any).department || "";
  }, [currentStudent]);

  const readStorageKey = useMemo(() => {
    const id = (activeStudentEmail || activeStudentId || "student").trim().toLowerCase();
    return `${READ_STORAGE_PREFIX}${id}`;
  }, [activeStudentEmail, activeStudentId]);

  // Load read state
  useEffect(() => {
    if (typeof window === "undefined") return;
    setReadIds(loadIdSet(localStorage, readStorageKey));

    const handleReadSync = () => {
      setReadIds(loadIdSet(localStorage, readStorageKey));
    };
    window.addEventListener("unicodetrack_notifications_read_changed", handleReadSync);
    window.addEventListener("storage", handleReadSync);
    return () => {
      window.removeEventListener("unicodetrack_notifications_read_changed", handleReadSync);
      window.removeEventListener("storage", handleReadSync);
    };
  }, [readStorageKey]);

  const fetchNotifications = useCallback(async () => {
    if (!isStudent) return;
    try {
      const qs = effectiveAdminEmail
        ? `?adminEmail=${encodeURIComponent(effectiveAdminEmail)}`
        : "";
      const res = await fetch(`/api/notifications${qs}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.notifications)) {
        setRawNotifications(data.notifications);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [isStudent, effectiveAdminEmail]);

  // Live polling + Supabase Realtime + BroadcastChannel
  useEffect(() => {
    if (!isStudent || typeof window === "undefined") return;

    setIsLoading(true);
    fetchNotifications().finally(() => setIsLoading(false));

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("unicodetrack_notifications_channel");
        bc.onmessage = (event) => {
          if (event.data?.type === "notifications_updated") {
            fetchNotifications();
          }
        };
      } catch {}
    }

    let realtimeChannel: any = null;
    let supabaseClient: any = null;
    if (isSupabaseConfigured()) {
      try {
        supabaseClient = createClient();
        realtimeChannel = supabaseClient
          .channel("unicodetrack_student_notifications_live")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "student_notifications" },
            () => fetchNotifications()
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "project_timeline_activities" },
            () => fetchNotifications()
          )
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "quizzes" },
            () => fetchNotifications()
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "projects" },
            () => fetchNotifications()
          )
          .subscribe();
      } catch {}
    }

    const pollInterval = setInterval(fetchNotifications, 2000);

    return () => {
      clearInterval(pollInterval);
      if (bc) bc.close();
      if (supabaseClient && realtimeChannel) {
        try {
          supabaseClient.removeChannel(realtimeChannel);
        } catch {}
      }
    };
  }, [isStudent, fetchNotifications]);

  // Filter strictly for same department + same batch + same institution
  const notifications = useMemo(() => {
    if (!isStudent || !currentStudent) return [];
    return rawNotifications.filter((n) =>
      matchesStudentTarget({
        studentBatch,
        studentDeptId,
        studentAdminEmail: effectiveAdminEmail,
        targetBatch: n.batch,
        targetDeptId: n.departmentId,
        targetDeptName: n.departmentName,
        targetAdminEmail: n.adminEmail,
        departments,
      })
    );
  }, [
    isStudent,
    currentStudent,
    rawNotifications,
    studentBatch,
    studentDeptId,
    effectiveAdminEmail,
    departments,
  ]);

  // Trigger instant live popup when a new notification arrives (or very recent unread on first load)
  useEffect(() => {
    if (!isStudent || notifications.length === 0 || typeof window === "undefined") return;

    const dismissed = loadIdSet(sessionStorage, DISMISSED_POPUP_KEY);

    if (!initializedRef.current) {
      initializedRef.current = true;
      notifications.forEach((n) => knownIdsRef.current.add(n.id));

      const twoMinutesAgo = Date.now() - 2 * 60 * 1000;
      const recentUnread = notifications.find(
        (n) =>
          !readIds.has(n.id) &&
          !dismissed.has(n.id) &&
          new Date(n.createdAt).getTime() >= twoMinutesAgo
      );
      if (recentUnread) {
        setLatestPopup(recentUnread);
      }
      return;
    }

    const newlyArrived = notifications.find(
      (n) => !knownIdsRef.current.has(n.id) && !readIds.has(n.id) && !dismissed.has(n.id)
    );

    notifications.forEach((n) => knownIdsRef.current.add(n.id));

    if (newlyArrived) {
      setLatestPopup(newlyArrived);
    }
  }, [isStudent, notifications, readIds]);

  const markAsRead = useCallback(
    (id: string) => {
      if (typeof window !== "undefined") {
        const next = loadIdSet(localStorage, readStorageKey);
        next.add(id);
        saveIdSet(localStorage, readStorageKey, next);
        setReadIds(next);
        window.dispatchEvent(new Event("unicodetrack_notifications_read_changed"));
      }
      if (latestPopup?.id === id) {
        setLatestPopup(null);
      }
    },
    [readStorageKey, latestPopup]
  );

  const markAllRead = useCallback(() => {
    if (typeof window !== "undefined") {
      const next = loadIdSet(localStorage, readStorageKey);
      notifications.forEach((n) => next.add(n.id));
      saveIdSet(localStorage, readStorageKey, next);
      setReadIds(next);
      window.dispatchEvent(new Event("unicodetrack_notifications_read_changed"));
    }
    setLatestPopup(null);
  }, [notifications, readStorageKey]);

  const dismissPopup = useCallback(() => {
    if (latestPopup && typeof window !== "undefined") {
      const dismissed = loadIdSet(sessionStorage, DISMISSED_POPUP_KEY);
      dismissed.add(latestPopup.id);
      saveIdSet(sessionStorage, DISMISSED_POPUP_KEY, dismissed);
    }
    setLatestPopup(null);
  }, [latestPopup]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.has(n.id)).length,
    [notifications, readIds]
  );

  return {
    notifications,
    readIds,
    unreadCount,
    latestPopup,
    isLoading,
    markAsRead,
    markAllRead,
    dismissPopup,
    refresh: fetchNotifications,
  };
}
