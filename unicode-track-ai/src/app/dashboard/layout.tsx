"use client";

import React, { useState, Suspense, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { AdminDataProvider, useAdminData } from "@/context/AdminDataContext";
import { ModeToggle } from "@/components/layout/ModeToggle";
import {
  StudentNotificationBell,
  StudentLiveNotificationToast,
} from "@/components/dashboard/StudentNotificationCenter";
import { CheckCircle2, AlertCircle, Info, X, Menu, Code2 } from "lucide-react";

// Client-only dynamic imports to eliminate SSR hydration mismatch across differing user roles
const AdminSidebar = dynamic(
  () => import("@/components/dashboard/AdminSidebar").then((mod) => mod.AdminSidebar),
  {
    ssr: false,
    loading: () => <div className="w-20 md:w-[252px] bg-background border-r border-border shrink-0" />,
  }
);

const AdminTopNavbar = dynamic(
  () => import("@/components/dashboard/AdminTopNavbar").then((mod) => mod.AdminTopNavbar),
  {
    ssr: false,
    loading: () => <div className="h-16 bg-background border-b border-border" />,
  }
);

function ToastBanner() {
  const { toast, dismissToast } = useAdminData();
  if (!toast) return null;

  const bgStyles = {
    success: "bg-success-soft text-success border-accent-border",
    error: "bg-danger-soft text-danger border-red-900/60",
    info: "bg-accent-soft text-accent border-accent-border",
  };

  const icons = {
    success: <CheckCircle2 className="w-4 h-4 text-success shrink-0" />,
    error: <AlertCircle className="w-4 h-4 text-danger shrink-0" />,
    info: <Info className="w-4 h-4 text-accent shrink-0" />,
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-md animate-in slide-in-from-bottom-3 duration-200">
      <div className={`p-3.5 rounded-[12px] border shadow-2xl flex items-center justify-between gap-3 text-xs font-medium ${bgStyles[toast.type]}`}>
        <div className="flex items-center gap-2">
          {icons[toast.type]}
          <span>{toast.message}</span>
        </div>
        <button
          onClick={dismissToast}
          className="p-1 hover:opacity-75 focus:outline-none cursor-pointer"
          aria-label="Dismiss message"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    activeRole,
    setActiveRole,
    setActiveAdminEmail,
    setActiveLecturerEmail,
    setActiveStudentEmail,
  } = useAdminData();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isLecturer = activeRole === "lecturer";
  const isWidePage = pathname?.includes("/dashboard/test") || pathname?.includes("/workspace");

  useEffect(() => {
    try {
      const pendingStudent = sessionStorage.getItem("unicodetrack_pending_student_email");
      const pendingLecturer = sessionStorage.getItem("unicodetrack_pending_lecturer_email");
      if (pendingStudent || pendingLecturer) {
        router.replace("/change-password");
        return;
      }

      // Verify active authenticated session with server
      fetch("/api/auth/session")
        .then((res) => res.json())
        .then((data) => {
          if (!data.authenticated || !data.user) {
            try {
              sessionStorage.removeItem("unicodetrack_authenticated_user");
              sessionStorage.removeItem("unicodetrack_pending_user_role");
              sessionStorage.removeItem("unicodetrack_active_admin_email");
              sessionStorage.removeItem("unicodetrack_active_lecturer_email");
              sessionStorage.removeItem("unicodetrack_active_student_email");
            } catch {}
            router.replace("/login");
            return;
          }

          // User is authenticated, keep sessionStorage in sync
          try {
            sessionStorage.setItem("unicodetrack_authenticated_user", JSON.stringify(data.user));
            if (data.user.role) {
              sessionStorage.setItem("unicodetrack_pending_user_role", data.user.role);
              setActiveRole(data.user.role);
            }
            if (data.user.role === "admin") {
              sessionStorage.setItem("unicodetrack_active_admin_email", data.user.email || "");
              setActiveAdminEmail((data.user.email || "").trim().toLowerCase());
            } else if (data.user.role === "lecturer") {
              sessionStorage.setItem("unicodetrack_active_lecturer_email", data.user.email || "");
              setActiveLecturerEmail((data.user.email || "").trim().toLowerCase());
              if (data.user.adminEmail) {
                sessionStorage.setItem("unicodetrack_active_admin_email", data.user.adminEmail);
                setActiveAdminEmail(data.user.adminEmail.trim().toLowerCase());
              }
            } else if (data.user.role === "student") {
              sessionStorage.setItem("unicodetrack_active_student_email", data.user.email || "");
              setActiveStudentEmail((data.user.email || "").trim().toLowerCase());
              if (data.user.adminEmail) {
                sessionStorage.setItem("unicodetrack_active_admin_email", data.user.adminEmail);
                setActiveAdminEmail(data.user.adminEmail.trim().toLowerCase());
              }
            }
          } catch {}

          if (data.user.mustChangePassword) {
            try {
              if (data.user.role === "student" && data.user.email) {
                sessionStorage.setItem("unicodetrack_pending_student_email", data.user.email);
              } else if (data.user.role === "lecturer" && data.user.email) {
                sessionStorage.setItem("unicodetrack_pending_lecturer_email", data.user.email);
              }
            } catch {}
            router.replace("/change-password");
          }
        })
        .catch(() => {
          router.replace("/login");
        });
    } catch {
      router.replace("/login");
    }
  }, [router]);

  return (
    <div className="min-h-screen flex bg-background text-foreground font-sans antialiased">
      {/* Sidebar */}
      <Suspense fallback={<div className="w-20 md:w-[252px] bg-background border-r border-border shrink-0" />}>
        <AdminSidebar
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
        />
      </Suspense>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Header Bar */}
        <header className="md:hidden sticky top-0 z-40 h-14 bg-background/95 backdrop-blur-md border-b border-border px-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="p-2 rounded-[8px] text-muted-foreground hover:text-foreground hover:bg-muted focus:outline-none"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link href="/dashboard" className="flex items-center gap-2">
              <div className="flex items-center justify-center w-7 h-7 rounded-[8px] bg-accent-soft border border-accent-border text-accent">
                <Code2 className="w-4 h-4 text-accent" />
              </div>
              <span className="text-sm font-bold text-foreground tracking-tight">UniCodeTrack</span>
              <span className="text-[9px] font-semibold px-1 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border">
                AI
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            {mounted && activeRole === "student" && <StudentNotificationBell />}
            <ModeToggle compact />
            {mounted && (
              <span
                suppressHydrationWarning
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border"
              >
                {isLecturer ? "Lecturer" : activeRole === "student" ? "Student" : "Admin"}
              </span>
            )}
          </div>
        </header>

        {mounted && activeRole === "student" && (
          <div className="hidden md:flex items-center justify-end gap-3 px-6 pt-3">
            <StudentNotificationBell />
          </div>
        )}

        <Suspense fallback={<div className="h-16 bg-background border-b border-border" />}>
          <AdminTopNavbar onToggleMobileMenu={() => setMobileOpen(!mobileOpen)} />
        </Suspense>
        <main className={`flex-1 p-4 sm:p-6 md:p-8 w-full mx-auto space-y-5 ${isWidePage ? "max-w-none w-full" : "max-w-7xl"}`}>
          {children}
        </main>
      </div>

      {/* Global Notification Toast & Live Student Alerts */}
      <StudentLiveNotificationToast />
      <ToastBanner />
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminDataProvider>
      <Suspense fallback={<div className="min-h-screen bg-background" />}>
        <DashboardShell>{children}</DashboardShell>
      </Suspense>
    </AdminDataProvider>
  );
}
