"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { 
  Code2, 
  Sparkles, 
  ArrowRight, 
  Lock, 
  Mail, 
  Eye, 
  EyeOff,
  AlertCircle
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ModeToggle } from "@/components/layout/ModeToggle";
import { useAdminData, AdminDataProvider } from "@/context/AdminDataContext";
import { authenticateStudent } from "@/lib/auth/student-auth";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

function LoginContent() {
  const router = useRouter();
  const { students, findStudentByEmail, findLecturerByEmail, setActiveRole, setActiveLecturerEmail, setActiveAdminEmail, setActiveStudentEmail } = useAdminData();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Guarantee clean login state: clear any stale cookies & session storage on mount
  useEffect(() => {
    fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    try {
      sessionStorage.removeItem("unicodetrack_authenticated_user");
      sessionStorage.removeItem("unicodetrack_pending_user_role");
      sessionStorage.removeItem("unicodetrack_active_admin_email");
      sessionStorage.removeItem("unicodetrack_active_lecturer_email");
      sessionStorage.removeItem("unicodetrack_active_student_email");
      sessionStorage.removeItem("unicodetrack_pending_student_email");
      sessionStorage.removeItem("unicodetrack_pending_lecturer_email");
    } catch {}
    setActiveRole("admin");
    setActiveAdminEmail("");
    setActiveLecturerEmail("");
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    const trimmedEmail = email.trim().toLowerCase();

    // 1. Validation
    if (!trimmedEmail) {
      setErrorMessage("University email address is required.");
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      setErrorMessage("Please enter a valid university email address.");
      return;
    }
    if (!password) {
      setErrorMessage("Password is required.");
      return;
    }

    setIsSubmitting(true);

    try {
      // 1. Primary Server Authentication Check (Supabase Auth + role tables)
      try {
        const loginRes = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: trimmedEmail, password }),
        });

        const authResult = await loginRes.json().catch(() => null);

        if (loginRes.status === 403) {
          setErrorMessage(authResult?.error || "This account has been deactivated by your faculty administrator.");
          setIsSubmitting(false);
          return;
        }

        if (loginRes.ok && authResult?.success && authResult.user) {
          const u = authResult.user;
          const userRole = u.role || "admin";
          const mustChange =
            userRole === "student"
              ? Boolean(u.mustChangePassword)
              : userRole === "lecturer"
              ? (u.mustChangePassword !== undefined ? Boolean(u.mustChangePassword) : !Boolean(u.hasChangedDefaultPassword))
              : false;

          sessionStorage.setItem(
            "unicodetrack_authenticated_user",
            JSON.stringify({ ...u, mustChangePassword: mustChange })
          );
          sessionStorage.setItem("unicodetrack_pending_user_role", userRole);
          sessionStorage.removeItem("unicodetrack_pending_student_email");
          sessionStorage.removeItem("unicodetrack_pending_lecturer_email");

          if (userRole === "lecturer") {
            sessionStorage.setItem("unicodetrack_active_lecturer_email", trimmedEmail);
            if (u.adminEmail) {
              sessionStorage.setItem("unicodetrack_active_admin_email", u.adminEmail);
              setActiveAdminEmail(u.adminEmail);
            }
            setActiveRole("lecturer");
            setActiveLecturerEmail(trimmedEmail);
            if (mustChange) {
              sessionStorage.setItem("unicodetrack_pending_lecturer_email", trimmedEmail);
              router.push("/change-password");
            } else {
              router.push("/dashboard");
            }
            return;
          } else if (userRole === "student") {
            sessionStorage.setItem("unicodetrack_active_student_email", trimmedEmail);
            if (u.adminEmail) {
              sessionStorage.setItem("unicodetrack_active_admin_email", u.adminEmail);
              setActiveAdminEmail(u.adminEmail);
            }
            setActiveRole("student");
            setActiveStudentEmail(trimmedEmail);
            if (mustChange) {
              sessionStorage.setItem("unicodetrack_pending_student_email", trimmedEmail);
              router.push("/change-password");
            } else {
              router.push("/dashboard");
            }
            return;
          } else {
            sessionStorage.setItem("unicodetrack_active_admin_email", trimmedEmail);
            setActiveRole("admin");
            setActiveAdminEmail(trimmedEmail);
            router.push("/dashboard");
            return;
          }
        }
      } catch {
        // Fallback to client-side checks if API route is unreachable
      }

      // 2. Fallback Student Authentication (Client-store / local sync)
      const studentRecord = findStudentByEmail(trimmedEmail);

      if (studentRecord) {
        const studentAuth = await authenticateStudent(trimmedEmail, password, [studentRecord]);

        if (!studentAuth.success) {
          setErrorMessage(studentAuth.error || "Authentication failed.");
          setIsSubmitting(false);
          return;
        }

        if (studentAuth.student) {
          const linkedAdmin = (studentAuth.student as any).adminEmail || studentRecord.adminEmail || "admin@university.edu";
          try {
            sessionStorage.setItem(
              "unicodetrack_authenticated_user",
              JSON.stringify({
                role: "student",
                email: studentAuth.student.email,
                fullName: studentAuth.student.fullName,
                departmentId: studentAuth.student.departmentId,
                mustChangePassword: studentAuth.mustChangePassword,
                adminEmail: linkedAdmin,
              })
            );
            sessionStorage.setItem("unicodetrack_pending_user_role", "student");
            sessionStorage.setItem("unicodetrack_active_admin_email", linkedAdmin);
            sessionStorage.setItem("unicodetrack_active_student_email", studentAuth.student.email);
            setActiveRole("student");
            setActiveAdminEmail(linkedAdmin);
            setActiveStudentEmail(studentAuth.student.email);
          } catch {}

          await fetch("/api/auth/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: studentAuth.student.email,
              role: "student",
              id: studentAuth.student.id,
              name: studentAuth.student.fullName,
              adminEmail: linkedAdmin,
              mustChangePassword: studentAuth.mustChangePassword,
            }),
          }).catch(() => {});

          if (studentAuth.mustChangePassword) {
            try {
              sessionStorage.setItem("unicodetrack_pending_student_email", trimmedEmail);
            } catch {}
            router.push("/change-password");
          } else {
            try {
              sessionStorage.removeItem("unicodetrack_pending_student_email");
            } catch {}
            router.push("/dashboard");
          }
          return;
        }
      }

      // 3. Fallback Lecturer Account Authentication
      const lecturer = findLecturerByEmail(trimmedEmail);
      if (lecturer) {
        if (lecturer.status === "Deactivated") {
          setErrorMessage("This lecturer account has been deactivated by the university administrator.");
          setIsSubmitting(false);
          return;
        }

        const validPassword = lecturer.defaultPassword || "12345678";
        const isPwMatch = password === validPassword;

        if (!isPwMatch) {
          setErrorMessage("Invalid university email or password. Please verify your credentials.");
          setIsSubmitting(false);
          return;
        }

        const mustChange = !Boolean(lecturer.hasChangedDefaultPassword);
        const linkedLecturerAdmin = lecturer.adminEmail || "";
        try {
          sessionStorage.setItem(
            "unicodetrack_authenticated_user",
            JSON.stringify({
              role: "lecturer",
              email: lecturer.email,
              name: lecturer.name,
              position: lecturer.position,
              assignedCourses: lecturer.assignedCourses,
              adminEmail: linkedLecturerAdmin,
              mustChangePassword: mustChange,
              hasChangedDefaultPassword: Boolean(lecturer.hasChangedDefaultPassword),
            })
          );
          sessionStorage.setItem("unicodetrack_pending_user_role", "lecturer");
          sessionStorage.setItem("unicodetrack_active_lecturer_email", lecturer.email);
          if (linkedLecturerAdmin) {
            sessionStorage.setItem("unicodetrack_active_admin_email", linkedLecturerAdmin);
          }
          sessionStorage.removeItem("unicodetrack_pending_student_email");
          if (mustChange) {
            sessionStorage.setItem("unicodetrack_pending_lecturer_email", lecturer.email);
          } else {
            sessionStorage.removeItem("unicodetrack_pending_lecturer_email");
          }
          setActiveRole("lecturer");
          setActiveLecturerEmail(lecturer.email);
          if (linkedLecturerAdmin) {
            setActiveAdminEmail(linkedLecturerAdmin);
          }
        } catch {}

        await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: lecturer.email,
            role: "lecturer",
            id: lecturer.id,
            name: lecturer.name,
            adminEmail: linkedLecturerAdmin,
            mustChangePassword: mustChange,
          }),
        }).catch(() => {});

        if (mustChange) {
          router.push("/change-password");
        } else {
          router.push("/dashboard");
        }
        return;
      }

      // 5b. Direct Supabase Auth check for registered administrator
      if (isSupabaseConfigured()) {
        try {
          const supabase = createClient();
          const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
            email: trimmedEmail,
            password,
          });

          if (!authError && authData?.user) {
            const meta = authData.user.user_metadata || {};
            const role = meta.role || "admin";

            if (role === "admin") {
              const adminName = meta.university_name
                ? `${meta.university_name} Administrator`
                : "University Administrator";

              sessionStorage.setItem(
                "unicodetrack_authenticated_user",
                JSON.stringify({
                  role: "admin",
                  email: trimmedEmail,
                  name: adminName,
                  universityName: meta.university_name || "University",
                  faculty: meta.faculty || "Faculty",
                })
              );
              sessionStorage.setItem("unicodetrack_pending_user_role", "admin");
              sessionStorage.setItem("unicodetrack_active_admin_email", trimmedEmail);
              sessionStorage.removeItem("unicodetrack_pending_student_email");
              sessionStorage.removeItem("unicodetrack_pending_lecturer_email");
              setActiveRole("admin");
              setActiveAdminEmail(trimmedEmail);

              // Establish backend server session cookie
              await fetch("/api/auth/session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  email: trimmedEmail,
                  role: "admin",
                  name: adminName,
                  universityName: meta.university_name || "University",
                  faculty: meta.faculty || "Faculty",
                }),
              }).catch(() => {});

              router.push("/dashboard");
              return;
            }
          }
        } catch {}
      }

      // 5c. Check synchronized registered administrator credentials
      try {
        const savedAdmins = JSON.parse(localStorage.getItem("unicodetrack_registered_admins") || "[]");
        const matchingAdmin = savedAdmins.find(
          (a: any) =>
            a.email?.toLowerCase() === trimmedEmail &&
            a.password === password
        );
        if (matchingAdmin) {
          // If Supabase password was previously corrupted by the login overwrite bug,
          // resynchronize using the verified valid password
          fetch("/api/auth/register-admin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: matchingAdmin.email,
              password: matchingAdmin.password,
              universityName: matchingAdmin.universityName,
              faculty: matchingAdmin.faculty,
            }),
          }).catch(() => {});

          sessionStorage.setItem(
            "unicodetrack_authenticated_user",
            JSON.stringify({
              role: "admin",
              email: matchingAdmin.email,
              name: matchingAdmin.universityName
                ? `${matchingAdmin.universityName} Administrator`
                : "University Administrator",
              universityName: matchingAdmin.universityName || "University",
              faculty: matchingAdmin.faculty || "Faculty",
            })
          );
          sessionStorage.setItem("unicodetrack_pending_user_role", "admin");
          sessionStorage.setItem("unicodetrack_active_admin_email", trimmedEmail);
          sessionStorage.removeItem("unicodetrack_pending_student_email");
          sessionStorage.removeItem("unicodetrack_pending_lecturer_email");
          setActiveRole("admin");
          setActiveAdminEmail(trimmedEmail);

          // Establish backend server session cookie
          await fetch("/api/auth/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: matchingAdmin.email,
              role: "admin",
              name: matchingAdmin.universityName
                ? `${matchingAdmin.universityName} Administrator`
                : "University Administrator",
              universityName: matchingAdmin.universityName || "University",
              faculty: matchingAdmin.faculty || "Faculty",
            }),
          }).catch(() => {});

          router.push("/dashboard");
          return;
        }
      } catch {}

      // 6. Generic failure
      setErrorMessage("Invalid university email or password. Please verify your credentials.");
    } catch {
      setErrorMessage("An unexpected error occurred during sign in. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center py-12 sm:px-6 lg:px-8 font-sans text-foreground relative">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ModeToggle compact />
      </div>
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <div className="relative flex items-center justify-center w-10 h-10 rounded-[10px] bg-card border border-border text-foreground shadow-xs">
            <Code2 className="w-5 h-5 text-accent" />
            <div className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-accent flex items-center justify-center ring-2 ring-background">
              <Sparkles className="w-2 h-2 text-background" />
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xl font-bold tracking-tight text-foreground">
              UniCodeTrack
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-accent/10 text-accent border border-accent/20">
              AI
            </span>
          </div>
        </Link>
        <h2 className="mt-4 text-2xl font-extrabold text-foreground tracking-tight">
          Sign In to UniCodeTrack
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
          Enter your email and password to access your workspace
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-card py-8 px-6 border border-border rounded-[16px] sm:px-10 space-y-5 shadow-sm">
          {/* Error Message Alert */}
          {errorMessage && (
            <div className="p-3.5 rounded-[10px] bg-danger/10 border border-danger/20 text-xs text-danger flex items-start gap-2 animate-in fade-in-50">
              <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
              <span className="leading-relaxed font-medium">{errorMessage}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email Field */}
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">
                Email Address <span className="text-danger">*</span>
              </label>
              <div className="relative">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMessage) setErrorMessage("");
                  }}
                  placeholder="Enter your email"
                  className="w-full px-3.5 py-2.5 pl-10 rounded-[10px] border border-border text-sm focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent text-foreground bg-muted placeholder:text-muted-foreground"
                  required
                />
                <Mail className="w-4 h-4 text-muted-foreground absolute left-3.5 top-3.5" />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-muted-foreground">
                  Password <span className="text-danger">*</span>
                </label>
                <Link
                  href="/reset-password"
                  className="text-xs text-accent hover:text-accent-hover hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage("");
                  }}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 pl-10 pr-10 rounded-[10px] border border-border text-sm focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent text-foreground bg-muted placeholder:text-muted-foreground"
                  required
                />
                <Lock className="w-4 h-4 text-muted-foreground absolute left-3.5 top-3.5" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-3.5 text-muted-foreground hover:text-foreground focus:outline-none"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Sign In Submit Button */}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={isSubmitting}
              className="w-full justify-center mt-2"
              iconRight={<ArrowRight className="w-4 h-4" />}
            >
              {isSubmitting ? "Signing In..." : "Sign In"}
            </Button>
          </form>
        </div>

        <div className="mt-6 text-center">
          <Link
            href="/"
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            ← Back to UniCodeTrack Home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <AdminDataProvider>
      <LoginContent />
    </AdminDataProvider>
  );
}
