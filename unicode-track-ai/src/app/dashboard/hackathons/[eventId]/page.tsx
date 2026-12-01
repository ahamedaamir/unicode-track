"use client";

import React, { useState, useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Trophy,
  Calendar,
  Users,
  Clock,
  ArrowLeft,
  ExternalLink,
  Award,
  Sparkles,
  Shield,
  FileCode,
  Tag,
  CheckCircle2,
  AlertCircle,
  Plus,
  Send,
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
  HackathonStatus
} from "@/types/hackathon";
import {
  getHackathons,
  getHackathonById,
  syncHackathonsFromServer,
  registerTeam,
  submitProject,
  evaluateTeam,
  getStudentTeam
} from "@/lib/hackathonStorage";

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

function HackathonDetailPageContent() {
  const params = useParams();
  const router = useRouter();
  const eventId = params?.eventId as string;

  const {
    activeRole,
    activeStudentEmail,
    activeLecturerEmail,
    students,
    showToast
  } = useAdminData();

  const [mounted, setMounted] = useState(false);
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);

  const isLecturer = activeRole === "lecturer" || activeRole === "admin";
  const isStudent = activeRole === "student";

  const reloadData = () => {
    if (!eventId) return;
    const found = getHackathonById(eventId);
    setHackathon(found || null);
  };

  useEffect(() => {
    setMounted(true);
    reloadData();
    syncHackathonsFromServer().then((synced) => {
      if (synced && eventId) {
        setHackathon(synced.find((h) => h.id === eventId) || null);
      }
    });

    const handleUpdate = () => reloadData();
    window.addEventListener("unicodetrack_hackathons_updated", handleUpdate);
    const poll = setInterval(() => {
      syncHackathonsFromServer().then((synced) => {
        if (synced && eventId) {
          setHackathon(synced.find((h) => h.id === eventId) || null);
        }
      });
    }, 3000);
    return () => {
      window.removeEventListener("unicodetrack_hackathons_updated", handleUpdate);
      clearInterval(poll);
    };
  }, [eventId]);

  const studentTeam = useMemo(() => {
    if (!hackathon || !isStudent) return undefined;
    return getStudentTeam(hackathon, activeStudentEmail);
  }, [hackathon, isStudent, activeStudentEmail]);

  const sortedLeaderboard = useMemo(() => {
    if (!hackathon) return [];
    return [...hackathon.teams].sort((a, b) => {
      const scoreA = a.evaluation?.score ?? -1;
      const scoreB = b.evaluation?.score ?? -1;
      return scoreB - scoreA;
    });
  }, [hackathon]);

  if (!mounted) {
    return (
      <div className="p-8 max-w-5xl mx-auto space-y-6 animate-pulse">
        <div className="h-8 w-40 bg-card rounded" />
        <div className="h-48 bg-card rounded-[18px] border border-border" />
      </div>
    );
  }

  if (!hackathon) {
    return (
      <div className="p-8 max-w-3xl mx-auto text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-muted border border-border flex items-center justify-center mx-auto text-muted-foreground">
          <Trophy className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-foreground">Hackathon Not Found</h2>
        <p className="text-xs text-muted-foreground">
          The requested hackathon challenge does not exist or has been removed.
        </p>
        <Button
          href="/dashboard/hackathons"
          variant="secondary"
          size="sm"
          icon={<ArrowLeft className="w-4 h-4" />}
        >
          Back to Hackathons
        </Button>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto space-y-8 text-foreground pb-20">
      {/* Navigation Breadcrumb */}
      <div>
        <Link
          href="/dashboard/hackathons"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-accent font-medium transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to All Hackathons
        </Link>
      </div>

      {/* Main Event Header Card */}
      <div className="relative overflow-hidden rounded-[20px] bg-card border border-border p-6 sm:p-8 space-y-6">
        <div className="absolute top-0 right-0 w-96 h-96 bg-accent/5 rounded-full blur-3xl -z-10 pointer-events-none" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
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
            <span className="text-xs text-muted-foreground font-mono">
              {hackathon.duration}
            </span>
          </div>

          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-muted border border-border text-accent text-xs font-semibold">
            <Trophy className="w-4 h-4 text-accent" />
            <span>{hackathon.prizePool}</span>
          </div>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl sm:text-4xl font-extrabold text-foreground tracking-tight">
            {hackathon.title}
          </h1>
          <p className="text-sm text-accent font-medium">{hackathon.tagline}</p>
          <p className="text-xs text-muted-foreground">
            Organized by <strong className="text-foreground">{hackathon.organizer}</strong>
          </p>
        </div>

        {/* Tracks */}
        <div className="flex flex-wrap gap-1.5 pt-2">
          {hackathon.categories.map((cat, idx) => (
            <span
              key={idx}
              className="text-xs px-3 py-1 rounded-md bg-accent-soft text-accent border border-accent-border font-medium"
            >
              {cat}
            </span>
          ))}
        </div>

        {/* Timeline Ribbon */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-border text-xs">
          <div className="space-y-1">
            <span className="text-muted-foreground">Start Date</span>
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-accent" />
              {hackathon.startDate}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-muted-foreground">End Date</span>
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-accent" />
              {hackathon.endDate}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-muted-foreground">Team Size Limits</span>
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-accent" />
              {hackathon.minTeamSize} - {hackathon.maxTeamSize} Members
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-muted-foreground">Registration Deadline</span>
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-accent" />
              {hackathon.registrationDeadline}
            </div>
          </div>
        </div>
      </div>

      {/* Two Column Layout: Problem Statement vs Teams / Results */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Details, Problem & Rules */}
        <div className="lg:col-span-2 space-y-6">
          {/* Problem Statement */}
          <div className="bg-card border border-border rounded-[18px] p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Sparkles className="w-4 h-4 text-accent" />
              Problem Statement & Mission
            </div>
            <div className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
              {hackathon.description}
            </div>
          </div>

          {/* Rules & Requirements */}
          <div className="bg-card border border-border rounded-[18px] p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Shield className="w-4 h-4 text-accent" />
              Rules & Code Submission Guidelines
            </div>
            <ul className="space-y-2.5 text-xs text-muted-foreground">
              {hackathon.rules.map((rule, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Registered Teams List */}
          <div className="bg-card border border-border rounded-[18px] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Users className="w-4 h-4 text-accent" />
                Registered Teams ({hackathon.teams.length})
              </div>
            </div>

            {hackathon.teams.length === 0 ? (
              <div className="text-xs text-muted-foreground py-6 text-center border border-dashed border-border rounded-[12px]">
                No teams registered yet. Be the first team to enter!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {hackathon.teams.map((team) => (
                  <div
                    key={team.teamId}
                    className="p-3.5 rounded-[12px] bg-muted/40 border border-border space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-foreground">
                        {team.teamName}
                      </span>
                      {team.submission ? (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                          Submitted
                        </span>
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                          In Progress
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Leader: <strong className="text-foreground">{team.leaderName}</strong>
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {team.members.length} Members enrolled
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Your Team Status / Leaderboard */}
        <div className="space-y-6">
          {/* Student Status Card */}
          {isStudent && (
            <div className="bg-card border border-accent/40 rounded-[18px] p-6 space-y-4 shadow-[0_0_20px_rgba(20,184,166,0.06)]">
              <div className="text-sm font-bold text-foreground flex items-center gap-2">
                <Users className="w-4 h-4 text-accent" />
                Your Hackathon Status
              </div>

              {studentTeam ? (
                <div className="space-y-3 text-xs">
                  <div className="p-3 rounded-[12px] bg-accent-soft text-accent border border-accent-border font-semibold">
                    Registered as: {studentTeam.teamName}
                  </div>

                  {studentTeam.submission ? (
                    <div className="space-y-2 p-3 rounded-[12px] bg-muted/60 border border-border">
                      <div className="font-semibold text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" /> Solution Submitted
                      </div>
                      <div className="text-foreground font-medium truncate">
                        {studentTeam.submission.projectTitle}
                      </div>
                      <a
                        href={studentTeam.submission.repoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline flex items-center gap-1 text-[11px] font-mono"
                      >
                        <GithubIcon className="w-3.5 h-3.5" /> View Repo <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ) : (
                    <div className="p-3 rounded-[12px] bg-amber-500/10 border border-amber-500/30 text-amber-400 space-y-1">
                      <div className="font-semibold">Submission Required</div>
                      <div className="text-[11px]">
                        Submit your GitHub code repository before the deadline.
                      </div>
                    </div>
                  )}

                  {studentTeam.evaluation && (
                    <div className="p-3 rounded-[12px] bg-card border border-emerald-500/40 space-y-1.5">
                      <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                        <Award className="w-4 h-4" /> Evaluated: {studentTeam.evaluation.score}/100
                      </div>
                      <div className="text-[11px] text-muted-foreground italic">
                        "{studentTeam.evaluation.feedback}"
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <p className="text-muted-foreground leading-relaxed">
                    You have not registered a team for this hackathon yet. Form a team with your classmates and join before the deadline!
                  </p>
                  <Button
                    href="/dashboard/hackathons"
                    variant="primary"
                    size="sm"
                    className="w-full justify-center"
                    icon={<UserPlus className="w-3.5 h-3.5" />}
                  >
                    Go to Registration
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Leaderboard preview */}
          <div className="bg-card border border-border rounded-[18px] p-6 space-y-4">
            <div className="flex items-center justify-between text-sm font-bold text-foreground">
              <span className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-accent" />
                Podium & Standings
              </span>
            </div>

            {sortedLeaderboard.length === 0 ? (
              <div className="text-xs text-muted-foreground py-4 text-center">
                Standings will appear once evaluations commence.
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {sortedLeaderboard.slice(0, 5).map((team, idx) => (
                  <div
                    key={team.teamId}
                    className="p-2.5 rounded-[10px] bg-muted/40 border border-border flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-muted-foreground">#{idx + 1}</span>
                      <span className="font-semibold text-foreground truncate max-w-[130px]">
                        {team.teamName}
                      </span>
                    </div>
                    <div className="font-mono font-bold text-accent">
                      {team.evaluation ? `${team.evaluation.score} pts` : "Pending"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default dynamic(() => Promise.resolve(HackathonDetailPageContent), {
  ssr: false,
});
