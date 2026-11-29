"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  FolderGit2,
  GitBranch,
  GitCommit,
  BarChart3,
  FileCode2,
  GitPullRequest,
  Activity,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertCircle,
  Users,
  ChevronRight,
  ShieldCheck,
  Folder,
  FileText,
  Code2,
  Crown,
  Sparkles,
  GitFork,
  Star,
  FileSearch,
} from "lucide-react";
import { ProjectGroup, GroupMember } from "@/types/project";
import { Project } from "@/types/admin";
import { RepositoryFileNode } from "@/services/github/repositories";
import {
  FullGitHubRepositoryData,
  GitHubRepoDetails,
  GitHubContributor,
  GitHubPullRequest,
  GitHubActivityEvent,
} from "@/services/github/client";
import { GitHubBranch, GitHubCommit } from "@/types/project";
import { Badge } from "@/components/ui/Badge";

interface LecturerRepositoryViewerProps {
  group: ProjectGroup;
  project?: Project;
  defaultTab?: "summary" | "branches" | "commits" | "contributions" | "source_code" | "pull_requests" | "activity";
  className?: string;
  onBrowseCodeClick?: () => void;
}

export function LecturerRepositoryViewer({
  group,
  project,
  defaultTab = "summary",
  className = "",
  onBrowseCodeClick,
}: LecturerRepositoryViewerProps) {
  const [activeTab, setActiveTab] = useState<
    "summary" | "branches" | "commits" | "contributions" | "source_code" | "pull_requests" | "activity"
  >(defaultTab);

  // Live GitHub repository state
  const [repoData, setRepoData] = useState<FullGitHubRepositoryData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Active branch & code browser state
  const [selectedBranch, setSelectedBranch] = useState<string>(group.defaultBranch || "main");
  const [selectedFile, setSelectedFile] = useState<RepositoryFileNode | null>(null);
  const [fileContentCache, setFileContentCache] = useState<Record<string, string>>({});
  const [isLoadingFile, setIsLoadingFile] = useState(false);

  // Copy buttons
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const rawRepoUrl = (group.repoUrl || "").trim();

  // Helper to fetch full repository data
  const loadRepositoryData = useCallback(async (branchToUse?: string, isManualSync = false) => {
    if (!rawRepoUrl) return;

    if (isManualSync) setIsSyncing(true);
    else setIsLoading(true);
    setFetchError(null);

    try {
      const targetBranch = branchToUse || selectedBranch;
      const res = await fetch(
        `/api/github/repository?repoUrl=${encodeURIComponent(rawRepoUrl)}${
          targetBranch ? `&branch=${encodeURIComponent(targetBranch)}` : ""
        }`
      );
      const json = await res.json();

      if (json.success && json.data) {
        setRepoData(json.data);
        if (json.data.repository?.defaultBranch && !branchToUse) {
          setSelectedBranch(json.data.repository.defaultBranch);
        }

        // Auto-select first viewable file if not already selected
        if (json.data.files && json.data.files.length > 0) {
          const firstFile = findFirstFile(json.data.files);
          if (firstFile) {
            setSelectedFile(firstFile);
            // Pre-fetch its content if not cached
            loadFileContent(firstFile.path, targetBranch || json.data.repository?.defaultBranch || "main");
          }
        }
      } else {
        setFetchError(json.error || "Unable to load live GitHub repository details.");
      }
    } catch (err: any) {
      console.warn("Failed to load GitHub repository details:", err);
      setFetchError(err.message || "Network error loading GitHub repository telemetry.");
    } finally {
      setIsLoading(false);
      setIsSyncing(false);
    }
  }, [rawRepoUrl, selectedBranch]);

  // Load repository data on mount or when repoUrl changes
  useEffect(() => {
    if (rawRepoUrl) {
      loadRepositoryData();
    } else {
      setRepoData(null);
    }
  }, [rawRepoUrl]);

  // Helper to fetch individual file content from GitHub
  const loadFileContent = async (filePath: string, branchName?: string) => {
    if (!rawRepoUrl || !filePath) return;

    if (fileContentCache[filePath]) {
      return;
    }

    setIsLoadingFile(true);
    try {
      const activeB = branchName || selectedBranch || repoData?.repository?.defaultBranch || "main";
      const res = await fetch(
        `/api/github/repository?repoUrl=${encodeURIComponent(rawRepoUrl)}&path=${encodeURIComponent(
          filePath
        )}&branch=${encodeURIComponent(activeB)}`
      );
      const json = await res.json();

      if (json.success && json.content !== undefined) {
        setFileContentCache((prev) => ({ ...prev, [filePath]: json.content }));
      }
    } catch (err) {
      console.warn(`Failed to fetch file content for ${filePath}:`, err);
    } finally {
      setIsLoadingFile(false);
    }
  };

  // When a user selects a file from the tree
  const handleSelectFile = (fileNode: RepositoryFileNode) => {
    if (fileNode.type === "file") {
      setSelectedFile(fileNode);
      loadFileContent(fileNode.path);
    }
  };

  // Switch branch and re-fetch tree / commits
  const handleBranchChange = (branchName: string) => {
    setSelectedBranch(branchName);
    loadRepositoryData(branchName);
  };

  // Copy code handler
  const handleCopyCode = () => {
    const content = (selectedFile && fileContentCache[selectedFile.path]) || selectedFile?.content || "";
    if (!content) return;
    navigator.clipboard.writeText(content);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Copy repo URL handler
  const handleCopyUrl = () => {
    if (!rawRepoUrl) return;
    navigator.clipboard.writeText(rawRepoUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const switchToCodeTab = () => {
    setActiveTab("source_code");
    if (onBrowseCodeClick) onBrowseCodeClick();
  };

  // Derived real data
  const repoDetails: GitHubRepoDetails | null = repoData?.repository || null;
  const branches: GitHubBranch[] = repoData?.branches || (group.branches && group.branches.length > 0 ? group.branches : []);
  const commits: GitHubCommit[] = repoData?.commits || (group.commits && group.commits.length > 0 ? group.commits : []);
  const contributors: GitHubContributor[] = repoData?.contributors || [];
  const pullRequests: GitHubPullRequest[] = repoData?.pullRequests || [];
  const fileTree: RepositoryFileNode[] = repoData?.files || [];
  const activityEvents: GitHubActivityEvent[] = repoData?.activity || [];
  const totalCommitsCount = repoData?.totalCommits || group.totalCommits || commits.length;

  // Active file content resolution
  const activeFileContent = selectedFile
    ? fileContentCache[selectedFile.path] ?? selectedFile.content ?? ""
    : "";

  // --------------------------------------------------------------------------
  // RENDER: EMPTY STATE IF NO REPOSITORY CONNECTED
  // --------------------------------------------------------------------------
  if (!rawRepoUrl) {
    return (
      <div className={`p-8 sm:p-12 text-center bg-card rounded-[18px] border border-dashed border-border space-y-4 ${className}`}>
        <div className="w-16 h-16 rounded-2xl bg-muted/60 border border-border text-muted-foreground flex items-center justify-center mx-auto">
          <FolderGit2 className="w-8 h-8 opacity-60" />
        </div>
        <div className="max-w-md mx-auto space-y-1.5">
          <h3 className="text-base font-bold text-foreground">No GitHub Repository Connected</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Students or team members have not uploaded their project repository link yet. Once linked in their workspace, live GitHub commit statistics, contributors, branches, source code, and pull requests will appear here automatically.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 px-3 py-1.5 rounded-full border border-border font-mono">
          <span>Target Workspace:</span>
          <strong className="text-foreground">{group.groupName}</strong>
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-6 ${className}`}>
      {/* ============================================================== */}
      {/* 1. TOP HEADER BANNER & PRIMARY DIRECT ACTIONS                   */}
      {/* ============================================================== */}
      <div className="bg-card text-foreground rounded-[16px] p-6 sm:p-7 shadow-md border border-border space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center shrink-0">
                <FolderGit2 className="w-4 h-4" />
              </span>
              <span className="font-mono text-xs text-teal-400 font-bold tracking-wide">
                {repoDetails?.owner || group.repoOwner || "github"} /
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground font-mono">
                {repoDetails?.name || group.repoName || rawRepoUrl.split("/").slice(-1)[0]}
              </h2>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live GitHub Sync Active
              </span>
            </div>

            <p className="text-xs text-muted-foreground font-sans max-w-2xl leading-relaxed">
              {repoDetails?.description || `Connected student repository for ${group.groupName}.`}
            </p>
          </div>

          {/* TWO PRIMARY ACTIONS: Open directly on GitHub OR Browse code inside UniCodeTrack AI */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* ACTION 1: Open repository directly on GitHub */}
            <a
              href={rawRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-muted hover:bg-muted/80 text-foreground rounded-xl text-xs font-bold transition-all shadow-sm border border-border"
              title="Open repository directly on GitHub in a new tab"
            >
              <FolderGit2 className="w-4 h-4 text-teal-400" />
              <span>Open on GitHub</span>
              <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
            </a>

            {/* ACTION 2: Browse its code inside UniCodeTrack AI */}
            <button
              type="button"
              onClick={switchToCodeTab}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-accent hover:bg-accent/90 text-background rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
              title="Browse files and syntax-highlighted code inside UniCodeTrack AI"
            >
              <FileCode2 className="w-4 h-4" />
              <span>Browse Real Code</span>
            </button>
          </div>
        </div>

        {/* Quick Telemetry Pill Bar */}
        <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground font-mono">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-teal-400" />
              Default Branch: <strong className="text-foreground">{repoDetails?.defaultBranch || selectedBranch}</strong>
            </span>
            <span>•</span>
            <span className="flex items-center gap-1.5">
              <GitCommit className="w-3.5 h-3.5 text-teal-400" />
              Commits: <strong className="text-foreground">{totalCommitsCount}</strong>
            </span>
            <span>•</span>
            <span className="flex items-center gap-1.5">
              <GitPullRequest className="w-3.5 h-3.5 text-teal-400" />
              Pull Requests: <strong className="text-foreground">{pullRequests.length}</strong>
            </span>
            <span>•</span>
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-teal-400" />
              Contributors: <strong className="text-foreground">{contributors.length || group.members.length} members</strong>
            </span>
            {repoDetails?.starsCount ? (
              <>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-amber-400" />
                  {repoDetails.starsCount} stars
                </span>
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <button
              onClick={handleCopyUrl}
              className="hover:text-teal-400 transition-colors flex items-center gap-1 font-mono cursor-pointer"
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-400">URL Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy Repo URL</span>
                </>
              )}
            </button>
            <span>•</span>
            <button
              onClick={() => loadRepositoryData(selectedBranch, true)}
              disabled={isSyncing}
              className="hover:text-teal-400 transition-colors flex items-center gap-1 font-mono cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? "animate-spin text-teal-400" : ""}`} />
              <span>{isSyncing ? "Syncing..." : "Sync Live Data"}</span>
            </button>
          </div>
        </div>

        {fetchError && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{fetchError}</span>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 2. TAB NAVIGATION (All 7 Information Categories)               */}
      {/* ============================================================== */}
      <div className="bg-card rounded-[16px] border border-border p-2 shadow-2xs flex flex-wrap items-center gap-1">
        {[
          { id: "summary", label: "Overview Checklist", icon: ShieldCheck, count: null },
          { id: "branches", label: "Branches", icon: GitBranch, count: branches.length },
          { id: "commits", label: "Commits", icon: GitCommit, count: totalCommitsCount },
          { id: "contributions", label: "Contributions", icon: BarChart3, count: contributors.length || group.members.length },
          { id: "source_code", label: "Source Code", icon: FileCode2, count: fileTree.length > 0 ? fileTree.length : null },
          { id: "pull_requests", label: "Pull Requests", icon: GitPullRequest, count: pullRequests.length },
          { id: "activity", label: "Latest Activity", icon: Activity, count: null },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isActive
                  ? "bg-muted text-accent shadow-xs border border-accent/20"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? "text-accent" : "text-muted-foreground"}`} />
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                    isActive ? "bg-accent/20 text-accent border border-accent/30" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Loader indicator while refreshing live GitHub data */}
      {isLoading && (
        <div className="p-8 text-center bg-card rounded-[16px] border border-border space-y-3">
          <RefreshCw className="w-6 h-6 animate-spin text-teal-400 mx-auto" />
          <p className="text-xs text-muted-foreground font-mono">Fetching real repository telemetry from GitHub API...</p>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 1: SUMMARY SPECIFICATION TABLE                             */}
      {/* ============================================================== */}
      {!isLoading && activeTab === "summary" && (
        <div className="bg-card rounded-[16px] border border-border shadow-2xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <FolderGit2 className="w-5 h-5 text-teal-600" />
                Live GitHub Repository Inspection Overview
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Real-time academic inspection matrix for <strong className="text-foreground">{group.groupName}</strong>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <a
                href={rawRepoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-muted hover:bg-muted text-foreground rounded-xl text-xs font-semibold transition-all"
              >
                <span>Open Directly</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={switchToCodeTab}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-500/10 hover:bg-teal-500/20 text-teal-400 border border-teal-500/30 rounded-xl text-xs font-semibold transition-all cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-teal-400" />
                <span>Browse Code</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-muted border-b border-border text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  <th className="py-3 px-4 font-bold text-foreground w-44">Information</th>
                  <th className="py-3 px-4 font-bold text-foreground">What the lecturer sees</th>
                  <th className="py-3 px-4 font-bold text-foreground text-right w-36">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                {/* 1. Repository */}
                <tr className="hover:bg-muted/40 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-foreground flex items-center gap-2">
                    <FolderGit2 className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>Repository</span>
                  </td>
                  <td className="py-3.5 px-4 text-foreground">
                    <div className="space-y-1">
                      <div className="font-mono font-bold text-foreground text-xs">{repoDetails?.fullName || rawRepoUrl.replace(/^https?:\/\/github\.com\//, "")}</div>
                      <a
                        href={rawRepoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-teal-400 hover:underline font-mono text-[11px] inline-flex items-center gap-1"
                      >
                        {rawRepoUrl} <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <a
                      href={rawRepoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-foreground hover:bg-foreground/90 text-background rounded-[10px] text-xs font-bold transition-all shadow-2xs"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </td>
                </tr>

                {/* 2. Branches */}
                <tr className="hover:bg-muted/40 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-foreground flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>Branches</span>
                  </td>
                  <td className="py-3.5 px-4 text-foreground">
                    <div>
                      <span className="font-bold text-foreground">{branches.length} available branches:</span>{" "}
                      <span className="font-mono text-muted-foreground">
                        {branches.map((b) => b.name).join(", ")}
                      </span>{" "}
                      (Default: <strong className="text-teal-400 font-mono">{repoDetails?.defaultBranch || "main"}</strong>)
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setActiveTab("branches")}
                      className="text-xs font-bold text-teal-400 hover:underline cursor-pointer"
                    >
                      View Branches &rarr;
                    </button>
                  </td>
                </tr>

                {/* 3. Commits */}
                <tr className="hover:bg-muted/40 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-foreground flex items-center gap-2">
                    <GitCommit className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>Commits</span>
                  </td>
                  <td className="py-3.5 px-4 text-foreground">
                    <div>
                      <span className="font-bold text-foreground">{totalCommitsCount} commits</span>.
                      {commits.length > 0 ? (
                        <>
                          {" "}Latest: &ldquo;{commits[0]?.message}&rdquo; by{" "}
                          <strong className="text-foreground">{commits[0]?.author}</strong> (
                          <span className="font-mono text-teal-400 font-bold">{commits[0]?.shortHash}</span>)
                        </>
                      ) : (
                        " Commits synchronized from GitHub."
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setActiveTab("commits")}
                      className="text-xs font-bold text-teal-400 hover:underline cursor-pointer"
                    >
                      View Commits &rarr;
                    </button>
                  </td>
                </tr>

                {/* 4. Contributions */}
                <tr className="hover:bg-muted/40 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-foreground flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>Contributions</span>
                  </td>
                  <td className="py-3.5 px-4 text-foreground">
                    <div>
                      {contributors.length > 0 ? (
                        <span>
                          {contributors.length} active contributors:{" "}
                          {contributors.map((c) => `${c.login} (${c.contributions} commits)`).join(", ")}
                        </span>
                      ) : (
                        <span>
                          {group.members.map((m) => `${m.fullName} (${m.commitsCount} commits)`).join(", ")}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setActiveTab("contributions")}
                      className="text-xs font-bold text-teal-400 hover:underline cursor-pointer"
                    >
                      Breakdown &rarr;
                    </button>
                  </td>
                </tr>

                {/* 5. Source code */}
                <tr className="hover:bg-muted/40 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-foreground flex items-center gap-2">
                    <FileCode2 className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>Source code</span>
                  </td>
                  <td className="py-3.5 px-4 text-foreground">
                    <div>
                      Repository source tree from GitHub ({fileTree.length} items): browsable file tree with live syntax viewer and code inspection.
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={switchToCodeTab}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-accent hover:bg-accent/90 text-background rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer"
                    >
                      <span>Browse Code</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </td>
                </tr>

                {/* 6. Pull requests */}
                <tr className="hover:bg-muted/40 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-foreground flex items-center gap-2">
                    <GitPullRequest className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>Pull requests</span>
                  </td>
                  <td className="py-3.5 px-4 text-foreground">
                    <div>
                      <span className="font-bold text-foreground">{pullRequests.length} pull requests</span> —
                      {pullRequests.length > 0
                        ? " Submitted code revisions, approvals, branch targets, and review status."
                        : " No pull requests currently opened."}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setActiveTab("pull_requests")}
                      className="text-xs font-bold text-teal-400 hover:underline cursor-pointer"
                    >
                      Inspect PRs &rarr;
                    </button>
                  </td>
                </tr>

                {/* 7. Activity */}
                <tr className="hover:bg-muted/40 transition-colors">
                  <td className="py-3.5 px-4 font-bold text-foreground flex items-center gap-2">
                    <Activity className="w-4 h-4 text-teal-600 shrink-0" />
                    <span>Activity</span>
                  </td>
                  <td className="py-3.5 px-4 text-foreground">
                    <div>
                      {activityEvents.length > 0 ? (
                        <span>
                          Latest update: <strong className="text-foreground">{activityEvents[0]?.user}</strong>{" "}
                          {activityEvents[0]?.action} <span className="font-mono">{activityEvents[0]?.target}</span> ({activityEvents[0]?.time})
                        </span>
                      ) : (
                        "Synchronized real-time Git history."
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setActiveTab("activity")}
                      className="text-xs font-bold text-teal-400 hover:underline cursor-pointer"
                    >
                      Activity Log &rarr;
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: BRANCHES                                                */}
      {/* ============================================================== */}
      {!isLoading && activeTab === "branches" && (
        <div className="bg-card rounded-[16px] border border-border shadow-2xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <GitBranch className="w-5 h-5 text-teal-600" />
                Available Branches ({branches.length})
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Inspect available development branches, switch active code views, or open branch trees on GitHub.
              </p>
            </div>

            <a
              href={`${rawRepoUrl}/branches`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-muted hover:bg-muted text-foreground rounded-xl text-xs font-semibold transition-all"
            >
              <span>View Branches on GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {branches.map((b) => {
              const isSelected = selectedBranch === b.name;
              return (
                <div
                  key={b.name}
                  className={`p-5 rounded-[16px] border transition-all flex flex-col justify-between gap-4 ${
                    isSelected
                      ? "border-accent/40 bg-accent/5 shadow-sm"
                      : "border-border bg-card hover:border-border"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <GitBranch className="w-4 h-4 text-teal-400 shrink-0" />
                        <span className="font-mono font-bold text-foreground text-sm truncate">{b.name}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        {b.isDefault && (
                          <span className="text-[10px] font-bold bg-teal-500/20 text-teal-400 px-2 py-0.5 rounded-full border border-teal-500/30">
                            default
                          </span>
                        )}
                        {isSelected && (
                          <span className="text-[10px] font-bold bg-foreground text-background px-2 py-0.5 rounded-full">
                            active
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-3 bg-muted rounded-xl border border-border text-xs space-y-1">
                      <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Latest Commit Hash</div>
                      <div className="pt-1 flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                        <span className="text-teal-400 font-semibold">{b.latestCommitHash}</span>
                        <span>{b.updatedAt || "Active"}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-border">
                    <button
                      type="button"
                      onClick={() => handleBranchChange(b.name)}
                      className="flex-1 py-1.5 px-3 bg-accent hover:bg-accent/90 text-background rounded-xl text-xs font-bold transition-colors text-center cursor-pointer"
                    >
                      Browse Code in {b.name}
                    </button>
                    <a
                      href={`${rawRepoUrl}/tree/${b.name}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 bg-muted hover:bg-muted text-foreground rounded-xl transition-colors shrink-0"
                      title="Open branch on GitHub"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: COMMITS                                                 */}
      {/* ============================================================== */}
      {!isLoading && activeTab === "commits" && (
        <div className="bg-card rounded-[16px] border border-border shadow-2xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <GitCommit className="w-5 h-5 text-teal-600" />
                Real Commit Stream ({commits.length})
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Commit messages, dates, authors, and cryptographic hashes live from {rawRepoUrl}.
              </p>
            </div>

            <a
              href={`${rawRepoUrl}/commits/${selectedBranch}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-muted hover:bg-muted text-foreground rounded-xl text-xs font-semibold transition-all self-start"
            >
              <span>View Full Git Log on GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {commits.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No commits found for branch &ldquo;{selectedBranch}&rdquo;.
            </div>
          ) : (
            <div className="space-y-3">
              {commits.map((c) => (
                <div
                  key={c.hash}
                  className="p-4 rounded-xl border border-border hover:border-accent/40 hover:bg-muted/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-teal-400 text-xs bg-muted px-2 py-0.5 rounded border border-border">
                        {c.shortHash}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-500/10 text-teal-400 border border-teal-500/20 font-mono">
                        {c.branch || selectedBranch}
                      </span>
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-sans">
                        <Clock className="w-3 h-3" />
                        {new Date(c.date).toLocaleString()}
                      </span>
                    </div>

                    <p className="font-bold text-foreground text-sm">{c.message}</p>

                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-sans">
                      <span>Committed by:</span>
                      <strong className="text-foreground font-semibold">{c.author}</strong>
                      {c.authorEmail && <span className="text-muted-foreground font-mono">({c.authorEmail})</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(c.hash);
                      }}
                      className="p-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg text-xs font-mono transition-colors cursor-pointer"
                      title="Copy full SHA"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href={`${rawRepoUrl}/commit/${c.hash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-foreground hover:bg-foreground/90 text-background rounded-[10px] text-xs font-bold transition-all shadow-2xs"
                    >
                      <span>Diff</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 4: CONTRIBUTIONS                                           */}
      {/* ============================================================== */}
      {!isLoading && activeTab === "contributions" && (
        <div className="bg-card rounded-[16px] border border-border shadow-2xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-teal-600" />
                Live Contributors & Commit Breakdown ({contributors.length || group.members.length})
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Evaluation metrics on team collaboration velocity, individual participation, and GitHub commits.
              </p>
            </div>

            <span className="font-mono text-xs font-bold text-teal-400 bg-teal-500/10 px-3 py-1 rounded-full border border-teal-500/20">
              Total Commits: {totalCommitsCount}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {contributors.length > 0 ? (
              contributors.map((contrib, idx) => {
                const total = totalCommitsCount || 1;
                const pct = Math.min(100, Math.round((contrib.contributions / total) * 100));

                // Match with registered group member if available
                const matchedMember = group.members.find(
                  (m) =>
                    m.githubUsername?.toLowerCase() === contrib.login.toLowerCase() ||
                    m.fullName.toLowerCase().includes(contrib.login.toLowerCase())
                );

                return (
                  <div
                    key={contrib.login || idx}
                    className="p-5 rounded-[16px] border border-border bg-card hover:border-accent/40 transition-all space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {contrib.avatarUrl ? (
                          <img
                            src={contrib.avatarUrl}
                            alt={contrib.login}
                            className="w-10 h-10 rounded-xl object-cover border border-border"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl font-bold flex items-center justify-center text-xs bg-muted text-foreground">
                            {contrib.login.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-bold text-foreground text-sm">
                              {matchedMember ? matchedMember.fullName : contrib.login}
                            </h4>
                            {matchedMember?.role === "Team Lead" && <Crown className="w-3.5 h-3.5 text-amber-500" />}
                          </div>
                          <p className="text-xs text-muted-foreground font-mono">@{contrib.login}</p>
                          {matchedMember && (
                            <p className="text-[11px] font-mono text-muted-foreground mt-0.5">
                              ID: <strong className="text-foreground">{matchedMember.studentId}</strong>
                            </p>
                          )}
                        </div>
                      </div>

                      <Badge variant="teal" size="sm">
                        {contrib.contributions} Commits
                      </Badge>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground font-medium">Commit Contribution Velocity</span>
                        <span className="font-mono text-teal-400 font-bold">
                          {contrib.contributions} commits ({pct}%)
                        </span>
                      </div>
                      <div className="w-full bg-muted h-2.5 rounded-full overflow-hidden">
                        <div
                          className="bg-accent h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                      <span>Contributor Profile</span>
                      <a
                        href={contrib.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-teal-400 hover:underline inline-flex items-center gap-1 font-sans font-semibold"
                      >
                        GitHub Profile <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })
            ) : (
              // Fallback to group members list
              group.members.map((member, idx) => {
                const total = totalCommitsCount || 1;
                const pct = Math.min(100, Math.round((member.commitsCount / total) * 100));
                const isLead = member.role === "Team Lead";

                return (
                  <div
                    key={member.email || idx}
                    className="p-5 rounded-[16px] border border-border bg-card hover:border-accent/40 transition-all space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl font-bold flex items-center justify-center text-xs shrink-0 ${
                            isLead ? "bg-accent text-background shadow-2xs" : "bg-muted text-foreground"
                          }`}
                        >
                          {member.fullName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-bold text-foreground text-sm">{member.fullName}</h4>
                            {isLead && <Crown className="w-3.5 h-3.5 text-amber-500" />}
                          </div>
                          <p className="text-xs text-muted-foreground">{member.email}</p>
                          <p className="text-[11px] font-mono text-muted-foreground mt-0.5">
                            ID: <strong className="text-foreground">{member.studentId}</strong>
                            {member.githubUsername && ` • @${member.githubUsername}`}
                          </p>
                        </div>
                      </div>

                      <Badge variant={isLead ? "teal" : "default"} size="sm">
                        {member.role}
                      </Badge>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground font-medium">Commit Contribution Velocity</span>
                        <span className="font-mono text-teal-400 font-bold">
                          {member.commitsCount} commits ({pct}%)
                        </span>
                      </div>
                      <div className="w-full bg-muted h-2.5 rounded-full overflow-hidden">
                        <div
                          className="bg-accent h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                      <span>Department: {member.department || "Computing"}</span>
                      <a
                        href={`${rawRepoUrl}/commits?author=${member.githubUsername || member.fullName.toLowerCase().replace(/\s+/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-teal-400 hover:underline inline-flex items-center gap-1 font-sans font-semibold"
                      >
                        Member commits <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 5: SOURCE CODE (Real file tree and live file viewer)        */}
      {/* ============================================================== */}
      {!isLoading && activeTab === "source_code" && (
        <div className="bg-card rounded-[16px] border border-border shadow-2xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <FileCode2 className="w-5 h-5 text-teal-600" />
                Live Repository Source Code
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Browse repository files, inspection of source code, headers, scripts, and schemas live from GitHub.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">
                Branch: <strong className="text-foreground">{selectedBranch}</strong>
              </span>
              <a
                href={`${rawRepoUrl}/tree/${selectedBranch}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-muted hover:bg-muted text-foreground rounded-xl text-xs font-semibold transition-all"
              >
                <span>Open on GitHub</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {fileTree.length === 0 ? (
            <div className="p-12 text-center text-xs text-muted-foreground space-y-2">
              <FileSearch className="w-8 h-8 text-muted-foreground mx-auto" />
              <p>No browsable files found in branch &ldquo;{selectedBranch}&rdquo; or repository is empty.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
              {/* Left: Real File Tree Explorer */}
              <div className="lg:col-span-1 bg-muted/40 border border-border rounded-[16px] p-4 space-y-3 max-h-[550px] overflow-y-auto">
                <div className="flex items-center justify-between text-xs font-bold text-foreground pb-2 border-b border-border">
                  <span className="flex items-center gap-1.5">
                    <Folder className="w-4 h-4 text-teal-400" />
                    Repository Files
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground">{fileTree.length} items</span>
                </div>

                <div className="space-y-1 text-xs font-mono">
                  {renderFileTreeNodes(fileTree, selectedFile, handleSelectFile)}
                </div>
              </div>

              {/* Right: Code Viewer */}
              <div className="lg:col-span-3 space-y-3">
                <div className="bg-card rounded-[16px] overflow-hidden border border-border shadow-md">
                  {/* File Header Tab */}
                  <div className="px-4 py-2.5 bg-muted/60 border-b border-border flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      <span className="ml-2 font-mono text-foreground font-bold flex items-center gap-1.5 truncate">
                        <Code2 className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                        <span className="truncate">{selectedFile?.path || "Select a file"}</span>
                      </span>
                      {selectedFile && (
                        <span className="text-[10px] font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded shrink-0">
                          {selectedFile.language?.toUpperCase() || "FILE"} • {selectedFile.size || activeFileContent.length || 0} bytes
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-muted hover:bg-muted/80 text-foreground rounded-lg text-xs font-mono transition-colors cursor-pointer"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      {selectedFile && (
                        <a
                          href={`${rawRepoUrl}/blob/${selectedBranch}/${selectedFile.path}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1 hover:text-teal-400 text-muted-foreground transition-colors"
                          title="View file on GitHub"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Code Content */}
                  <div className="p-4 overflow-x-auto max-h-[500px] overflow-y-auto font-mono text-xs text-foreground/90 leading-relaxed bg-background/50">
                    {isLoadingFile ? (
                      <div className="py-16 text-center text-muted-foreground flex items-center justify-center gap-2">
                        <RefreshCw className="w-4 h-4 animate-spin text-teal-400" />
                        <span>Loading file content from GitHub...</span>
                      </div>
                    ) : selectedFile ? (
                      <pre className="grid grid-cols-[auto_1fr] gap-4">
                        <code className="text-muted-foreground/60 select-none text-right pr-3 border-r border-border">
                          {activeFileContent
                            ? activeFileContent.split("\n").map((_, i) => `${i + 1}\n`)
                            : "1\n"}
                        </code>
                        <code>{activeFileContent || "// File is empty"}</code>
                      </pre>
                    ) : (
                      <div className="py-12 text-center text-muted-foreground">
                        Select a file from the explorer tree to view its content.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 6: PULL REQUESTS                                           */}
      {/* ============================================================== */}
      {!isLoading && activeTab === "pull_requests" && (
        <div className="bg-card rounded-[16px] border border-border shadow-2xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <GitPullRequest className="w-5 h-5 text-teal-600" />
                Submitted Pull Requests ({pullRequests.length})
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Review submitted code changes, pull request discussions, and branch merges live from GitHub.
              </p>
            </div>

            <a
              href={`${rawRepoUrl}/pulls`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-muted hover:bg-muted text-foreground rounded-xl text-xs font-semibold transition-all"
            >
              <span>View PRs on GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {pullRequests.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground bg-muted/20 border border-border rounded-xl">
              No pull requests have been submitted to this repository yet.
            </div>
          ) : (
            <div className="space-y-4">
              {pullRequests.map((pr) => (
                <div
                  key={pr.id}
                  className="p-5 rounded-[16px] border border-border hover:border-accent/40 transition-all space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-teal-400 bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20 text-xs">
                          #{pr.number}
                        </span>
                        <h4 className="font-bold text-foreground text-sm">{pr.title}</h4>
                        <Badge
                          variant={pr.status === "merged" ? "teal" : pr.status === "open" ? "warning" : "default"}
                          size="sm"
                        >
                          {pr.status.toUpperCase()}
                        </Badge>
                      </div>

                      <p className="text-xs text-muted-foreground">{pr.description}</p>
                    </div>

                    <a
                      href={pr.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-teal-400 hover:underline shrink-0"
                    >
                      <span>Review on GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground font-mono">
                    <div className="flex items-center gap-3">
                      <span>Author: <strong className="text-foreground">{pr.author}</strong></span>
                      <span>•</span>
                      <span>Branch: <span className="text-teal-400 font-semibold">{pr.sourceBranch}</span> &rarr; {pr.targetBranch}</span>
                      {pr.additions > 0 && <span className="text-emerald-400 font-bold">+{pr.additions}</span>}
                      {pr.deletions > 0 && <span className="text-rose-400 font-bold">-{pr.deletions}</span>}
                    </div>

                    <span className="text-[11px] text-muted-foreground">
                      Updated {new Date(pr.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 7: ACTIVITY                                                */}
      {/* ============================================================== */}
      {!isLoading && activeTab === "activity" && (
        <div className="bg-card rounded-[16px] border border-border shadow-2xs p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Activity className="w-5 h-5 text-teal-600" />
                Latest Repository Updates
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Real-time chronological timeline of commits, PR submissions, and repository updates.
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Real-time Git Updates Live
            </span>
          </div>

          {activityEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No recent git activity recorded.
            </div>
          ) : (
            <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-border">
              {activityEvents.map((act) => (
                <div key={act.id} className="relative group">
                  <div className="absolute -left-6 top-1 w-4 h-4 rounded-full bg-card border-2 border-accent group-hover:scale-125 transition-transform" />
                  <div className="bg-muted/40 hover:bg-muted p-4 rounded-xl border border-border transition-all space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <strong className="text-foreground font-bold">{act.user}</strong>
                        <span className="text-muted-foreground">{act.action}</span>
                        <span className="font-mono font-bold text-teal-400">{act.target}</span>
                      </div>
                      <span className="text-[11px] text-muted-foreground font-mono">{act.time}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{act.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// HELPER: RENDER RECURSIVE FILE TREE NODES
// ----------------------------------------------------------------------------
function renderFileTreeNodes(
  nodes: RepositoryFileNode[],
  selectedFile: RepositoryFileNode | null,
  onSelect: (node: RepositoryFileNode) => void
): React.ReactNode {
  return nodes.map((node) => {
    if (node.type === "dir") {
      return (
        <div key={node.path} className="space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-foreground py-1 px-2 rounded hover:bg-muted/60">
            <Folder className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span className="truncate">{node.name}/</span>
          </div>
          {node.children && node.children.length > 0 && (
            <div className="pl-3 space-y-1 border-l border-border ml-2">
              {renderFileTreeNodes(node.children, selectedFile, onSelect)}
            </div>
          )}
        </div>
      );
    }

    const isSelected = selectedFile?.path === node.path;
    return (
      <button
        key={node.path}
        type="button"
        onClick={() => onSelect(node)}
        className={`w-full text-left py-1.5 px-2 rounded flex items-center gap-1.5 transition-colors cursor-pointer ${
          isSelected
            ? "bg-accent text-background font-bold"
            : "text-foreground hover:bg-muted"
        }`}
      >
        <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
        <span className="truncate">{node.name}</span>
      </button>
    );
  });
}

// Helper to find the first viewable file in a tree
function findFirstFile(nodes: RepositoryFileNode[]): RepositoryFileNode | null {
  for (const n of nodes) {
    if (n.type === "file") return n;
    if (n.children && n.children.length > 0) {
      const found = findFirstFile(n.children);
      if (found) return found;
    }
  }
  return null;
}
