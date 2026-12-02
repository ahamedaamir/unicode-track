"use client";

import React, { useState, useEffect } from "react";
import {
  Building2,
  KeyRound,
  AlertCircle,
  Check,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useAdminData } from "@/context/AdminDataContext";

export default function SettingsPage() {
  const {
    activeRole,
    activeAdminEmail,
    activeLecturerEmail,
    activeStudentEmail,
    findLecturerByEmail,
    findStudentByEmail,
    changeLecturerPassword,
    changeStudentPassword,
  } = useAdminData();

  const [sessionUser, setSessionUser] = useState<{
    email?: string;
    role?: string;
    name?: string;
    universityName?: string;
    faculty?: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("unicodetrack_authenticated_user");
      if (stored) {
        setSessionUser(JSON.parse(stored));
      }
    } catch {}

    fetch("/api/auth/session")
      .then((res) => res.json())
      .then((data) => {
        if (data?.authenticated && data?.user) {
          setSessionUser(data.user);
        }
      })
      .catch(() => {});
  }, []);

  const resolvedEmail =
    sessionUser?.email ||
    (activeRole === "lecturer"
      ? activeLecturerEmail
      : activeRole === "student"
      ? activeStudentEmail
      : activeAdminEmail) ||
    "admin@university.edu";

  const universityName = sessionUser?.universityName || "University Workspace";
  const facultyName = sessionUser?.faculty || "Faculty Workspace";
  const roleBadgeLabel =
    activeRole === "lecturer"
      ? "Lecturer"
      : activeRole === "student"
      ? "Student"
      : "Administrator";

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");

    if (!currentPassword) {
      setPasswordError("Current password is required.");
      return;
    }
    if (!newPassword || newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("New password must be different from your current password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: resolvedEmail,
          currentPassword,
          newPassword,
          role: activeRole,
        }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setPasswordError(data?.error || "Failed to update password.");
        setIsUpdatingPassword(false);
        return;
      }

      if (data?.supabaseUpdated === false) {
        if (activeRole === "lecturer") {
          const lec = findLecturerByEmail(resolvedEmail);
          if (currentPassword !== (lec?.defaultPassword || "12345678")) {
            setPasswordError("Current password is incorrect.");
            setIsUpdatingPassword(false);
            return;
          }
        } else if (activeRole === "student") {
          const std = findStudentByEmail(resolvedEmail);
          if (currentPassword !== (std?.defaultPassword || "12345678")) {
            setPasswordError("Current password is incorrect.");
            setIsUpdatingPassword(false);
            return;
          }
        } else if (activeRole === "admin") {
          try {
            const savedAdmins = JSON.parse(localStorage.getItem("unicodetrack_registered_admins") || "[]");
            const idx = savedAdmins.findIndex(
              (a: any) => a.email?.toLowerCase() === resolvedEmail.toLowerCase()
            );
            if (idx !== -1 && savedAdmins[idx].password !== currentPassword) {
              setPasswordError("Current password is incorrect.");
              setIsUpdatingPassword(false);
              return;
            }
          } catch {}
        }
      }

      if (activeRole === "lecturer") {
        changeLecturerPassword(resolvedEmail, newPassword, true);
      } else if (activeRole === "student") {
        changeStudentPassword(resolvedEmail, newPassword, true);
      } else if (activeRole === "admin") {
        try {
          const savedAdmins = JSON.parse(localStorage.getItem("unicodetrack_registered_admins") || "[]");
          const updatedAdmins = savedAdmins.map((a: any) =>
            a.email?.toLowerCase() === resolvedEmail.toLowerCase()
              ? { ...a, password: newPassword }
              : a
          );
          localStorage.setItem("unicodetrack_registered_admins", JSON.stringify(updatedAdmins));
        } catch {}
      }

      setPasswordSuccess("Your password has been updated successfully.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setPasswordError("Failed to update password. Please try again.");
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
            Institution Settings
          </h2>
          <Badge variant="teal" size="sm">
            {roleBadgeLabel}
          </Badge>
        </div>
      </div>

      {/* University Profile Card */}
      <div className="bg-card p-6 rounded-[16px] border border-border shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-teal-600" />
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">
              University Workspace Profile
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
            Provisioned
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="text-muted-foreground font-semibold block text-[11px] mb-1">
              University Name
            </label>
            <input
              type="text"
              readOnly
              value={universityName}
              className="w-full px-3 py-2 rounded-xl bg-muted border border-border text-foreground font-medium"
            />
          </div>

          <div>
            <label className="text-muted-foreground font-semibold block text-[11px] mb-1">
              Designated Faculty
            </label>
            <input
              type="text"
              readOnly
              value={facultyName}
              className="w-full px-3 py-2 rounded-xl bg-muted border border-border text-foreground font-medium"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="text-muted-foreground font-semibold block text-[11px] mb-1">
              Account Email
            </label>
            <input
              type="text"
              readOnly
              value={resolvedEmail}
              className="w-full px-3 py-2 rounded-xl bg-muted border border-border text-foreground font-mono"
            />
          </div>
        </div>
      </div>

      {/* Change Password & Security Card */}
      <div className="bg-card p-6 rounded-[16px] border border-border shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-accent" />
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">
              Change Password & Security
            </h3>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-4 text-xs">
          {passwordError && (
            <div className="p-3.5 rounded-[10px] bg-danger-soft border border-danger/30 text-danger flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          {passwordSuccess && (
            <div className="p-3.5 rounded-[10px] bg-success-soft border border-success/30 text-success flex items-center gap-2.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>{passwordSuccess}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-semibold text-foreground">Current Password</label>
            <input
              type="password"
              placeholder="Enter your current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block font-semibold text-foreground">New Password</label>
              <input
                type="password"
                placeholder="Min. 8 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block font-semibold text-foreground">Confirm New Password</label>
              <input
                type="password"
                placeholder="Repeat new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-colors"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isUpdatingPassword}
              className="px-5 py-2.5 bg-accent text-accent-foreground hover:bg-accent/90 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isUpdatingPassword ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
