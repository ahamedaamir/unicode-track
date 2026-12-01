"use client";

import React, { useState, useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Trophy,
  Calendar,
  Users,
  Clock,
  ArrowRight,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Award,
  Sparkles,
  Shield,
  FileCode,
  Tag,
  X,
  Edit3,
  Trash2,
  Layers,
  ChevronRight,
  Send,
  Star,
  Check,
  UserCheck,
  UserPlus
} from "lucide-react";
import { useAdminData } from "@/context/AdminDataContext";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import {
  Hackathon,
  HackathonTeam,
  HackathonSubmission,
  HackathonEvaluation,
  HackathonStatus,
  HackathonTeamMember
} from "@/types/hackathon";
import {
  getHackathons,
  syncHackathonsFromServer,
  createHackathon,
  updateHackathon,
  deleteHackathon,
  registerTeam,
  submitProject,
  evaluateTeam,
  getStudentTeam
} from "@/lib/hackathonStorage";
import { matchesStudentTarget } from "@/lib/departmentUtils";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { Department } from "@/types/admin";

function GithubIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

function HackathonsContent() {
  const {
    activeRole,
    activeStudentEmail,
    activeStudentId,
    activeLecturerEmail,
    effectiveAdminEmail,
    students,
    departments,
    showToast
  } = useAdminData();

  const [mounted, setMounted] = useState(false);
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatusTab, setSelectedStatusTab] = useState<"all" | "active" | "upcoming" | "judging" | "ended" | "my_teams">("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("All Tracks");

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [manageModalHackathon, setManageModalHackathon] = useState<Hackathon | null>(null);
  const [registerModalHackathon, setRegisterModalHackathon] = useState<Hackathon | null>(null);
  const [submitModalHackathon, setSubmitModalHackathon] = useState<Hackathon | null>(null);
  const [viewDetailsHackathon, setViewDetailsHackathon] = useState<Hackathon | null>(null);

  // Active student info
  const realStudent = useMemo(() => {
    const emailLower = activeStudentEmail?.trim().toLowerCase();
    return (
      students.find(
        (s) =>
          (emailLower && s.email?.toLowerCase() === emailLower) ||
          (activeStudentId && (s.studentId === activeStudentId || s.id === activeStudentId))
      ) || null
    );
  }, [students, activeStudentEmail, activeStudentId]);

  const currentStudent = useMemo(() => {
    return (
      realStudent || {
        fullName: "Current Student",
        email: activeStudentEmail || "student@university.edu",
        studentId: "IT2026/001"
      }
    );
  }, [realStudent, activeStudentEmail]);

  const currentStudentBatch = useMemo(() => {
    if (!realStudent) return "";
    return `${Number(realStudent.academicYear || 1)}.${Number(realStudent.semester || 1)}`;
  }, [realStudent]);

  const isLecturer = activeRole === "lecturer" || activeRole === "admin";
  const isStudent = activeRole === "student";

  // Reload hackathons from storage & server
  const reloadData = () => {
    setHackathons(getHackathons());
  };

  useEffect(() => {
    setMounted(true);
    reloadData();

    const syncFromServer = async () => {
      const synced = await syncHackathonsFromServer(effectiveAdminEmail || undefined);
      if (synced) setHackathons(synced);
    };
    syncFromServer();

    const handleUpdate = () => reloadData();
    window.addEventListener("unicodetrack_hackathons_updated", handleUpdate);
    window.addEventListener("storage", handleUpdate);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("unicodetrack_hackathons_channel");
        bc.onmessage = (e) => {
          if (e.data?.type === "hackathons_updated") {
            reloadData();
            syncFromServer();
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
          .channel("unicodetrack_hackathons_live")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "hackathons" },
            () => {
              syncFromServer();
            }
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "project_timeline_activities" },
            () => {
              syncFromServer();
            }
          )
          .subscribe();
      } catch {}
    }

    const pollInterval = setInterval(syncFromServer, 2000);

    return () => {
      window.removeEventListener("unicodetrack_hackathons_updated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
      clearInterval(pollInterval);
      if (bc) bc.close();
      if (supabaseClient && realtimeChannel) {
        try {
          supabaseClient.removeChannel(realtimeChannel);
        } catch {}
      }
    };
  }, [effectiveAdminEmail]);

  // Collect all unique categories
  const allCategories = useMemo(() => {
    const set = new Set<string>();
    hackathons.forEach((h) => {
      h.categories.forEach((c) => set.add(c));
    });
    return ["All Tracks", ...Array.from(set)];
  }, [hackathons]);

  // Filtered hackathons (students strictly scoped to same department & batch)
  const filteredHackathons = useMemo(() => {
    return hackathons.filter((h) => {
      if (isStudent && realStudent) {
        const matchesCohort = matchesStudentTarget({
          studentBatch: currentStudentBatch,
          studentDeptId: realStudent.departmentId || (realStudent as any).department,
          studentAdminEmail: effectiveAdminEmail,
          targetBatch: h.targetBatch,
          targetDeptId: h.departmentId,
          targetDeptName: h.targetDepartment,
          targetAdminEmail: h.adminEmail,
          departments,
        });
        if (!matchesCohort) return false;
      }

      // Search matching
      const matchesSearch =
        h.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        h.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        h.organizer.toLowerCase().includes(searchQuery.toLowerCase()) ||
        h.categories.some((c) =>
          c.toLowerCase().includes(searchQuery.toLowerCase())
        );

      if (!matchesSearch) return false;

      // Category matching
      if (
        selectedCategory !== "All Tracks" &&
        !h.categories.includes(selectedCategory)
      ) {
        return false;
      }

      // Status tab matching
      if (selectedStatusTab === "all") return true;
      if (selectedStatusTab === "my_teams") {
        return isStudent && !!getStudentTeam(h, activeStudentEmail);
      }
      return h.status === selectedStatusTab;
    });
  }, [
    hackathons,
    searchQuery,
    selectedCategory,
    selectedStatusTab,
    isStudent,
    realStudent,
    currentStudentBatch,
    effectiveAdminEmail,
    departments,
    activeStudentEmail,
  ]);

  // Statistics
  const stats = useMemo(() => {
    const active = hackathons.filter((h) => h.status === "active").length;
    const upcoming = hackathons.filter((h) => h.status === "upcoming").length;
    const totalTeams = hackathons.reduce((acc, h) => acc + h.teams.length, 0);
    const myRegistrations = isStudent
      ? hackathons.filter((h) => !!getStudentTeam(h, activeStudentEmail)).length
      : 0;
    return { active, upcoming, totalTeams, myRegistrations };
  }, [hackathons, isStudent, activeStudentEmail]);

  if (!mounted) {
    return (
      <div className="p-8 max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="h-28 bg-card rounded-[16px] border border-border" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-64 bg-card rounded-[16px] border border-border" />
          <div className="h-64 bg-card rounded-[16px] border border-border" />
          <div className="h-64 bg-card rounded-[16px] border border-border" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-8 text-foreground pb-20">
      {/* Top Banner Header */}
      <div className="relative overflow-hidden rounded-[20px] bg-gradient-to-br from-card via-card/90 to-background border border-border p-6 sm:p-8">
        <div className="absolute top-0 right-0 w-96 h-96 bg-accent/5 rounded-full blur-3xl -z-10 pointer-events-none" />

        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-soft text-accent border border-accent-border text-xs font-semibold">
              <Trophy className="w-3.5 h-3.5" />
              {isLecturer ? "Lecturer & Faculty Organizer Hub" : "University Hackathon Arena"}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              {isLecturer
                ? "Academic Hackathons & Innovation Sprints"
                : "Turn Bold Ideas Into Real-World Code"}
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {isLecturer
                ? "Publish university hackathons, define track problem statements, supervise student teams, and grade GitHub repository submissions."
                : "Collaborate in teams, build prototypes for cutting-edge faculty challenges, submit your GitHub repositories, and win academic honors."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {isLecturer && (
              <Button
                variant="primary"
                size="md"
                className="w-full md:w-auto cursor-pointer"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => setCreateModalOpen(true)}
              >
                Create Hackathon
              </Button>
            )}

            {isStudent && (
              <Button
                variant="secondary"
                size="md"
                className="w-full md:w-auto cursor-pointer"
                icon={<Star className="w-4 h-4 text-accent" />}
                onClick={() => setSelectedStatusTab("my_teams")}
              >
                My Registered Teams ({stats.myRegistrations})
              </Button>
            )}
          </div>
        </div>

        {/* Quick Stats Ribbon */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8 pt-6 border-t border-border">
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">Active Sprints</div>
            <div className="text-2xl font-bold text-foreground flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              {stats.active}
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">Upcoming Hackathons</div>
            <div className="text-2xl font-bold text-foreground">{stats.upcoming}</div>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">Registered Student Teams</div>
            <div className="text-2xl font-bold text-foreground">{stats.totalTeams}</div>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-muted-foreground">
              {isStudent ? "My Active Teams" : "Total Competitions"}
            </div>
            <div className="text-2xl font-bold text-accent">
              {isStudent ? stats.myRegistrations : hackathons.length}
            </div>
          </div>
        </div>
      </div>

      {/* Controls: Search, Status Tabs & Category Chips */}
      <div className="space-y-4">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-card border border-border rounded-[14px] overflow-x-auto text-xs font-medium scrollbar-none">
            <button
              onClick={() => setSelectedStatusTab("all")}
              className={`px-3 py-1.5 rounded-[10px] transition-colors whitespace-nowrap cursor-pointer ${
                selectedStatusTab === "all"
                  ? "bg-accent text-accent-foreground font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              All Sprints ({hackathons.length})
            </button>
            <button
              onClick={() => setSelectedStatusTab("active")}
              className={`px-3 py-1.5 rounded-[10px] transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                selectedStatusTab === "active"
                  ? "bg-accent text-accent-foreground font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Live Hacking ({stats.active})
            </button>
            <button
              onClick={() => setSelectedStatusTab("upcoming")}
              className={`px-3 py-1.5 rounded-[10px] transition-colors whitespace-nowrap cursor-pointer ${
                selectedStatusTab === "upcoming"
                  ? "bg-accent text-accent-foreground font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              Upcoming ({stats.upcoming})
            </button>
            <button
              onClick={() => setSelectedStatusTab("judging")}
              className={`px-3 py-1.5 rounded-[10px] transition-colors whitespace-nowrap cursor-pointer ${
                selectedStatusTab === "judging"
                  ? "bg-accent text-accent-foreground font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              Judging Phase ({hackathons.filter((h) => h.status === "judging").length})
            </button>
            <button
              onClick={() => setSelectedStatusTab("ended")}
              className={`px-3 py-1.5 rounded-[10px] transition-colors whitespace-nowrap cursor-pointer ${
                selectedStatusTab === "ended"
                  ? "bg-accent text-accent-foreground font-semibold shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              Hall of Fame ({hackathons.filter((h) => h.status === "ended").length})
            </button>

            {isStudent && (
              <button
                onClick={() => setSelectedStatusTab("my_teams")}
                className={`px-3 py-1.5 rounded-[10px] transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  selectedStatusTab === "my_teams"
                    ? "bg-accent text-accent-foreground font-semibold shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                My Teams ({stats.myRegistrations})
              </button>
            )}
          </div>

          {/* Search bar */}
          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search hackathons, tracks..."
              className="w-full bg-card border border-border rounded-[12px] pl-9 pr-4 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-accent"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Category chips */}
        <div className="flex items-center gap-2 overflow-x-auto py-1 scrollbar-none">
          <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
            <Tag className="w-3 h-3" />
            Tracks:
          </span>
          {allCategories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`text-xs px-2.5 py-1 rounded-full whitespace-nowrap border transition-all cursor-pointer ${
                selectedCategory === cat
                  ? "bg-accent/15 border-accent text-accent font-semibold"
                  : "bg-card border-border text-muted-foreground hover:border-accent/40 hover:text-foreground"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Hackathons Grid */}
      {filteredHackathons.length === 0 ? (
        <div className="bg-card border border-border rounded-[18px] p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-muted/60 border border-border flex items-center justify-center mx-auto text-muted-foreground">
            <Trophy className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-foreground">No Hackathons Found</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {searchQuery
                ? `No hackathons matching "${searchQuery}". Try clearing search or choosing another track.`
                : "No hackathons are available in this tab right now."}
            </p>
          </div>
          {isLecturer && (
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => setCreateModalOpen(true)}
            >
              Create New Hackathon
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredHackathons.map((hackathon) => {
            const studentTeam = isStudent
              ? getStudentTeam(hackathon, activeStudentEmail)
              : undefined;

            const isSubmitted = !!studentTeam?.submission;
            const isEvaluated = !!studentTeam?.evaluation;

            return (
              <div
                key={hackathon.id}
                className={`bg-card border rounded-[18px] p-6 flex flex-col justify-between hover:border-accent/40 transition-all duration-200 group relative overflow-hidden text-foreground ${
                  studentTeam
                    ? "border-accent/50 shadow-[0_0_20px_rgba(20,184,166,0.06)]"
                    : "border-border"
                }`}
              >
                {/* Accent top line on hover */}
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-accent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

                <div>
                  {/* Status & Prize Pool */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    {hackathon.status === "active" && (
                      <Badge variant="teal" dot>
                        Hacking Live
                      </Badge>
                    )}
                    {hackathon.status === "upcoming" && (
                      <Badge variant="warning" dot>
                        Registration Open
                      </Badge>
                    )}
                    {hackathon.status === "judging" && (
                      <Badge variant="navy">Judging Phase</Badge>
                    )}
                    {hackathon.status === "ended" && (
                      <Badge variant="outline">Completed</Badge>
                    )}

                    <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-muted border border-border text-accent text-xs font-semibold">
                      <Trophy className="w-3 h-3 text-accent shrink-0" />
                      <span className="truncate max-w-[140px]">{hackathon.prizePool}</span>
                    </div>
                  </div>

                  {/* Title & Organizer */}
                  <h3 className="text-lg font-bold text-foreground tracking-tight group-hover:text-accent transition-colors line-clamp-1">
                    {hackathon.title}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Organized by <span className="text-foreground font-medium">{hackathon.organizer}</span>
                  </p>

                  {/* Description */}
                  <p className="text-xs text-muted-foreground mt-3 line-clamp-3 leading-relaxed">
                    {hackathon.description}
                  </p>

                  {/* Track Tags */}
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {hackathon.categories.map((cat, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-muted text-muted-foreground border border-border font-medium"
                      >
                        {cat}
                      </span>
                    ))}
                  </div>

                  {/* Registered Team Banner for Student */}
                  {studentTeam && (
                    <div className="mt-4 p-3 rounded-[12px] bg-accent/10 border border-accent/30 flex items-center justify-between text-xs">
                      <div className="space-y-0.5">
                        <div className="font-semibold text-accent flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Team: {studentTeam.teamName}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {isEvaluated ? (
                            <span className="text-emerald-400 font-semibold">
                              Graded: {studentTeam.evaluation?.score}/100 ({studentTeam.evaluation?.rank || "Evaluated"})
                            </span>
                          ) : isSubmitted ? (
                            <span className="text-teal-400">Project Submitted</span>
                          ) : (
                            <span className="text-amber-400">Awaiting Submission</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Info & Actions */}
                <div className="mt-6 pt-5 border-t border-border space-y-4">
                  <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{hackathon.duration}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{hackathon.teams.length} Teams</span>
                    </div>
                    <div className="flex items-center gap-1.5 col-span-2">
                      <Calendar className="w-3.5 h-3.5 text-accent" />
                      <span className="text-muted-foreground truncate">
                        Deadline: <strong className="text-foreground font-semibold">{hackathon.registrationDeadline}</strong>
                      </span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="space-y-2">
                    {/* Role-based actions */}
                    {isLecturer ? (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          className="flex-1 justify-center cursor-pointer"
                          icon={<Edit3 className="w-3.5 h-3.5" />}
                          onClick={() => setManageModalHackathon(hackathon)}
                        >
                          Manage & Grade
                        </Button>
                        <Button
                          href={`/dashboard/hackathons/${hackathon.id}`}
                          variant="secondary"
                          size="sm"
                          className="cursor-pointer"
                          iconRight={<ChevronRight className="w-3.5 h-3.5" />}
                        >
                          View
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {studentTeam ? (
                          <div className="flex items-center gap-2">
                            {isEvaluated || hackathon.status === "ended" ? (
                              <Button
                                variant="secondary"
                                size="sm"
                                className="w-full justify-center text-accent border-accent/40 cursor-pointer"
                                icon={<Award className="w-3.5 h-3.5 text-accent" />}
                                onClick={() => setViewDetailsHackathon(hackathon)}
                              >
                                View Results & Grade
                              </Button>
                            ) : (
                              <Button
                                variant="primary"
                                size="sm"
                                className="w-full justify-center cursor-pointer"
                                icon={<Send className="w-3.5 h-3.5" />}
                                onClick={() => setSubmitModalHackathon(hackathon)}
                              >
                                {isSubmitted ? "Update Submission" : "Submit Project"}
                              </Button>
                            )}
                          </div>
                        ) : (
                          <div>
                            {hackathon.status === "upcoming" || hackathon.status === "active" ? (
                              <Button
                                variant="primary"
                                size="sm"
                                className="w-full justify-center cursor-pointer"
                                icon={<UserPlus className="w-3.5 h-3.5" />}
                                onClick={() => setRegisterModalHackathon(hackathon)}
                              >
                                Register Team
                              </Button>
                            ) : (
                              <Button
                                href={`/dashboard/hackathons/${hackathon.id}`}
                                variant="secondary"
                                size="sm"
                                className="w-full justify-center cursor-pointer"
                                iconRight={<ArrowRight className="w-3.5 h-3.5" />}
                              >
                                View Leaderboard
                              </Button>
                            )}
                          </div>
                        )}

                        <div className="flex justify-end">
                          <Link
                            href={`/dashboard/hackathons/${hackathon.id}`}
                            className="text-[11px] text-muted-foreground hover:text-accent inline-flex items-center gap-1 transition-colors"
                          >
                            Full challenge details & rules <ArrowRight className="w-3 h-3" />
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: LECTURER - CREATE HACKATHON */}
      {/* ========================================================================= */}
      {createModalOpen && (
        <CreateHackathonModal
          organizerName={activeLecturerEmail.split("@")[0] || "Faculty"}
          organizerEmail={activeLecturerEmail || "lecturer@university.edu"}
          departments={departments}
          adminEmail={effectiveAdminEmail}
          onClose={() => setCreateModalOpen(false)}
          onCreated={(newHack) => {
            setCreateModalOpen(false);
            showToast("Hackathon published & students notified!", "success");
            reloadData();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: LECTURER - MANAGE & GRADE HACKATHON */}
      {/* ========================================================================= */}
      {manageModalHackathon && (
        <ManageHackathonModal
          hackathon={manageModalHackathon}
          onClose={() => setManageModalHackathon(null)}
          onUpdated={() => {
            reloadData();
            // Re-fetch active modal hackathon
            const updated = getHackathons().find((h) => h.id === manageModalHackathon.id);
            setManageModalHackathon(updated || null);
          }}
          onDeleted={() => {
            setManageModalHackathon(null);
            showToast("Hackathon removed.", "info");
            reloadData();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: STUDENT - REGISTER TEAM */}
      {/* ========================================================================= */}
      {registerModalHackathon && (
        <RegisterTeamModal
          hackathon={registerModalHackathon}
          currentStudent={currentStudent}
          allStudents={students}
          onClose={() => setRegisterModalHackathon(null)}
          onSuccess={(newTeam) => {
            setRegisterModalHackathon(null);
            showToast(`Team "${newTeam.teamName}" registered successfully!`, "success");
            reloadData();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: STUDENT - SUBMIT PROJECT */}
      {/* ========================================================================= */}
      {submitModalHackathon && (
        <SubmitProjectModal
          hackathon={submitModalHackathon}
          currentStudentEmail={activeStudentEmail}
          onClose={() => setSubmitModalHackathon(null)}
          onSuccess={() => {
            setSubmitModalHackathon(null);
            showToast("Project submission uploaded successfully!", "success");
            reloadData();
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: STUDENT - VIEW EVALUATION & FEEDBACK */}
      {/* ========================================================================= */}
      {viewDetailsHackathon && (
        <ViewResultsModal
          hackathon={viewDetailsHackathon}
          currentStudentEmail={activeStudentEmail}
          onClose={() => setViewDetailsHackathon(null)}
        />
      )}
    </div>
  );
}

// =============================================================================
// SUBCOMPONENT: CREATE HACKATHON MODAL
// =============================================================================
const HACKATHON_BATCHES = ["1.1", "1.2", "2.1", "2.2", "3.1", "3.2", "4.1", "4.2"];

function CreateHackathonModal({
  organizerName,
  organizerEmail,
  departments,
  adminEmail,
  onClose,
  onCreated
}: {
  organizerName: string;
  organizerEmail: string;
  departments: Department[];
  adminEmail?: string;
  onClose: () => void;
  onCreated: (hack: Hackathon) => void;
}) {
  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [theme, setTheme] = useState("");
  const [organizer, setOrganizer] = useState(`Faculty of Computing (${organizerName})`);
  const [departmentId, setDepartmentId] = useState(departments[0]?.id || "all");
  const [targetBatch, setTargetBatch] = useState("1.1");
  const [duration, setDuration] = useState("48-Hour Sprint");
  const [prizePool, setPrizePool] = useState("$5,000 in Prizes & Certificates");
  const [minTeamSize, setMinTeamSize] = useState(1);
  const [maxTeamSize, setMaxTeamSize] = useState(4);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [registrationDeadline, setRegistrationDeadline] = useState(
    new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [categoryInput, setCategoryInput] = useState("");
  const [categories, setCategories] = useState<string[]>([
    "Artificial Intelligence",
    "Web Application",
    "Cloud & DevOps"
  ]);
  const [rulesText, setRulesText] = useState(
    "1. All submissions must be hosted on public GitHub.\n2. Projects must be developed during the hackathon period.\n3. Plagiarism or pre-built complete solutions will be disqualified."
  );
  const [error, setError] = useState("");

  const handleAddCategory = () => {
    if (categoryInput.trim() && !categories.includes(categoryInput.trim())) {
      setCategories([...categories, categoryInput.trim()]);
      setCategoryInput("");
    }
  };

  const handleRemoveCategory = (cat: string) => {
    setCategories(categories.filter((c) => c !== cat));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Please provide a hackathon title.");
      return;
    }
    if (!description.trim()) {
      setError("Please provide a description or problem statement.");
      return;
    }

    const rules = rulesText
      .split("\n")
      .map((r) => r.trim())
      .filter(Boolean);

    const selectedDept = departments.find((d) => d.id === departmentId);
    const resolvedDeptName =
      departmentId === "all" || !selectedDept
        ? "All Departments"
        : selectedDept.name;

    const created = createHackathon({
      title: title.trim(),
      tagline: tagline.trim() || title.trim(),
      description: description.trim(),
      theme: theme.trim() || "University Innovation Challenge",
      organizer: organizer.trim(),
      organizerEmail,
      departmentId: departmentId === "all" ? undefined : departmentId,
      targetDepartment: resolvedDeptName,
      targetBatch,
      adminEmail: adminEmail || selectedDept?.adminEmail || undefined,
      status: "active",
      startDate,
      endDate,
      registrationDeadline,
      duration,
      prizePool,
      minTeamSize: Number(minTeamSize),
      maxTeamSize: Number(maxTeamSize),
      categories: categories.length > 0 ? categories : ["General Tech"],
      rules
    });

    onCreated(created);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-card border border-border rounded-[20px] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 text-foreground shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft border border-accent-border flex items-center justify-center text-accent">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">Create New University Hackathon</h2>
              <p className="text-xs text-muted-foreground">
                Set problem themes, registration window, and team guidelines
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-danger-soft border border-red-900/40 text-danger text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Hackathon Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. UniCode GenAI Global Sprint 2026"
              className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Target Department *
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
                <option value="all">All Departments</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Target Batch *
              </label>
              <select
                value={targetBatch}
                onChange={(e) => setTargetBatch(e.target.value)}
                className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground font-mono focus:outline-none focus:border-accent"
              >
                {HACKATHON_BATCHES.map((b) => (
                  <option key={b} value={b}>
                    Batch {b}
                  </option>
                ))}
                <option value="All Batches">All Batches</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Short Tagline
              </label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g. Build multi-agent systems for sustainability"
                className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Theme / Focus Area
              </label>
              <input
                type="text"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                placeholder="e.g. Intelligent Edge Telemetry"
                className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Problem Statement & Description *
            </label>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detail the technical challenges, expected architecture, deliverables, and judging criteria..."
              className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
            />
          </div>

          {/* Tracks / Categories */}
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Categories & Tracks
            </label>
            <div className="flex items-center gap-2 mb-2">
              <input
                type="text"
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCategory();
                  }
                }}
                placeholder="Add track (e.g. Machine Learning, IoT, Web3)"
                className="flex-1 bg-muted border border-border rounded-[10px] px-3 py-1.5 text-xs text-foreground focus:outline-none focus:border-accent"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddCategory}
              >
                Add Track
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <span
                  key={cat}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-accent-soft text-accent border border-accent-border text-xs font-medium"
                >
                  {cat}
                  <button
                    type="button"
                    onClick={() => handleRemoveCategory(cat)}
                    className="hover:opacity-75"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Dates & Logistics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full bg-muted border border-border rounded-[10px] px-3 py-1.5 text-xs text-foreground focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                End Date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-muted border border-border rounded-[10px] px-3 py-1.5 text-xs text-foreground focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                Reg. Deadline
              </label>
              <input
                type="date"
                value={registrationDeadline}
                onChange={(e) => setRegistrationDeadline(e.target.value)}
                className="w-full bg-muted border border-border rounded-[10px] px-3 py-1.5 text-xs text-foreground focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* Team limits & Prize */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                Min Team Size
              </label>
              <input
                type="number"
                min={1}
                max={6}
                value={minTeamSize}
                onChange={(e) => setMinTeamSize(Number(e.target.value))}
                className="w-full bg-muted border border-border rounded-[10px] px-3 py-1.5 text-xs text-foreground focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                Max Team Size
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={maxTeamSize}
                onChange={(e) => setMaxTeamSize(Number(e.target.value))}
                className="w-full bg-muted border border-border rounded-[10px] px-3 py-1.5 text-xs text-foreground focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                Prize Pool
              </label>
              <input
                type="text"
                value={prizePool}
                onChange={(e) => setPrizePool(e.target.value)}
                placeholder="$5,000 + Badges"
                className="w-full bg-muted border border-border rounded-[10px] px-3 py-1.5 text-xs text-foreground focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* Rules */}
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Rules & Guidelines (One per line)
            </label>
            <textarea
              rows={3}
              value={rulesText}
              onChange={(e) => setRulesText(e.target.value)}
              className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button type="button" variant="secondary" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md">
              Publish Hackathon
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =============================================================================
// SUBCOMPONENT: MANAGE & EVALUATE HACKATHON MODAL (LECTURER)
// =============================================================================
function ManageHackathonModal({
  hackathon,
  onClose,
  onUpdated,
  onDeleted
}: {
  hackathon: Hackathon;
  onClose: () => void;
  onUpdated: () => void;
  onDeleted: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"teams" | "leaderboard" | "settings">("teams");
  const [evaluatingTeam, setEvaluatingTeam] = useState<HackathonTeam | null>(null);

  // Grade inputs
  const [score, setScore] = useState<number>(85);
  const [feedback, setFeedback] = useState("");
  const [rank, setRank] = useState<HackathonEvaluation["rank"]>("1st Place (Winner)");

  const handleStatusChange = (newStatus: HackathonStatus) => {
    updateHackathon(hackathon.id, { status: newStatus });
    onUpdated();
  };

  const handleStartEvaluate = (team: HackathonTeam) => {
    setEvaluatingTeam(team);
    setScore(team.evaluation?.score ?? 85);
    setFeedback(team.evaluation?.feedback ?? "");
    setRank(team.evaluation?.rank ?? "1st Place (Winner)");
  };

  const handleSaveEvaluation = () => {
    if (!evaluatingTeam) return;
    evaluateTeam(hackathon.id, evaluatingTeam.teamId, {
      score: Number(score),
      feedback: feedback.trim() || "Good implementation of project requirements.",
      rank,
      gradedBy: "Lecturer / Evaluation Committee",
      gradedAt: new Date().toISOString()
    });
    setEvaluatingTeam(null);
    onUpdated();
  };

  const handleDelete = () => {
    if (confirm(`Are you sure you want to delete "${hackathon.title}"?`)) {
      deleteHackathon(hackathon.id);
      onDeleted();
    }
  };

  const sortedLeaderboard = useMemo(() => {
    return [...hackathon.teams].sort((a, b) => {
      const scoreA = a.evaluation?.score ?? -1;
      const scoreB = b.evaluation?.score ?? -1;
      return scoreB - scoreA;
    });
  }, [hackathon.teams]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-card border border-border rounded-[20px] max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 text-foreground shadow-2xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-border">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border">
                Manage Event
              </span>
              <span className="text-xs text-muted-foreground uppercase tracking-wider font-mono">
                {hackathon.duration}
              </span>
            </div>
            <h2 className="text-xl font-bold text-foreground mt-1">{hackathon.title}</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Switcher Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-[14px] bg-muted/40 border border-border">
          <div className="text-xs space-y-1">
            <span className="text-muted-foreground">Current Event Status:</span>
            <div className="font-semibold text-foreground uppercase tracking-wider">
              {hackathon.status}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground mr-1">Switch Status:</span>
            {(["upcoming", "active", "judging", "ended"] as HackathonStatus[]).map((st) => (
              <button
                key={st}
                onClick={() => handleStatusChange(st)}
                className={`text-xs px-3 py-1.5 rounded-[8px] font-medium transition-colors cursor-pointer ${
                  hackathon.status === st
                    ? "bg-accent text-accent-foreground font-semibold shadow-sm"
                    : "bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                {st === "upcoming" && "Upcoming"}
                {st === "active" && "Hacking Live"}
                {st === "judging" && "Judging"}
                {st === "ended" && "Completed"}
              </button>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-border pb-2 text-xs font-semibold">
          <button
            onClick={() => {
              setActiveTab("teams");
              setEvaluatingTeam(null);
            }}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${
              activeTab === "teams"
                ? "bg-muted text-accent"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Registered Teams & Submissions ({hackathon.teams.length})
          </button>
          <button
            onClick={() => {
              setActiveTab("leaderboard");
              setEvaluatingTeam(null);
            }}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${
              activeTab === "leaderboard"
                ? "bg-muted text-accent"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Live Leaderboard
          </button>
          <button
            onClick={() => {
              setActiveTab("settings");
              setEvaluatingTeam(null);
            }}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${
              activeTab === "settings"
                ? "bg-muted text-accent"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Settings & Danger Zone
          </button>
        </div>

        {/* Tab 1: Teams & Submissions */}
        {activeTab === "teams" && (
          <div className="space-y-4">
            {evaluatingTeam ? (
              /* Grading Form Drawer */
              <div className="p-6 rounded-[16px] bg-card border border-accent/40 space-y-4 animate-in fade-in">
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <div className="flex items-center gap-2">
                    <Award className="w-5 h-5 text-accent" />
                    <div>
                      <h4 className="font-bold text-foreground">
                        Grade Team: {evaluatingTeam.teamName}
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Project: {evaluatingTeam.submission?.projectTitle || "Untitled Project"}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setEvaluatingTeam(null)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Cancel
                  </button>
                </div>

                {evaluatingTeam.submission && (
                  <div className="p-3 rounded-lg bg-muted/60 border border-border text-xs space-y-2">
                    <div className="flex items-center gap-4">
                      <a
                        href={evaluatingTeam.submission.repoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline flex items-center gap-1 font-semibold"
                      >
                        <GithubIcon className="w-4 h-4" /> Repository Link <ExternalLink className="w-3 h-3" />
                      </a>
                      {evaluatingTeam.submission.demoUrl && (
                        <a
                          href={evaluatingTeam.submission.demoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-teal-400 hover:underline flex items-center gap-1 font-semibold"
                        >
                          <ExternalLink className="w-3 h-3" /> Live Demo Link
                        </a>
                      )}
                    </div>
                    <p className="text-muted-foreground">
                      {evaluatingTeam.submission.description}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {evaluatingTeam.submission.techStack.map((tech) => (
                        <span
                          key={tech}
                          className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-[10px] border border-border"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-foreground mb-1">
                      Score (0 - 100) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={score}
                      onChange={(e) => setScore(Number(e.target.value))}
                      className="w-full bg-muted border border-border rounded-[10px] px-3 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground mb-1">
                      Podium Award / Rank
                    </label>
                    <select
                      value={rank}
                      onChange={(e) => setRank(e.target.value as HackathonEvaluation["rank"])}
                      className="w-full bg-muted border border-border rounded-[10px] px-3 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
                    >
                      <option value="1st Place (Winner)">1st Place (Winner)</option>
                      <option value="2nd Place (Runner-up)">2nd Place (Runner-up)</option>
                      <option value="3rd Place">3rd Place</option>
                      <option value="Honorable Mention">Honorable Mention</option>
                      <option value="Participant">Participant</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Evaluator Feedback & Comments
                  </label>
                  <textarea
                    rows={3}
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder="Provide constructive technical critique and assessment comments..."
                    className="w-full bg-muted border border-border rounded-[10px] px-3 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setEvaluatingTeam(null)}>
                    Cancel
                  </Button>
                  <Button variant="primary" size="sm" onClick={handleSaveEvaluation}>
                    Save Grade & Feedback
                  </Button>
                </div>
              </div>
            ) : null}

            {hackathon.teams.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground border border-dashed border-border rounded-[14px]">
                No student teams registered for this hackathon yet.
              </div>
            ) : (
              <div className="space-y-3">
                {hackathon.teams.map((team) => (
                  <div
                    key={team.teamId}
                    className="p-4 rounded-[14px] bg-card border border-border flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:border-accent/30 transition-colors"
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-foreground">
                          {team.teamName}
                        </span>
                        {team.evaluation?.rank && (
                          <Badge variant="teal">{team.evaluation.rank}</Badge>
                        )}
                        {team.submission ? (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            Submitted
                          </span>
                        ) : (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                            Pending Submission
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
                        <span>
                          Leader: <strong className="text-foreground">{team.leaderName}</strong> ({team.leaderEmail})
                        </span>
                        <span>•</span>
                        <span>Members: {team.members.length}</span>
                      </div>

                      {team.submission && (
                        <div className="text-xs text-accent pt-1 flex items-center gap-3">
                          <span className="text-foreground font-medium">
                            Project: {team.submission.projectTitle}
                          </span>
                          <a
                            href={team.submission.repoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 hover:underline"
                          >
                            <GithubIcon className="w-3.5 h-3.5" /> Code Repo <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}

                      {team.evaluation && (
                        <div className="text-xs text-emerald-400 font-medium">
                          Score: {team.evaluation.score}/100 — Feedback: "{team.evaluation.feedback}"
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant={team.evaluation ? "secondary" : "primary"}
                        size="sm"
                        onClick={() => handleStartEvaluate(team)}
                        icon={<Award className="w-3.5 h-3.5" />}
                      >
                        {team.evaluation ? "Re-grade" : "Grade Project"}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Live Leaderboard */}
        {activeTab === "leaderboard" && (
          <div className="space-y-4">
            <div className="rounded-[14px] border border-border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted text-muted-foreground border-b border-border">
                  <tr>
                    <th className="p-3">Rank / Position</th>
                    <th className="p-3">Team Name</th>
                    <th className="p-3">Project Title</th>
                    <th className="p-3">Score</th>
                    <th className="p-3">Award</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sortedLeaderboard.map((team, idx) => (
                    <tr key={team.teamId} className="hover:bg-muted/30">
                      <td className="p-3 font-semibold text-foreground">
                        {idx === 0 && <span className="text-yellow-400 mr-1.5">🥇 #1</span>}
                        {idx === 1 && <span className="text-slate-300 mr-1.5">🥈 #2</span>}
                        {idx === 2 && <span className="text-amber-600 mr-1.5">🥉 #3</span>}
                        {idx > 2 && <span className="text-muted-foreground mr-1.5">#{idx + 1}</span>}
                      </td>
                      <td className="p-3 font-medium text-foreground">{team.teamName}</td>
                      <td className="p-3 text-muted-foreground">
                        {team.submission?.projectTitle || "No project title"}
                      </td>
                      <td className="p-3 font-bold text-accent">
                        {team.evaluation ? `${team.evaluation.score}/100` : "Not graded"}
                      </td>
                      <td className="p-3">
                        {team.evaluation?.rank ? (
                          <Badge variant="teal">{team.evaluation.rank}</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: Settings & Danger Zone */}
        {activeTab === "settings" && (
          <div className="space-y-6">
            <div className="p-4 rounded-[14px] border border-red-900/40 bg-red-950/20 space-y-3">
              <div className="text-sm font-bold text-danger flex items-center gap-2">
                <Trash2 className="w-4 h-4" /> Danger Zone
              </div>
              <p className="text-xs text-muted-foreground">
                Permanently delete this hackathon, including all student registrations, repository submissions, and evaluations. This cannot be undone.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="border-red-800/60 text-danger hover:bg-danger-soft hover:border-danger cursor-pointer"
                onClick={handleDelete}
              >
                Delete Hackathon
              </Button>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-4 border-t border-border">
          <Button variant="secondary" size="md" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// SUBCOMPONENT: REGISTER TEAM MODAL (STUDENT)
// =============================================================================
function RegisterTeamModal({
  hackathon,
  currentStudent,
  allStudents,
  onClose,
  onSuccess
}: {
  hackathon: Hackathon;
  currentStudent: { fullName: string; email: string; studentId?: string };
  allStudents: Array<{ id: string; fullName: string; email: string; studentId?: string }>;
  onClose: () => void;
  onSuccess: (team: HackathonTeam) => void;
}) {
  const [teamName, setTeamName] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<HackathonTeamMember[]>([
    {
      name: currentStudent.fullName,
      email: currentStudent.email,
      studentId: currentStudent.studentId
    }
  ]);
  const [selectedStudentEmail, setSelectedStudentEmail] = useState("");
  const [agreedRules, setAgreedRules] = useState(false);
  const [error, setError] = useState("");

  const handleAddMember = () => {
    if (!selectedStudentEmail) return;
    if (selectedMembers.length >= hackathon.maxTeamSize) {
      setError(`Maximum team size for this sprint is ${hackathon.maxTeamSize} members.`);
      return;
    }
    const found = allStudents.find(
      (s) => s.email.toLowerCase() === selectedStudentEmail.toLowerCase()
    );
    if (!found) return;

    if (selectedMembers.some((m) => m.email.toLowerCase() === found.email.toLowerCase())) {
      setError("This student is already added to the team roster.");
      return;
    }

    setSelectedMembers([
      ...selectedMembers,
      {
        name: found.fullName,
        email: found.email,
        studentId: found.studentId
      }
    ]);
    setSelectedStudentEmail("");
    setError("");
  };

  const handleRemoveMember = (email: string) => {
    if (email.toLowerCase() === currentStudent.email.toLowerCase()) return; // cannot remove leader
    setSelectedMembers(selectedMembers.filter((m) => m.email.toLowerCase() !== email.toLowerCase()));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) {
      setError("Please enter a team name.");
      return;
    }
    if (selectedMembers.length < hackathon.minTeamSize) {
      setError(`Minimum required team size is ${hackathon.minTeamSize} members.`);
      return;
    }
    if (!agreedRules) {
      setError("You must acknowledge and accept the hackathon rules.");
      return;
    }

    const res = registerTeam(hackathon.id, {
      teamName: teamName.trim(),
      leaderName: currentStudent.fullName,
      leaderEmail: currentStudent.email,
      members: selectedMembers
    });

    if (!res.success) {
      setError(res.error || "Failed to register team.");
      return;
    }

    if (res.team) {
      onSuccess(res.team);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-card border border-border rounded-[20px] max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 text-foreground shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft border border-accent-border flex items-center justify-center text-accent">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">Register Team</h2>
              <p className="text-xs text-muted-foreground">{hackathon.title}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-danger-soft border border-red-900/40 text-danger text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Team Name *
            </label>
            <input
              type="text"
              required
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="e.g. CyberVanguard, Algorithmic Minds"
              className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Team Leader (You)
            </label>
            <div className="p-3 rounded-[10px] bg-muted/60 border border-border text-xs flex items-center justify-between">
              <div>
                <div className="font-semibold text-foreground">{currentStudent.fullName}</div>
                <div className="text-muted-foreground">{currentStudent.email}</div>
              </div>
              <Badge variant="teal">Leader</Badge>
            </div>
          </div>

          {/* Add Classmates */}
          {hackathon.maxTeamSize > 1 && (
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Add Classmates / Teammates (Max {hackathon.maxTeamSize} Members)
              </label>
              <div className="flex items-center gap-2 mb-2">
                <select
                  value={selectedStudentEmail}
                  onChange={(e) => setSelectedStudentEmail(e.target.value)}
                  className="flex-1 bg-muted border border-border rounded-[10px] px-3 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
                >
                  <option value="">Select a registered student...</option>
                  {allStudents
                    .filter((s) => s.email.toLowerCase() !== currentStudent.email.toLowerCase())
                    .map((s) => (
                      <option key={s.id} value={s.email}>
                        {s.fullName} ({s.email})
                      </option>
                    ))}
                </select>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleAddMember}
                  disabled={selectedMembers.length >= hackathon.maxTeamSize}
                >
                  Add
                </Button>
              </div>

              {/* Members List */}
              <div className="space-y-1.5">
                {selectedMembers.map((m, idx) => (
                  <div
                    key={m.email || `team-member-${idx}`}
                    className="p-2 rounded-lg bg-card border border-border flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-medium text-foreground">{m.name}</span>{" "}
                      <span className="text-muted-foreground">({m.email})</span>
                    </div>
                    {m.email.toLowerCase() !== currentStudent.email.toLowerCase() && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.email)}
                        className="text-muted-foreground hover:text-danger"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rules Checkbox */}
          <div className="p-3 rounded-[10px] bg-muted/40 border border-border space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={agreedRules}
                onChange={(e) => setAgreedRules(e.target.checked)}
                className="mt-0.5 rounded border-border text-accent focus:ring-accent"
              />
              <span className="text-muted-foreground">
                I agree to the hackathon guidelines, open-source repository licensing requirements, and academic honesty pledge.
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button type="button" variant="secondary" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md">
              Confirm Team Registration
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =============================================================================
// SUBCOMPONENT: SUBMIT PROJECT MODAL (STUDENT)
// =============================================================================
function SubmitProjectModal({
  hackathon,
  currentStudentEmail,
  onClose,
  onSuccess
}: {
  hackathon: Hackathon;
  currentStudentEmail: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const studentTeam = getStudentTeam(hackathon, currentStudentEmail);

  const [projectTitle, setProjectTitle] = useState(
    studentTeam?.submission?.projectTitle || ""
  );
  const [repoUrl, setRepoUrl] = useState(
    studentTeam?.submission?.repoUrl || ""
  );
  const [demoUrl, setDemoUrl] = useState(
    studentTeam?.submission?.demoUrl || ""
  );
  const [description, setDescription] = useState(
    studentTeam?.submission?.description || ""
  );
  const [techStackInput, setTechStackInput] = useState("");
  const [techStack, setTechStack] = useState<string[]>(
    studentTeam?.submission?.techStack || ["Next.js", "TypeScript"]
  );
  const [error, setError] = useState("");

  const handleAddTech = () => {
    if (techStackInput.trim() && !techStack.includes(techStackInput.trim())) {
      setTechStack([...techStack, techStackInput.trim()]);
      setTechStackInput("");
    }
  };

  const handleRemoveTech = (tech: string) => {
    setTechStack(techStack.filter((t) => t !== tech));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentTeam) {
      setError("No registered team found for your account.");
      return;
    }
    if (!projectTitle.trim()) {
      setError("Project title is required.");
      return;
    }
    if (!repoUrl.trim() || !repoUrl.includes("github.com")) {
      setError("Please provide a valid GitHub repository URL (e.g. https://github.com/...).");
      return;
    }
    if (!description.trim()) {
      setError("Please provide a project description and how to run it.");
      return;
    }

    const res = submitProject(hackathon.id, studentTeam.teamId, {
      projectTitle: projectTitle.trim(),
      repoUrl: repoUrl.trim(),
      demoUrl: demoUrl.trim() || undefined,
      description: description.trim(),
      techStack: techStack.length > 0 ? techStack : ["Full Stack"],
      submittedAt: new Date().toISOString()
    });

    if (!res.success) {
      setError(res.error || "Submission failed.");
      return;
    }

    onSuccess();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-card border border-border rounded-[20px] max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 text-foreground shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft border border-accent-border flex items-center justify-center text-accent">
              <FileCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">Submit Hackathon Solution</h2>
              <p className="text-xs text-muted-foreground">
                Team: <strong className="text-foreground">{studentTeam?.teamName}</strong>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-danger-soft border border-red-900/40 text-danger text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Project Title *
            </label>
            <input
              type="text"
              required
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              placeholder="e.g. EcoScan: Multimodal Carbon Telemetry"
              className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              GitHub Repository URL *
            </label>
            <div className="relative">
              <GithubIcon className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                required
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/organization/repository"
                className="w-full bg-muted border border-border rounded-[10px] pl-9 pr-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Live Demo or Deployment URL (Optional)
            </label>
            <div className="relative">
              <ExternalLink className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={demoUrl}
                onChange={(e) => setDemoUrl(e.target.value)}
                placeholder="https://my-hackathon-demo.vercel.app"
                className="w-full bg-muted border border-border rounded-[10px] pl-9 pr-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Tech Stack & Libraries
            </label>
            <div className="flex items-center gap-2 mb-2">
              <input
                type="text"
                value={techStackInput}
                onChange={(e) => setTechStackInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddTech();
                  }
                }}
                placeholder="Add tech (e.g. Next.js, PyTorch, Docker)"
                className="flex-1 bg-muted border border-border rounded-[10px] px-3 py-1.5 text-xs text-foreground focus:outline-none focus:border-accent"
              />
              <Button type="button" variant="secondary" size="sm" onClick={handleAddTech}>
                Add
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {techStack.map((tech) => (
                <span
                  key={tech}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-muted text-muted-foreground border border-border text-xs font-medium"
                >
                  {tech}
                  <button
                    type="button"
                    onClick={() => handleRemoveTech(tech)}
                    className="hover:opacity-75"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Solution Summary & Setup Instructions *
            </label>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain how your solution works, key architectural choices, APIs consumed, and steps to reproduce..."
              className="w-full bg-muted border border-border rounded-[10px] px-3.5 py-2 text-xs text-foreground focus:outline-none focus:border-accent"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button type="button" variant="secondary" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" icon={<Send className="w-4 h-4" />}>
              Submit Project
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =============================================================================
// SUBCOMPONENT: VIEW RESULTS & FEEDBACK MODAL (STUDENT)
// =============================================================================
function ViewResultsModal({
  hackathon,
  currentStudentEmail,
  onClose
}: {
  hackathon: Hackathon;
  currentStudentEmail: string;
  onClose: () => void;
}) {
  const studentTeam = getStudentTeam(hackathon, currentStudentEmail);
  const evaluation = studentTeam?.evaluation;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-card border border-border rounded-[20px] max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 space-y-6 text-foreground shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-soft border border-accent-border flex items-center justify-center text-accent">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">Hackathon Evaluation Results</h2>
              <p className="text-xs text-muted-foreground">{hackathon.title}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {evaluation ? (
          <div className="space-y-4">
            {/* Podium Rank Callout */}
            <div className="p-5 rounded-[16px] bg-gradient-to-br from-accent/20 to-teal-900/10 border border-accent/40 text-center space-y-2">
              <Trophy className="w-10 h-10 text-accent mx-auto" />
              <div className="text-xl font-extrabold text-foreground">
                {evaluation.rank || "Honorable Mention"}
              </div>
              <div className="text-3xl font-black text-accent font-mono">
                {evaluation.score} <span className="text-sm font-normal text-muted-foreground">/ 100</span>
              </div>
            </div>

            {/* Written Critique */}
            <div className="p-4 rounded-[12px] bg-muted/60 border border-border space-y-2">
              <div className="text-xs font-semibold text-foreground flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-accent" />
                Faculty Evaluator Feedback
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed italic">
                "{evaluation.feedback}"
              </p>
              <div className="text-[11px] text-muted-foreground pt-1 border-t border-border flex items-center justify-between">
                <span>Evaluator: {evaluation.gradedBy}</span>
                <span>{new Date(evaluation.gradedAt).toLocaleDateString()}</span>
              </div>
            </div>

            {/* Project info recap */}
            {studentTeam?.submission && (
              <div className="p-3 rounded-lg bg-card border border-border text-xs space-y-1">
                <div className="text-muted-foreground">Submitted Project:</div>
                <div className="font-semibold text-foreground">
                  {studentTeam.submission.projectTitle}
                </div>
                <a
                  href={studentTeam.submission.repoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent hover:underline inline-flex items-center gap-1 font-mono text-[11px]"
                >
                  <GithubIcon className="w-3.5 h-3.5" /> {studentTeam.submission.repoUrl}
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-muted-foreground space-y-2 border border-dashed border-border rounded-[14px]">
            <Clock className="w-6 h-6 mx-auto text-accent mb-2" />
            <div className="font-semibold text-foreground">Evaluation Pending</div>
            <p>
              Your project submission is currently with the faculty review committee. Scores and feedback will appear here as soon as judging completes.
            </p>
          </div>
        )}

        <div className="flex justify-end pt-4 border-t border-border">
          <Button variant="secondary" size="md" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

export default dynamic(() => Promise.resolve(HackathonsContent), {
  ssr: false,
});
