"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { sortGroupsAscending } from "@/lib/utils";
import {
  renderEvaluationMarksPdf,
} from "@/lib/evaluation-pdf-generator";
import {
  buildDeterministicMarksReport,
  MarksPdfProjectInput,
  MarksPdfTargetInput,
  StructuredMarksReport,
} from "@/services/ai/marks-report";
import {
  CheckSquare,
  ChevronRight,
  ChevronDown,
  Download,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Layers,
  FileText,
  FileCode2,
  Folder,
  FolderOpen,
  Search,
  X,
  Clock,
  RotateCcw,
  Trash2,
  GitBranch,
  FolderGit2,
  ExternalLink,
  Play,
  Terminal,
  Cpu,
  User,
  Users,
  ShieldAlert,
} from "lucide-react";
import { useAdminData } from "@/context/AdminDataContext";
import {
  SimilarityIntegrityPanel,
  SimilarityReportData,
} from "@/components/evaluation/SimilarityIntegrityPanel";

// Batches list matching prototype
const BATCHES = ["1.1", "1.2", "2.1", "2.2", "3.1", "3.2", "4.1", "4.2"] as const;

// Official Courses fallback catalogue
const COURSES = [
  { c: "ICT2132", n: "Software Engineering" },
  { c: "ICT2152", n: "Systems Analysis & Design" },
  { c: "ICT2162", n: "Management Information Systems" },
];

interface RequirementItem {
  t: string;
  m: number;
}

interface TargetResult {
  m: number[];
  ev?: string[];
  sum: string;
  modelUsed?: string;
}

interface ProjectFile {
  name: string;
  path: string;
  code: string;
  language?: string;
}

interface TargetRepoCommit {
  hash?: string;
  shortHash?: string;
  message: string;
  author: string;
  date?: string;
  branch?: string;
}

interface GroupTargetData {
  groupId: string;
  targetName: string;
  repoUrl: string;
  branches: [string, number][];
  commits: TargetRepoCommit[];
  members: [string, number][];
  docs: [string, string, boolean][];
  files: ProjectFile[];
  evaluationScore?: number;
}

interface LiveRepoCacheEntry {
  loading: boolean;
  error?: string;
  repoUrl: string;
  defaultBranch: string;
  activeBranch: string;
  branches: [string, number][];
  commits: TargetRepoCommit[];
  members: [string, number][];
  files: ProjectFile[];
  totalCommits: number;
  lastSyncAt?: string;
}

interface EvaluationProject {
  id: string;
  sourceProjectId: string;
  b: string; // batch
  c: string; // course code
  t: string; // title
  description?: string;
  g: number; // 1 = group project, 0 = personal/individual project
  tg: string[]; // targets: group names or student index numbers
  fin: number; // 0 = not finalized (in New evaluation), 1 = finalized (in Past projects)
  targetsData: Record<string, GroupTargetData>;
  reqs: RequirementItem[];
  res: Record<string, TargetResult>;
}

const DEFAULT_REQUIREMENTS: RequirementItem[] = [
  { t: "Functionality", m: 30 },
  { t: "Code quality", m: 20 },
  { t: "ER / database design", m: 20 },
  { t: "Documentation", m: 15 },
  { t: "Requirement coverage", m: 15 },
];

function parseProjectRequirements(raw?: string): RequirementItem[] {
  if (!raw || !raw.trim()) return DEFAULT_REQUIREMENTS;
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const parsed: RequirementItem[] = [];
  for (const line of lines) {
    const cleaned = line.replace(/^\d+[.)]\s*/, "").replace(/^[-*•]\s*/, "").trim();
    if (!cleaned) continue;
    const match = cleaned.match(/^(.*?)\s*\((\d+(?:\.\d+)?)\s*%?\s*(?:marks?)?\)$/i);
    if (match) {
      parsed.push({
        t: match[1].trim() || "Requirement",
        m: Math.max(0, Math.round(Number(match[2]) || 0)),
      });
    } else {
      parsed.push({ t: cleaned, m: 20 });
    }
  }
  return parsed.length > 0 ? parsed : DEFAULT_REQUIREMENTS;
}

function normalizeGitHubHref(repoUrl: string): string {
  const trimmed = (repoUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^github\.com\//i.test(trimmed)) return `https://${trimmed}`;
  return `https://github.com/${trimmed.replace(/^\/+/, "")}`;
}

function formatRepoDisplay(repoUrl: string): string {
  return (repoUrl || "")
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/\.git$/i, "");
}

function flattenRepoFiles(nodes: any[]): ProjectFile[] {
  const result: ProjectFile[] = [];
  const walk = (list: any[]) => {
    for (const node of list || []) {
      if (node.type === "dir" && Array.isArray(node.children)) {
        walk(node.children);
      } else if (node.type === "file") {
        result.push({
          name: node.path || node.name,
          path: node.path || node.name,
          code: node.content || "",
          language: node.language,
        });
      }
    }
  };
  walk(nodes);
  return result;
}

interface IdeTreeNode {
  type: "dir" | "file";
  name: string;
  path: string;
  fileIndex?: number;
  children?: IdeTreeNode[];
}

function buildIdeFileTree(files: ProjectFile[], filterQuery: string): IdeTreeNode[] {
  const q = filterQuery.trim().toLowerCase();
  const root: Record<string, any> = { childrenMap: new Map<string, any>(), files: [] as IdeTreeNode[] };

  files.forEach((file, idx) => {
    const fullPath = (file.path || file.name || "").replace(/^\/+/, "");
    if (!fullPath) return;
    if (q && !fullPath.toLowerCase().includes(q)) return;

    const parts = fullPath.split("/").filter(Boolean);
    let cursor = root;
    let accumPath = "";

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accumPath = accumPath ? `${accumPath}/${part}` : part;
      const isLast = i === parts.length - 1;

      if (isLast) {
        cursor.files.push({
          type: "file",
          name: part,
          path: fullPath,
          fileIndex: idx,
        });
      } else {
        if (!cursor.childrenMap.has(part)) {
          cursor.childrenMap.set(part, {
            name: part,
            path: accumPath,
            childrenMap: new Map<string, any>(),
            files: [] as IdeTreeNode[],
          });
        }
        cursor = cursor.childrenMap.get(part);
      }
    }
  });

  const convert = (node: any): IdeTreeNode[] => {
    const dirs: IdeTreeNode[] = Array.from(node.childrenMap.values())
      .sort((a: any, b: any) => a.name.localeCompare(b.name))
      .map((d: any) => ({
        type: "dir" as const,
        name: d.name,
        path: d.path,
        children: convert(d),
      }));

    const sortedFiles: IdeTreeNode[] = [...node.files].sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    return [...dirs, ...sortedFiles];
  };

  return convert(root);
}

const CODE_FILE_PRIORITY = /\.(c|h|cpp|py|java|ts|tsx|js|jsx|sql|md)$/i;

export default function EvaluationsAndMarksPage() {
  const {
    courses: adminCourses,
    projects: adminProjects,
    groups: adminGroups,
    studentAssignments,
    evaluations: adminEvaluations,
    activeRole,
    saveEvaluation,
    finalizeProjectEvaluations,
    showToast,
  } = useAdminData();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Navigation and Filter State
  const [tab, setTab] = useState<"new" | "fin">("new");
  const [selectedBatch, setSelectedBatch] = useState<string | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);
  const [isFinalizeView, setIsFinalizeView] = useState<boolean>(false);
  const [isFinalizing, setIsFinalizing] = useState<boolean>(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [pdfGeneratingTarget, setPdfGeneratingTarget] = useState<string | null>(null);

  // File Code Inspector & Live GitHub Cache State
  const [activeFileIndex, setActiveFileIndex] = useState<number>(0);
  const [loadingFilePath, setLoadingFilePath] = useState<string | null>(null);
  const [liveRepoCache, setLiveRepoCache] = useState<Record<string, LiveRepoCacheEntry>>({});
  const [fileTreeWidth, setFileTreeWidth] = useState<number>(300);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [fileFilterQuery, setFileFilterQuery] = useState<string>("");
  const isResizingTreeRef = React.useRef<boolean>(false);
  const workspaceContainerRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isResizingTreeRef.current || !workspaceContainerRef.current) return;
      const rect = workspaceContainerRef.current.getBoundingClientRect();
      const maxWidth = Math.max(240, Math.min(620, rect.width - 240));
      const nextWidth = Math.max(180, Math.min(maxWidth, e.clientX - rect.left));
      setFileTreeWidth(Math.round(nextWidth));
    };
    const handlePointerUp = () => {
      if (isResizingTreeRef.current) {
        isResizingTreeRef.current = false;
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
      }
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  // AI Auto-Detect & Concurrent Local Docker Runner State (keyed per projectId::targetName)
  interface TargetRunnerState {
    isRunnerActive: boolean;
    detectedLanguage: string | null;
    terminalOutput: string;
    activeContainerId: string | null;
    livePreviewUrl: string | null;
    livePreviewMode: "gui" | "web" | "cli" | null;
  }

  const [runnerStates, setRunnerStates] = useState<Record<string, TargetRunnerState>>({});
  const runnerStatesRef = React.useRef<Record<string, TargetRunnerState>>({});
  const [isBatchRunningDocker, setIsBatchRunningDocker] = useState<boolean>(false);
  const [dockerBatchProgress, setDockerBatchProgress] = useState<{
    started: number;
    completed: number;
    total: number;
  } | null>(null);
  const dockerBatchCancelRef = React.useRef<boolean>(false);

  const [dockerStatus, setDockerStatus] = useState<{
    online: boolean;
    serverVersion?: string;
    imageReady?: boolean;
    message: string;
  } | null>(null);

  const getRunnerKey = (pid?: string | null, tgt?: string | null) =>
    pid && tgt ? `${pid}::${tgt}` : "";

  const updateRunnerState = (key: string, patch: Partial<TargetRunnerState>) => {
    if (!key) return;
    setRunnerStates((prev) => {
      const existing: TargetRunnerState = prev[key] || {
        isRunnerActive: false,
        detectedLanguage: null,
        terminalOutput: "$ \n",
        activeContainerId: null,
        livePreviewUrl: null,
        livePreviewMode: null,
      };
      const next = { ...prev, [key]: { ...existing, ...patch } };
      runnerStatesRef.current = next;
      return next;
    });
  };

  const checkDockerOnline = async () => {
    try {
      const res = await fetch("/api/docker/status", { cache: "no-store" });
      const data = await res.json();
      setDockerStatus(data);
      return data;
    } catch {
      const offline = {
        online: false,
        imageReady: false,
        message: "Local Docker is currently offline. Please open Docker Desktop to run projects.",
      };
      setDockerStatus(offline);
      return offline;
    }
  };

  const stopTargetContainer = async (targetKey: string, explicitContainerId?: string | null) => {
    const cid = explicitContainerId ?? runnerStatesRef.current[targetKey]?.activeContainerId;
    if (!cid) return;
    updateRunnerState(targetKey, {
      activeContainerId: null,
      livePreviewUrl: null,
      livePreviewMode: null,
    });
    try {
      await fetch("/api/docker/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ containerId: cid }),
      });
    } catch {
      // ignore stop failure
    }
  };

  const stopAllDockerContainers = async () => {
    dockerBatchCancelRef.current = true;
    setRunnerStates((prev) => {
      const next: Record<string, TargetRunnerState> = {};
      for (const [k, v] of Object.entries(prev)) {
        next[k] = {
          ...v,
          activeContainerId: null,
          livePreviewUrl: null,
          livePreviewMode: null,
        };
      }
      runnerStatesRef.current = next;
      return next;
    });
    try {
      await fetch("/api/docker/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stopAll: true }),
      });
    } catch {
      // ignore stop failure
    }
  };

  useEffect(() => {
    return () => {
      const hasAnyRunning = Object.values(runnerStatesRef.current).some((s) => Boolean(s.activeContainerId));
      if (hasAnyRunning) {
        fetch("/api/docker/stop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stopAll: true }),
          keepalive: true,
        }).catch(() => {});
      }
    };
  }, []);

  // AI Evaluation Loading & Error State
  const [isLoadingAi, setIsLoadingAi] = useState<boolean>(false);
  const [evalLoadingStep, setEvalLoadingStep] = useState<string>("");
  const [aiEvalError, setAiEvalError] = useState<string | null>(null);
  const [isBatchEvaluating, setIsBatchEvaluating] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<{
    currentTarget: string;
    completed: number;
    total: number;
    succeeded: number;
    failed: number;
  } | null>(null);
  const batchCancelRef = React.useRef<boolean>(false);

  // Cross-Group Similarity & AI Integrity Check State
  const [similarityReports, setSimilarityReports] = useState<Record<string, SimilarityReportData>>({});
  const [isCheckingSimilarity, setIsCheckingSimilarity] = useState<boolean>(false);
  const [similarityError, setSimilarityError] = useState<string | null>(null);

  // Projects State
  const [projectsList, setProjectsList] = useState<EvaluationProject[]>([]);

  // Synchronize real database projects, groups, student assignments, and saved evaluations
  React.useEffect(() => {
    if (!adminProjects || adminProjects.length === 0) {
      setProjectsList([]);
      return;
    }

    setProjectsList((prevList) => {
      const prevMap = new Map(prevList.map((p) => [p.id, p]));

      return adminProjects.map((p) => {
        const prevProj = prevMap.get(p.id);
        const isGroupProj = !(p.type === "Individual Project" || p.projectType === "individual");
        const projGroups = sortGroupsAscending(adminGroups.filter((g) => g.projectId === p.id));
        const projAssignments = !isGroupProj
          ? studentAssignments.filter((a) => a.projectId === p.id)
          : [];

        const targetsData: Record<string, GroupTargetData> = {};
        const targetNames: string[] = [];

        if (isGroupProj) {
          projGroups.forEach((g) => {
            const tName = g.groupName || `Group ${g.groupNumber}`;
            targetNames.push(tName);
            const delivs = g.deliverables || [];
            const hasProposal =
              delivs.some((d) => d.type === "proposal") ||
              g.proposalStatus === "submitted" ||
              g.proposalStatus === "approved";
            const hasEr = delivs.some((d) => d.type === "er_diagram");
            const hasReport = delivs.some((d) => d.type === "final_report");

            targetsData[tName] = {
              groupId: g.id,
              targetName: tName,
              repoUrl: g.repoUrl || "",
              branches:
                Array.isArray(g.branches) && g.branches.length > 0
                  ? g.branches.map((b) => [b.name, b.commitCount || g.totalCommits || 0])
                  : g.repoUrl
                  ? [[g.defaultBranch || "main", g.totalCommits || 0]]
                  : [],
              commits: (g.commits || []).map((c) => ({
                hash: c.hash,
                shortHash: c.shortHash,
                message: c.message,
                author: c.author,
                date: c.date,
                branch: c.branch,
              })),
              members: (g.members || []).map((m) => [
                m.studentId ? `${m.fullName} (${m.studentId})` : m.fullName,
                m.commitsCount || 0,
              ]),
              docs: [
                ["GitHub Repository", "REPO", Boolean(g.repoUrl)],
                ["Project proposal", "PDF", hasProposal],
                ["ER diagram", "PDF", hasEr],
                ["Final report", "PDF", hasReport],
              ],
              files: [],
              evaluationScore: g.evaluationScore,
            };
          });
        } else {
          if (projAssignments.length > 0) {
            projAssignments.forEach((a) => {
              const tName = `${a.studentName} (${a.studentId})`;
              targetNames.push(tName);
              const matchingMirrorGroup = projGroups.find(
                (g) => g.workspaceId === a.workspaceId || g.id === a.id
              );
              const repoUrl = a.repoUrl || matchingMirrorGroup?.repoUrl || "";
              const delivs = matchingMirrorGroup?.deliverables || [];
              targetsData[tName] = {
                groupId: matchingMirrorGroup?.id || a.id,
                targetName: tName,
                repoUrl,
                branches: repoUrl
                  ? [[a.defaultBranch || matchingMirrorGroup?.defaultBranch || "main", a.totalCommits || 0]]
                  : [],
                commits: [],
                members: [[tName, a.totalCommits || 0]],
                docs: [
                  ["GitHub Repository", "REPO", Boolean(repoUrl)],
                  [
                    "Project proposal",
                    "PDF",
                    delivs.some((d) => d.type === "proposal") || a.proposalStatus === "submitted",
                  ],
                  ["ER diagram", "PDF", delivs.some((d) => d.type === "er_diagram")],
                  ["Final report", "PDF", delivs.some((d) => d.type === "final_report")],
                ],
                files: [],
                evaluationScore: a.evaluationScore ?? matchingMirrorGroup?.evaluationScore,
              };
            });
          } else {
            projGroups.forEach((g) => {
              const tName = g.groupName || `Student ${g.groupNumber}`;
              targetNames.push(tName);
              targetsData[tName] = {
                groupId: g.id,
                targetName: tName,
                repoUrl: g.repoUrl || "",
                branches: g.repoUrl ? [[g.defaultBranch || "main", g.totalCommits || 0]] : [],
                commits: [],
                members: (g.members || []).map((m) => [m.fullName, m.commitsCount || 0]),
                docs: [["GitHub Repository", "REPO", Boolean(g.repoUrl)]],
                files: [],
                evaluationScore: g.evaluationScore,
              };
            });
          }
        }

        const parsedReqs = parseProjectRequirements(p.requirementsContent || p.requirements);
        const activeReqs = parsedReqs;

        // Hydrate saved evaluations if not yet in prevProj.res
        const mergedRes: Record<string, TargetResult> = { ...(prevProj?.res || {}) };
        let publishedTargetsCount = 0;

        for (const tName of targetNames) {
          const tMeta = targetsData[tName];
          const savedEval = adminEvaluations?.find(
            (ev) => ev.projectId === p.id && ev.groupId === tMeta.groupId
          );
          const matchingGroup = projGroups.find((g) => g.id === tMeta.groupId);
          const matchingAssignment = !isGroupProj
            ? projAssignments.find(
                (a) => a.id === tMeta.groupId || a.workspaceId === matchingGroup?.workspaceId
              )
            : undefined;

          const isTargetPublished =
            savedEval?.status === "published" ||
            matchingGroup?.evaluationStatus === "published" ||
            matchingAssignment?.evaluationStatus === "published" ||
            (matchingAssignment?.status === "completed" && matchingAssignment?.evaluationScore != null);

          if (isTargetPublished) {
            publishedTargetsCount += 1;
          }

          if (!mergedRes[tName]) {
            if (savedEval && savedEval.criterionScores && savedEval.criterionScores.length > 0) {
              mergedRes[tName] = {
                m: activeReqs.map((r, i) => {
                  const crit =
                    savedEval.criterionScores?.find(
                      (c) => (c.criterionName || "").toLowerCase() === r.t.toLowerCase()
                    ) || savedEval.criterionScores?.[i];
                  return crit ? crit.finalScore ?? crit.aiScore ?? 0 : 0;
                }),
                ev: activeReqs.map((r, i) => {
                  const crit =
                    savedEval.criterionScores?.find(
                      (c) => (c.criterionName || "").toLowerCase() === r.t.toLowerCase()
                    ) || savedEval.criterionScores?.[i];
                  return crit?.explanation || "";
                }),
                sum: savedEval.lecturerComments || savedEval.summary || "",
                modelUsed: savedEval.aiModel,
              };
            } else if (tMeta.evaluationScore != null && isTargetPublished) {
              const totalMax = activeReqs.reduce((s, r) => s + (Number(r.m) || 0), 0) || 100;
              const ratio = totalMax > 0 ? Number(tMeta.evaluationScore) / totalMax : 0;
              let allocated = 0;
              const distributed = activeReqs.map((r, idx) => {
                if (idx === activeReqs.length - 1) {
                  return Math.max(0, Math.min(r.m, Math.round(Number(tMeta.evaluationScore) - allocated)));
                }
                const part = Math.max(0, Math.min(r.m, Math.round(r.m * ratio)));
                allocated += part;
                return part;
              });
              mergedRes[tName] = {
                m: distributed,
                ev: activeReqs.map(() => "Finalized evaluation marks stored in database."),
                sum: savedEval?.lecturerComments || savedEval?.summary || "Finalized evaluation.",
              };
            }
          }
        }

        const allTargetsPublished = targetNames.length > 0 && publishedTargetsCount === targetNames.length;
        const allTargetsEvaluated = targetNames.length > 0 && targetNames.every((t) => Boolean(mergedRes[t]));
        const isDbFinalized =
          allTargetsPublished ||
          (p.status as string) === "Completed" ||
          (p.status as string) === "Evaluated" ||
          (Boolean(p.isPast) && (targetNames.length === 0 || allTargetsEvaluated));

        return {
          id: p.id,
          sourceProjectId: p.id,
          b: (p.academicYear || 1) + "." + (p.semester || 1),
          c: p.courseCode,
          t: p.title,
          description: p.description,
          g: isGroupProj ? 1 : 0,
          tg: targetNames.length > 0 ? targetNames : ["Group 1"],
          fin: isDbFinalized ? 1 : prevProj?.fin ?? 0,
          targetsData,
          reqs: activeReqs,
          res: mergedRes,
        };
      });
    });
  }, [adminProjects, adminGroups, studentAssignments, adminEvaluations]);

  const [toastMessage, setToastMessage] = useState<string>("");

  // Active Project & Active Target Helpers
  const currentProject = useMemo(() => {
    return projectsList.find((p) => p.id === selectedProjectId) || null;
  }, [projectsList, selectedProjectId]);

  const currentTargetData = useMemo(() => {
    if (!currentProject || !selectedTarget) return null;
    return currentProject.targetsData[selectedTarget] || null;
  }, [currentProject, selectedTarget]);

  const activeRepoCacheKey =
    currentTargetData && currentTargetData.repoUrl
      ? `${currentTargetData.groupId}::${currentTargetData.repoUrl}`
      : "";

  const activeLiveRepo = activeRepoCacheKey ? liveRepoCache[activeRepoCacheKey] : undefined;

  const displayedFiles: ProjectFile[] = useMemo(() => {
    if (activeLiveRepo?.files && activeLiveRepo.files.length > 0) {
      return activeLiveRepo.files;
    }
    return currentTargetData?.files || [];
  }, [activeLiveRepo, currentTargetData]);

  const displayedBranches: [string, number][] = useMemo(() => {
    if (activeLiveRepo?.branches && activeLiveRepo.branches.length > 0) {
      return activeLiveRepo.branches;
    }
    return currentTargetData?.branches || [];
  }, [activeLiveRepo, currentTargetData]);

  const displayedCommits: TargetRepoCommit[] = useMemo(() => {
    if (activeLiveRepo?.commits && activeLiveRepo.commits.length > 0) {
      return activeLiveRepo.commits;
    }
    return currentTargetData?.commits || [];
  }, [activeLiveRepo, currentTargetData]);

  const displayedMembers: [string, number][] = useMemo(() => {
    if (activeLiveRepo?.members && activeLiveRepo.members.length > 0) {
      return activeLiveRepo.members;
    }
    return currentTargetData?.members || [];
  }, [activeLiveRepo, currentTargetData]);

  // Fetch single file content from GitHub API and cache it
  const fetchFileCodeForTarget = async (
    cacheKey: string,
    repoUrl: string,
    filePath: string,
    branch?: string
  ): Promise<string> => {
    try {
      setLoadingFilePath(filePath);
      const url = `/api/github/repository?repoUrl=${encodeURIComponent(repoUrl)}&path=${encodeURIComponent(
        filePath
      )}${branch ? `&branch=${encodeURIComponent(branch)}` : ""}`;
      const res = await fetch(url);
      const json = await res.json();
      const content = json?.success ? String(json.content || "") : `// Unable to load ${filePath}: ${json?.error || "Unknown error"}`;
      setLiveRepoCache((prev) => {
        const entry = prev[cacheKey];
        if (!entry) return prev;
        return {
          ...prev,
          [cacheKey]: {
            ...entry,
            files: entry.files.map((f) =>
              f.path === filePath ? { ...f, code: content, language: json?.language || f.language } : f
            ),
          },
        };
      });
      return content;
    } catch (err: any) {
      return `// Failed to fetch ${filePath}: ${err?.message || "Network error"}`;
    } finally {
      setLoadingFilePath((cur) => (cur === filePath ? null : cur));
    }
  };

  // Fetch full repository tree, branches, commits & contributors when a target is opened
  const loadTargetRepository = async (
    groupId: string,
    repoUrl: string,
    branchOverride?: string,
    forceRefresh = false
  ): Promise<LiveRepoCacheEntry | null> => {
    if (!repoUrl) return null;
    const cacheKey = `${groupId}::${repoUrl}`;
    const existing = liveRepoCache[cacheKey];
    if (!forceRefresh && !branchOverride && existing && (existing.loading || existing.files.length > 0)) {
      return existing;
    }

    setLiveRepoCache((prev) => ({
      ...prev,
      [cacheKey]: {
        loading: true,
        repoUrl,
        defaultBranch: existing?.defaultBranch || "main",
        activeBranch: branchOverride || existing?.activeBranch || "main",
        branches: existing?.branches || [],
        commits: existing?.commits || [],
        members: existing?.members || [],
        files: existing?.files || [],
        totalCommits: existing?.totalCommits || 0,
      },
    }));

    try {
      const apiUrl = `/api/github/repository?repoUrl=${encodeURIComponent(repoUrl)}${
        branchOverride ? `&branch=${encodeURIComponent(branchOverride)}` : ""
      }`;
      const res = await fetch(apiUrl, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json?.success || !json?.data) {
        throw new Error(json?.error || "Failed to fetch repository details from GitHub.");
      }

      const data = json.data;
      const defaultBranch = data.repository?.defaultBranch || "main";
      const activeBranch = branchOverride || defaultBranch;
      const branches: [string, number][] = (data.branches || []).map((b: any) => [
        b.name,
        b.commitCount ?? 0,
      ]);
      const commits: TargetRepoCommit[] = (data.commits || []).map((c: any) => ({
        hash: c.hash,
        shortHash: c.shortHash,
        message: c.message,
        author: c.author,
        date: c.date,
        branch: c.branch || activeBranch,
      }));
      const flatFiles = flattenRepoFiles(data.files || []).sort((a, b) => {
        const aCode = CODE_FILE_PRIORITY.test(a.name) ? 0 : 1;
        const bCode = CODE_FILE_PRIORITY.test(b.name) ? 0 : 1;
        if (aCode !== bCode) return aCode - bCode;
        return a.name.localeCompare(b.name);
      });

      const liveContributors: [string, number][] =
        Array.isArray(data.contributors) && data.contributors.length > 0
          ? data.contributors.map((c: any) => [c.name || c.login, c.contributions || 0])
          : [];

      const nextEntry: LiveRepoCacheEntry = {
        loading: false,
        repoUrl,
        defaultBranch,
        activeBranch,
        branches,
        commits,
        members: liveContributors,
        files: flatFiles,
        totalCommits: data.totalCommits || commits.length || 0,
        lastSyncAt: new Date().toISOString(),
      };

      setLiveRepoCache((prev) => ({
        ...prev,
        [cacheKey]: nextEntry,
      }));

      // Automatically prefetch the primary source file & warm Docker repo cache in the background
      const firstCodeFile = flatFiles.find((f) => CODE_FILE_PRIORITY.test(f.name)) || flatFiles[0];
      if (firstCodeFile) {
        setActiveFileIndex(flatFiles.indexOf(firstCodeFile));
        if (!firstCodeFile.code) {
          fetchFileCodeForTarget(cacheKey, repoUrl, firstCodeFile.path, activeBranch);
        }
      }
      fetch("/api/docker/prefetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoUrl,
          branch: activeBranch,
          commitSha: commits[0]?.hash,
        }),
      }).catch(() => {});
      return nextEntry;
    } catch (err: any) {
      setLiveRepoCache((prev) => ({
        ...prev,
        [cacheKey]: {
          loading: false,
          error: err?.message || "Could not load GitHub repository.",
          repoUrl,
          defaultBranch: "main",
          activeBranch: branchOverride || "main",
          branches: existing?.branches || [],
          commits: existing?.commits || [],
          members: existing?.members || [],
          files: existing?.files || [],
          totalCommits: existing?.totalCommits || 0,
        },
      }));
      return null;
    }
  };

  // Auto-load GitHub data whenever a group/student detail page opens
  useEffect(() => {
    if (currentTargetData?.repoUrl) {
      loadTargetRepository(currentTargetData.groupId, currentTargetData.repoUrl);
    }
    setAiEvalError(null);
  }, [currentTargetData?.groupId, currentTargetData?.repoUrl]);

  // Auto-load selected file code & auto-expand parent folders when lecturer selects a file
  useEffect(() => {
    const selectedFile = displayedFiles[activeFileIndex];
    if (selectedFile) {
      const parts = (selectedFile.path || selectedFile.name || "").split("/").filter(Boolean);
      if (parts.length > 1) {
        setExpandedFolders((prev) => {
          const next = { ...prev };
          let changed = false;
          let acc = "";
          for (let i = 0; i < parts.length - 1; i++) {
            acc = acc ? `${acc}/${parts[i]}` : parts[i];
            if (next[acc] === undefined) {
              next[acc] = true;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    }

    if (
      selectedFile &&
      !selectedFile.code &&
      activeRepoCacheKey &&
      currentTargetData?.repoUrl &&
      loadingFilePath !== selectedFile.path
    ) {
      fetchFileCodeForTarget(
        activeRepoCacheKey,
        currentTargetData.repoUrl,
        selectedFile.path,
        activeLiveRepo?.activeBranch
      );
    }
  }, [activeFileIndex, displayedFiles, activeRepoCacheKey]);

  const ideTreeNodes = useMemo(
    () => buildIdeFileTree(displayedFiles, fileFilterQuery),
    [displayedFiles, fileFilterQuery]
  );

  // Auto-expand top-level folders when a repository's file list first loads
  useEffect(() => {
    if (displayedFiles.length === 0) return;
    setExpandedFolders((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const initial: Record<string, boolean> = {};
      displayedFiles.forEach((f) => {
        const firstSlash = (f.path || f.name).indexOf("/");
        if (firstSlash > 0) {
          initial[(f.path || f.name).slice(0, firstSlash)] = true;
        }
      });
      return initial;
    });
  }, [displayedFiles]);

  const toggleFolderNode = (dirPath: string) => {
    setExpandedFolders((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const setAllFoldersExpanded = (expand: boolean) => {
    if (!expand) {
      setExpandedFolders({});
      return;
    }
    const allDirs: Record<string, boolean> = {};
    displayedFiles.forEach((f) => {
      const parts = (f.path || f.name).split("/").filter(Boolean);
      let acc = "";
      for (let i = 0; i < parts.length - 1; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        allDirs[acc] = true;
      }
    });
    setExpandedFolders(allDirs);
  };

  const renderIdeTreeNodes = (nodes: IdeTreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      if (node.type === "dir") {
        const isExpanded = Boolean(fileFilterQuery.trim()) || Boolean(expandedFolders[node.path]);
        return (
          <div key={`dir-${node.path}`}>
            <div
              title={node.path}
              onClick={() => toggleFolderNode(node.path)}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              className="flex items-center gap-1.5 py-1 pr-2 rounded-md cursor-pointer whitespace-nowrap w-max min-w-full text-slate-300 hover:bg-muted/60 hover:text-foreground transition-colors select-none"
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              )}
              {isExpanded ? (
                <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-amber-400/90 shrink-0" />
              )}
              <span className="font-medium">{node.name}</span>
            </div>
            {isExpanded && node.children && node.children.length > 0 && (
              <div>{renderIdeTreeNodes(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      const isActive = activeFileIndex === node.fileIndex;
      const isCodeFile = CODE_FILE_PRIORITY.test(node.name);
      return (
        <div
          key={`file-${node.path}`}
          title={node.path}
          onClick={() => node.fileIndex !== undefined && setActiveFileIndex(node.fileIndex)}
          style={{ paddingLeft: `${22 + depth * 14}px` }}
          className={`flex items-center gap-1.5 py-1 pr-2 rounded-md cursor-pointer whitespace-nowrap w-max min-w-full transition-colors ${
            isActive
              ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          }`}
        >
          {isCodeFile ? (
            <FileCode2
              className={`w-3.5 h-3.5 shrink-0 ${
                isActive ? "text-[var(--accent)]" : "text-teal-400/80"
              }`}
            />
          ) : (
            <FileText className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
          )}
          <span>{node.name}</span>
        </div>
      );
    });
  };

  // Projects filtered by current tab (new = unfinished, fin = finalized)
  const activeTabProjects = useMemo(() => {
    return projectsList.filter((p) => p.fin === (tab === "fin" ? 1 : 0));
  }, [projectsList, tab]);

  // Navigation Reset Helper
  const navigateTo = (params: {
    tab?: "new" | "fin";
    b?: string | null;
    c?: string | null;
    pid?: string | null;
    tgt?: string | null;
    fin?: boolean;
    toast?: string;
  }) => {
    if (params.tab !== undefined) setTab(params.tab);
    if (params.b !== undefined) setSelectedBatch(params.b);
    if (params.c !== undefined) setSelectedCourse(params.c);
    if (params.pid !== undefined) setSelectedProjectId(params.pid);
    if (params.tgt !== undefined) setSelectedTarget(params.tgt);
    if (params.fin !== undefined) setIsFinalizeView(params.fin);
    if (params.toast !== undefined) setToastMessage(params.toast);
    setActiveFileIndex(0);
    setExpandedFolders({});
    setFileFilterQuery("");
    // Keep concurrent Docker containers & logs alive while switching between groups
    setAiEvalError(null);
  };

  const currentRunnerKey = getRunnerKey(selectedProjectId, selectedTarget);
  const currentRunner = currentRunnerKey ? runnerStates[currentRunnerKey] : undefined;
  const isRunnerActive = currentRunner?.isRunnerActive ?? false;
  const detectedLanguage = currentRunner?.detectedLanguage ?? null;
  const terminalOutput = currentRunner?.terminalOutput ?? "$ \n";
  const activeContainerId = currentRunner?.activeContainerId ?? null;
  const livePreviewUrl = currentRunner?.livePreviewUrl ?? null;
  const livePreviewMode = currentRunner?.livePreviewMode ?? null;

  useEffect(() => {
    if (selectedTarget || selectedProjectId) {
      checkDockerOnline();
    }
  }, [selectedTarget, selectedProjectId]);

  // Target Total Calculation Helper
  const calculateTotalMarks = (res?: TargetResult | null): number => {
    if (!res || !res.m) return 0;
    return res.m.reduce((a, x) => a + (Number(x) || 0), 0);
  };

  // Count Evaluated Targets in a Project
  const countEvaluatedTargets = (p: EvaluationProject): number => {
    return p.tg.filter((t) => p.res[t]).length;
  };

  // --------------------------------------------------------------------------
  // GEMINI AI AUTO-DETECT + CONCURRENT LOCAL DOCKER SANDBOX RUNNER (CLI / GUI / WEB)
  // --------------------------------------------------------------------------
  const runDockerForTarget = async (
    proj: EvaluationProject,
    targetName: string,
    opts?: {
      prefetchedStatus?: { online: boolean; serverVersion?: string; imageReady?: boolean };
      prefetchedBranch?: string;
      prefetchedCommitSha?: string;
      prefetchedFiles?: { name: string; content: string }[];
    }
  ) => {
    const key = getRunnerKey(proj.id, targetName);
    const targetData = proj.targetsData[targetName];
    if (!targetData) return;

    const fallbackFiles = opts?.prefetchedFiles || [];
    if (!targetData.repoUrl && fallbackFiles.length === 0) {
      updateRunnerState(key, {
        terminalOutput: "$ No GitHub repository has been submitted by this student/group yet.\n",
      });
      return;
    }

    const previousContainerId = runnerStatesRef.current[key]?.activeContainerId || null;

    updateRunnerState(key, {
      isRunnerActive: true,
      livePreviewUrl: null,
      livePreviewMode: null,
      terminalOutput: "$ Starting fast Docker sandbox run...\n",
    });

    const statusCheck =
      opts?.prefetchedStatus ||
      (dockerStatus?.online ? dockerStatus : await checkDockerOnline());
    if (!statusCheck?.online) {
      const offlineMsg =
        "Local Docker is currently offline. Please open Docker Desktop on your PC and try again.";
      updateRunnerState(key, {
        isRunnerActive: false,
        terminalOutput: `$ [DOCKER OFFLINE]\n${offlineMsg}\n`,
      });
      showToast("Local Docker is currently offline", "error");
      return;
    }

    updateRunnerState(key, {
      terminalOutput:
        `$ [Docker Desktop v${statusCheck.serverVersion || "local"}] Online.\n` +
        `$ Downloading repository & fast-detecting entrypoint for ${targetName}...\n` +
        (statusCheck.imageReady ? "" : `$ Building local runner image v2.0 (first-time setup)...\n`),
    });

    try {
      const res = await fetch("/api/docker/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoUrl: targetData.repoUrl || undefined,
          branch: opts?.prefetchedBranch,
          commitSha: opts?.prefetchedCommitSha,
          previousContainerId,
          files: !targetData.repoUrl ? fallbackFiles : undefined,
        }),
      });

      const data = await res.json();

      if (data.dockerOffline || res.status === 503) {
        setDockerStatus({
          online: false,
          imageReady: false,
          message: "Local Docker is currently offline. Please open Docker Desktop to run projects.",
        });
        updateRunnerState(key, {
          isRunnerActive: false,
          terminalOutput: "$ [DOCKER OFFLINE]\nLocal Docker is currently offline. Please open Docker Desktop on your PC.\n",
        });
        showToast("Local Docker is currently offline", "error");
        return;
      }

      const plan = data.plan;
      const modeBadge = plan?.runtimeMode ? ` (${String(plan.runtimeMode).toUpperCase()})` : "";
      const langLabel = plan ? `${String(plan.language || "Detected").toUpperCase()}${modeBadge}` : null;

      let output =
        `$ [Docker Sandbox]: v${statusCheck.serverVersion || "local"}\n` +
        (plan
          ? `$ [Entrypoint]: ${plan.entrypoint} (root: ${plan.sourceRoot}, mode: ${plan.runtimeMode}${
              plan.needsDatabase ? ", DB: MariaDB" : ""
            })\n` + `$ [Reason]: ${plan.reason}\n`
          : "") +
        (data.command ? `$ ${data.command}\n\n` : "\n");

      if (data.status === "build_timeout") {
        output += `[BUILD TIMEOUT]\n${[data.stdout, data.stderr || data.error].filter(Boolean).join("\n") || "Build exceeded time limit inside container."}\n`;
        updateRunnerState(key, {
          detectedLanguage: langLabel,
          activeContainerId: null,
          terminalOutput: output,
        });
      } else if (data.status === "compilation_error") {
        output += `[COMPILATION ERROR]\n${[data.stdout, data.stderr || data.error].filter(Boolean).join("\n") || "Compilation failed."}\n`;
        updateRunnerState(key, {
          detectedLanguage: langLabel,
          activeContainerId: null,
          terminalOutput: output,
        });
      } else if (!res.ok || !data.success) {
        output += `[EXECUTION ERROR]\n${data.error || data.stderr || "Execution failed inside Docker."}\n`;
        if (data.stdout) output += `\n[STDOUT]\n${data.stdout}\n`;
        updateRunnerState(key, {
          detectedLanguage: langLabel,
          activeContainerId: null,
          terminalOutput: output,
        });
      } else if (data.mode === "gui" || data.mode === "web") {
        output +=
          data.mode === "gui"
            ? `[GUI LIVE IN CHROME] Rendering interactive desktop window via noVNC (${data.previewUrl}) in ${data.executionTimeSeconds || "0.00"}s.\n`
            : `[WEB APP LIVE] Running server inside Docker (${data.previewUrl}) in ${data.executionTimeSeconds || "0.00"}s.\n`;
        if (data.stdout) output += `\n${data.stdout}\n`;
        if (data.stderr) output += `\n[STDERR]\n${data.stderr}\n`;
        updateRunnerState(key, {
          detectedLanguage: langLabel,
          activeContainerId: data.containerId || null,
          livePreviewUrl: data.previewUrl || null,
          livePreviewMode: data.mode,
          terminalOutput: output,
        });
      } else {
        if (data.stdout) {
          output += data.stdout;
          if (!data.stdout.endsWith("\n")) output += "\n";
        }
        if (data.stderr) {
          output += `[STDERR]\n${data.stderr}\n`;
        }
        output += `\n[Container exited with status ${data.exitCode ?? 0} in ${
          data.executionTimeSeconds || "0.00"
        }s]`;
        updateRunnerState(key, {
          detectedLanguage: langLabel,
          activeContainerId: null,
          terminalOutput: output,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Docker execution failure occurred.";
      updateRunnerState(key, {
        terminalOutput: `$ [DOCKER RUN ERROR]\n${msg}\n`,
      });
    } finally {
      updateRunnerState(key, { isRunnerActive: false });
    }
  };

  const runProjectWithAiAutoDetect = async () => {
    if (!currentProject || !selectedTarget || !currentTargetData) return;
    await runDockerForTarget(currentProject, selectedTarget, {
      prefetchedBranch: activeLiveRepo?.activeBranch || activeLiveRepo?.defaultBranch,
      prefetchedCommitSha: activeLiveRepo?.commits?.[0]?.hash,
      prefetchedFiles: !currentTargetData.repoUrl
        ? displayedFiles.map((f) => ({ name: f.path || f.name, content: f.code }))
        : undefined,
    });
  };

  const runBatchDockerProjects = async (proj: EvaluationProject) => {
    const targetsWithRepos = proj.tg.filter((t) => Boolean(proj.targetsData[t]?.repoUrl));
    if (targetsWithRepos.length === 0) {
      showToast("No GitHub repositories are submitted in this project yet.", "error");
      return;
    }

    const statusCheck = await checkDockerOnline();
    if (!statusCheck?.online) {
      showToast("Local Docker is currently offline. Open Docker Desktop first.", "error");
      return;
    }

    dockerBatchCancelRef.current = false;
    setIsBatchRunningDocker(true);
    setDockerBatchProgress({ started: 0, completed: 0, total: targetsWithRepos.length });

    let nextIdx = 0;
    let startedCount = 0;
    let completedCount = 0;
    const CONCURRENCY = Math.min(3, targetsWithRepos.length);

    const worker = async () => {
      while (!dockerBatchCancelRef.current) {
        const idx = nextIdx++;
        if (idx >= targetsWithRepos.length) break;
        const targetName = targetsWithRepos[idx];
        startedCount += 1;
        setDockerBatchProgress({ started: startedCount, completed: completedCount, total: targetsWithRepos.length });
        await runDockerForTarget(proj, targetName, { prefetchedStatus: statusCheck });
        completedCount += 1;
        setDockerBatchProgress({ started: startedCount, completed: completedCount, total: targetsWithRepos.length });
      }
    };

    try {
      await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
      if (!dockerBatchCancelRef.current) {
        showToast(`Started Docker sandbox runs for ${targetsWithRepos.length} submissions!`, "success");
      }
    } finally {
      setIsBatchRunningDocker(false);
      setDockerBatchProgress(null);
    }
  };

  // --------------------------------------------------------------------------
  // LIVE GEMINI AI EVALUATION AGAINST LECTURER REQUIREMENTS & STUDENT SUBMISSION
  // --------------------------------------------------------------------------
  const evaluateTargetWithAi = async (
    project: EvaluationProject,
    targetName: string,
    options?: {
      onStep?: (step: string) => void;
      prefetched?: {
        files: ProjectFile[];
        branches: [string, number][];
        commits: TargetRepoCommit[];
        members: [string, number][];
        activeBranch?: string;
        executionOutput?: string;
      };
    }
  ) => {
    const targetData = project.targetsData[targetName];
    if (!targetData) {
      throw new Error(`Target data missing for ${targetName}.`);
    }

    options?.onStep?.(`Gathering ${targetName} repository code, commits & deliverables…`);

    let repoEntry: LiveRepoCacheEntry | null = null;
    if (!options?.prefetched && targetData.repoUrl) {
      repoEntry = await loadTargetRepository(targetData.groupId, targetData.repoUrl);
    }

    const targetFiles = options?.prefetched?.files ?? repoEntry?.files ?? targetData.files;
    const targetBranches = options?.prefetched?.branches ?? repoEntry?.branches ?? targetData.branches;
    const targetCommits = options?.prefetched?.commits ?? repoEntry?.commits ?? targetData.commits;
    const targetMembers = options?.prefetched?.members ?? repoEntry?.members ?? targetData.members;
    const activeBranch = options?.prefetched?.activeBranch ?? repoEntry?.activeBranch;
    const cacheKey = targetData.repoUrl ? `${targetData.groupId}::${targetData.repoUrl}` : "";

    const candidateFiles = targetFiles
      .filter((f) => CODE_FILE_PRIORITY.test(f.name))
      .slice(0, 10);
    const fetchedFiles = await Promise.all(
      candidateFiles.map(async (file) => {
        let code = file.code;
        if (!code && cacheKey && targetData.repoUrl) {
          code = await fetchFileCodeForTarget(
            cacheKey,
            targetData.repoUrl,
            file.path,
            activeBranch
          );
        }
        return code ? { name: file.path || file.name, content: code } : null;
      })
    );
    const sourceFilesPayload = fetchedFiles.filter(
      (f): f is { name: string; content: string } => f !== null
    );

    options?.onStep?.(`Evaluating ${targetName} requirements against submitted code & deliverables with AI…`);

    const res = await fetch("/api/ai/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: project.sourceProjectId,
        groupId: targetData.groupId,
        projectTitle: project.t,
        courseCode: project.c,
        projectType: project.g ? "group" : "individual",
        requirements: project.reqs.map((r) => ({ title: r.t, maxMarks: r.m })),
        repoUrl: targetData.repoUrl,
        branches: targetBranches.map(([name, commitsCount]) => ({ name, commitsCount })),
        commits: targetCommits.slice(0, 15).map((c) => ({
          sha: c.shortHash || c.hash,
          message: c.message,
          author: c.author,
          date: c.date,
        })),
        memberContributions: targetMembers.map(([name, commitsCount]) => ({
          name,
          commitsCount,
        })),
        deliverablesSummary: targetData.docs.map(([title, , uploaded]) => ({
          title,
          uploaded,
        })),
        sourceFiles: sourceFilesPayload,
        filesSummary: targetFiles.map((f) => f.name),
        executionOutput: options?.prefetched?.executionOutput,
        proposalText: project.description,
      }),
    });

    const json = await res.json();
    if (!res.ok || !json?.success || !json?.evaluation) {
      throw new Error(json?.error || `AI evaluation failed for ${targetName}.`);
    }

    const evalData = json.evaluation;
    const aiMarks: number[] = project.reqs.map((reqItem, idx) => {
      const crit =
        evalData.criteriaScores?.find(
          (c: any) => String(c.criterion || "").toLowerCase() === reqItem.t.toLowerCase()
        ) || evalData.criteriaScores?.[idx];
      return Math.max(0, Math.min(reqItem.m, Math.round(Number(crit?.awardedMarks ?? 0))));
    });
    const aiEvidence: string[] = project.reqs.map((reqItem, idx) => {
      const crit =
        evalData.criteriaScores?.find(
          (c: any) => String(c.criterion || "").toLowerCase() === reqItem.t.toLowerCase()
        ) || evalData.criteriaScores?.[idx];
      return String(crit?.feedback || "").trim() || "Checked against submitted project artifacts.";
    });
    const aiSummary = String(evalData.summary || "").trim() || "Evaluated by AI.";
    const totalScore = aiMarks.reduce((a, b) => a + b, 0);
    const totalMax = project.reqs.reduce((a, r) => a + (Number(r.m) || 0), 0) || 100;

    setProjectsList((prevList) =>
      prevList.map((p) => {
        if (p.id === project.id) {
          return {
            ...p,
            res: {
              ...p.res,
              [targetName]: {
                m: aiMarks,
                ev: aiEvidence,
                sum: aiSummary,
                modelUsed: evalData.modelUsed,
              },
            },
          };
        }
        return p;
      })
    );

    const nowIso = new Date().toISOString();
    saveEvaluation({
      id: `eval-${project.sourceProjectId}-${targetData.groupId}`,
      projectId: project.sourceProjectId,
      groupId: targetData.groupId,
      groupName: targetName,
      rubricId: `rubric-${project.sourceProjectId}`,
      version: 1,
      commitSha: targetCommits[0]?.shortHash || targetCommits[0]?.hash || "HEAD",
      repoUrl: targetData.repoUrl || "",
      status: "ai_completed",
      totalScore,
      maxScore: totalMax,
      percentage: Math.round((totalScore / totalMax) * 100),
      aiModel: evalData.modelUsed || "gemini-3.5-flash-lite",
      summary: aiSummary,
      lecturerComments: aiSummary,
      criterionScores: project.reqs.map((r, i) => ({
        id: `cs-${targetData.groupId}-${i}`,
        criterionId: `req-${i}`,
        criterionName: r.t,
        maxMarks: r.m,
        aiScore: aiMarks[i] ?? 0,
        lecturerScore: aiMarks[i] ?? 0,
        finalScore: aiMarks[i] ?? 0,
        percentage: r.m > 0 ? Math.round(((aiMarks[i] ?? 0) / r.m) * 100) : 0,
        explanation: aiEvidence[i] || "",
        evidence: [],
        suggestions: [],
      })),
      requirementsCoverage: project.reqs.map((r, i) => ({
        requirement: r.t,
        status:
          (aiMarks[i] ?? 0) >= r.m * 0.75
            ? "Implemented"
            : (aiMarks[i] ?? 0) > 0
            ? "Partial"
            : "Missing",
        explanation: aiEvidence[i] || "",
      })),
      generalSuggestions: Array.isArray(evalData.discrepancies) ? evalData.discrepancies : [],
      evaluatedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  };

  const runAiEvaluation = async () => {
    if (!currentProject || !selectedTarget || !currentTargetData) return;

    setIsLoadingAi(true);
    setAiEvalError(null);
    setEvalLoadingStep("Gathering student repository code, branches, commits & deliverables…");

    try {
      await evaluateTargetWithAi(currentProject, selectedTarget, {
        onStep: setEvalLoadingStep,
        prefetched: {
          files: displayedFiles,
          branches: displayedBranches,
          commits: displayedCommits,
          members: displayedMembers,
          activeBranch: activeLiveRepo?.activeBranch,
          executionOutput: terminalOutput !== "$ \n" ? terminalOutput : undefined,
        },
      });
      showToast("AI evaluation completed and marks populated!", "success");
    } catch (err: any) {
      const msg = err?.message || "Failed to evaluate with AI.";
      setAiEvalError(msg);
      showToast(msg, "error");
    } finally {
      setIsLoadingAi(false);
      setEvalLoadingStep("");
    }
  };

  const runBatchAiEvaluation = async (project: EvaluationProject) => {
    if (isBatchEvaluating || project.fin || project.tg.length === 0) return;

    const pendingTargets = project.tg.filter((t) => !project.res[t]);
    const targetsToRun = pendingTargets.length > 0 ? pendingTargets : project.tg;
    const targetNoun = project.g ? "groups" : "students";

    batchCancelRef.current = false;
    setIsBatchEvaluating(true);
    let completed = 0;
    let succeeded = 0;
    let failed = 0;

    setBatchProgress({
      currentTarget: targetsToRun[0],
      completed: 0,
      total: targetsToRun.length,
      succeeded: 0,
      failed: 0,
    });

    let nextIdx = 0;
    const CONCURRENCY = Math.min(4, targetsToRun.length);

    const worker = async () => {
      while (!batchCancelRef.current) {
        const idx = nextIdx++;
        if (idx >= targetsToRun.length) break;
        const targetName = targetsToRun[idx];

        setBatchProgress({
          currentTarget: targetName,
          completed,
          total: targetsToRun.length,
          succeeded,
          failed,
        });

        try {
          await evaluateTargetWithAi(project, targetName);
          succeeded += 1;
        } catch (err) {
          console.warn(`[Batch AI Evaluation] Failed for ${targetName}:`, err);
          failed += 1;
        }

        completed += 1;
        setBatchProgress({
          currentTarget: targetName,
          completed,
          total: targetsToRun.length,
          succeeded,
          failed,
        });
      }
    };

    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

    const wasCancelled = batchCancelRef.current;
    batchCancelRef.current = false;
    setIsBatchEvaluating(false);
    setBatchProgress(null);

    if (wasCancelled) {
      showToast(
        `Stopped batch evaluation after ${succeeded} of ${targetsToRun.length} ${targetNoun}.`,
        "success"
      );
    } else if (failed === 0) {
      showToast(`Evaluated all ${succeeded} ${targetNoun} with AI!`, "success");
    } else {
      showToast(
        `Evaluated ${succeeded} ${targetNoun} (${failed} failed — check individual items to retry).`,
        succeeded > 0 ? "success" : "error"
      );
    }
  };

  // Helper to sync current target evaluation marks/summary to AdminDataContext & DB
  const syncTargetResultToStore = (
    project: EvaluationProject,
    targetName: string,
    updatedRes: TargetResult
  ) => {
    const targetData = project.targetsData[targetName];
    if (!targetData) return;
    const totalScore = Math.round(
      project.reqs.reduce((sum, req, idx) => {
        const mark = Number(updatedRes.m?.[idx] ?? 0);
        return sum + Math.max(0, Math.min(req.m, Number.isFinite(mark) ? mark : 0));
      }, 0) * 10
    ) / 10;
    const totalMax = project.reqs.reduce((a, r) => a + (Number(r.m) || 0), 0) || 100;
    const nowIso = new Date().toISOString();
    const existingEval = adminEvaluations?.find(
      (ev) => ev.projectId === project.sourceProjectId && ev.groupId === targetData.groupId
    );

    saveEvaluation({
      id: existingEval?.id || `eval-${project.sourceProjectId}-${targetData.groupId}`,
      projectId: project.sourceProjectId,
      groupId: targetData.groupId,
      groupName: targetName,
      rubricId: existingEval?.rubricId || `rubric-${project.sourceProjectId}`,
      version: existingEval?.version || 1,
      commitSha: targetData.commits?.[0]?.shortHash || targetData.commits?.[0]?.hash || existingEval?.commitSha || "HEAD",
      repoUrl: targetData.repoUrl || "",
      status: "in_review",
      totalScore,
      maxScore: totalMax,
      percentage: totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0,
      aiModel: updatedRes.modelUsed || existingEval?.aiModel || "gemini-3.5-flash-lite",
      summary: updatedRes.sum || "",
      lecturerComments: updatedRes.sum || "",
      criterionScores: project.reqs.map((r, i) => {
        const finalMark = Math.max(0, Math.min(r.m, Number(updatedRes.m?.[i] ?? 0) || 0));
        const prevCrit = existingEval?.criterionScores?.[i];
        return {
          id: prevCrit?.id || `cs-${targetData.groupId}-${i}`,
          criterionId: prevCrit?.criterionId || `req-${i}`,
          criterionName: r.t,
          maxMarks: r.m,
          aiScore: prevCrit?.aiScore ?? finalMark,
          lecturerScore: finalMark,
          finalScore: finalMark,
          percentage: r.m > 0 ? Math.round((finalMark / r.m) * 100) : 0,
          explanation: updatedRes.ev?.[i] || prevCrit?.explanation || "",
          evidence: prevCrit?.evidence || [],
          suggestions: prevCrit?.suggestions || [],
        };
      }),
      requirementsCoverage: existingEval?.requirementsCoverage || [],
      generalSuggestions: existingEval?.generalSuggestions || [],
      evaluatedAt: existingEval?.evaluatedAt || nowIso,
      createdAt: existingEval?.createdAt || nowIso,
      updatedAt: nowIso,
    });
  };

  // --------------------------------------------------------------------------
  // LIVE SCORE EDITING: LECTURER OVERRIDE OF SPECIFIC CRITERION MARK
  // --------------------------------------------------------------------------
  const handleUpdateTargetScore = (criterionIdx: number, val: number) => {
    if (!currentProject || !selectedTarget || currentProject.fin) return;
    const maxAllowed = currentProject.reqs[criterionIdx]?.m ?? 100;
    const bounded = Math.max(0, Math.min(maxAllowed, Number.isFinite(val) ? val : 0));
    const existingRes = currentProject.res[selectedTarget];
    if (!existingRes) return;
    const updatedMarks = [...existingRes.m];
    updatedMarks[criterionIdx] = bounded;
    const nextRes: TargetResult = { ...existingRes, m: updatedMarks };

    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.id === currentProject.id) {
          return {
            ...p,
            res: {
              ...p.res,
              [selectedTarget]: nextRes,
            },
          };
        }
        return p;
      })
    );
    syncTargetResultToStore(currentProject, selectedTarget, nextRes);
  };

  const handleUpdateTargetSummary = (newSummary: string) => {
    if (!currentProject || !selectedTarget || currentProject.fin) return;
    const existingRes = currentProject.res[selectedTarget];
    if (!existingRes) return;
    const nextRes: TargetResult = { ...existingRes, sum: newSummary };

    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.id === currentProject.id) {
          return {
            ...p,
            res: {
              ...p.res,
              [selectedTarget]: nextRes,
            },
          };
        }
        return p;
      })
    );
    syncTargetResultToStore(currentProject, selectedTarget, nextRes);
  };

  // --------------------------------------------------------------------------
  // CROSS-GROUP SIMILARITY & AI INTEGRITY CHECKER
  // --------------------------------------------------------------------------
  const runSimilarityCheck = async (project: EvaluationProject) => {
    const targetsWithRepos = project.tg
      .map((t) => ({
        targetName: t,
        repoUrl: project.targetsData[t]?.repoUrl || "",
      }))
      .filter((t) => Boolean(t.repoUrl));

    if (targetsWithRepos.length === 0) {
      showToast("No GitHub repositories have been submitted in this project yet.", "error");
      return;
    }

    setIsCheckingSimilarity(true);
    setSimilarityError(null);
    try {
      const res = await fetch("/api/ai/check-similarity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project",
          projectTitle: project.t,
          targets: targetsWithRepos,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to complete similarity and integrity check.");
      }

      setSimilarityReports((prev) => ({
        ...prev,
        [project.id]: data as SimilarityReportData,
      }));
      showToast(`Analyzed ${data.analyzedCount} repository submission(s) for similarity & AI integrity.`, "success");
    } catch (err: any) {
      const msg = err?.message || "Failed to run cross-group similarity check.";
      setSimilarityError(msg);
      showToast(msg, "error");
    } finally {
      setIsCheckingSimilarity(false);
    }
  };

  // --------------------------------------------------------------------------
  // GEMINI-STRUCTURED PDF GENERATION FOR GROUPS OR INDIVIDUAL PERSONS
  // --------------------------------------------------------------------------
  const buildMarksPdfInput = (
    project: EvaluationProject,
    singleTargetName?: string,
    finalizeOverride?: boolean
  ): MarksPdfProjectInput => {
    const courseInfo =
      adminCourses.find((x) => x.code === project.c) ||
      COURSES.find((x) => x.c === project.c);
    const courseName =
      (courseInfo as { name?: string; n?: string } | undefined)?.name ||
      (courseInfo as { name?: string; n?: string } | undefined)?.n;

    const totalMax =
      project.reqs.reduce((sum, r) => sum + (Number(r.m) || 0), 0) || 100;
    const activeSimReport = similarityReports[project.id];
    const targetNames = singleTargetName ? [singleTargetName] : project.tg;

    const targets: MarksPdfTargetInput[] = targetNames.map((tName, tIdx) => {
      const result = project.res[tName];
      const meta = project.targetsData[tName];
      const matchingGroup = adminGroups.find(
        (g) => g.projectId === project.sourceProjectId && g.id === meta?.groupId
      );
      const matchingAssignment = !project.g
        ? studentAssignments.find(
            (a) =>
              a.projectId === project.sourceProjectId &&
              (a.id === meta?.groupId || `${a.studentName} (${a.studentId})` === tName)
          )
        : undefined;

      // Always prefer official registered member names + index numbers (studentId)
      const structuredMembers =
        project.g && matchingGroup?.members && matchingGroup.members.length > 0
          ? matchingGroup.members.map((m) => ({
              name: m.fullName,
              studentId: m.studentId,
              commitsCount: m.commitsCount || 0,
            }))
          : !project.g && matchingAssignment
          ? [
              {
                name: matchingAssignment.studentName,
                studentId: matchingAssignment.studentId,
                commitsCount: matchingAssignment.totalCommits || 0,
              },
            ]
          : (meta?.members || []).map(([name, commitsCount]) => ({
              name,
              commitsCount: Number(commitsCount) || 0,
            }));

      const totalScore = calculateTotalMarks(result);
      const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;

      const pairScores =
        activeSimReport?.pairwiseMatches
          ?.filter((p) => p.entityA === tName || p.entityB === tName)
          .map((p) => p.overallSimilarity) || [];
      const simMax = pairScores.length > 0 ? Math.max(...pairScores) : undefined;
      const integrityProfile = activeSimReport?.integrityProfiles?.find(
        (p) => p.targetName === tName
      );

      return {
        groupNumber: project.g ? matchingGroup?.groupNumber ?? tIdx + 1 : tIdx + 1,
        targetName: tName,
        repoUrl: meta?.repoUrl || "",
        totalScore,
        maxScore: totalMax,
        percentage,
        evaluated: Boolean(result),
        summary: result?.sum || "",
        criteria: project.reqs.map((q, idx) => ({
          title: q.t,
          maxMarks: Number(q.m) || 0,
          awardedMarks: result?.m?.[idx] ?? 0,
          evidence: result?.ev?.[idx] || "",
        })),
        members: structuredMembers,
        deliverables: (meta?.docs || []).map(([title, kind, submitted]) => ({
          title,
          kind,
          submitted: Boolean(submitted),
        })),
        similarityMaxPercent: simMax,
        integrityRiskLevel: integrityProfile?.riskLevel,
      };
    });

    return {
      projectTitle: project.t,
      courseCode: project.c,
      courseName,
      batch: project.b,
      projectType: project.g ? "group" : "individual",
      scope: singleTargetName ? "single" : "project",
      isFinalized: finalizeOverride ?? Boolean(project.fin),
      targets,
    };
  };

  const generateAndDownloadPdf = async (
    project: EvaluationProject,
    singleTargetName?: string,
    finalizeOverride?: boolean
  ) => {
    if (isGeneratingPdf) return false;
    setIsGeneratingPdf(true);
    setPdfGeneratingTarget(singleTargetName || "__ALL__");

    try {
      const pdfInput = buildMarksPdfInput(project, singleTargetName, finalizeOverride);
      let report: StructuredMarksReport | null = null;

      try {
        const res = await fetch("/api/ai/generate-marks-report", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(pdfInput),
        });
        const data = await res.json();
        if (res.ok && data?.success && data?.report) {
          report = data.report as StructuredMarksReport;
        }
      } catch (apiErr) {
        console.warn("AI marks report API unavailable, using local structured layout:", apiErr);
      }

      if (!report) {
        report = buildDeterministicMarksReport(pdfInput);
      }

      const { filename, pageCount } = renderEvaluationMarksPdf(pdfInput, report);
      showToast(
        `Downloaded ${filename} (${pageCount} page${pageCount === 1 ? "" : "s"}${
          report.generatedBy === "gemini" ? ", structured by AI" : ""
        }).`,
        "success"
      );
      return true;
    } catch (err) {
      console.error("PDF generation failed:", err);
      showToast("Failed to generate marks PDF.", "error");
      return false;
    } finally {
      setIsGeneratingPdf(false);
      setPdfGeneratingTarget(null);
    }
  };

  // --------------------------------------------------------------------------
  // FINALIZE PROJECT: SAVE ALL GROUP MARKS TO DB, DOWNLOAD PDF & MOVE TO PAST PROJECTS
  // --------------------------------------------------------------------------
  const handleFinalizeProject = async (project: EvaluationProject) => {
    if (isFinalizing) return;

    const unevaluated = project.tg.filter((t) => !project.res[t]);
    if (unevaluated.length > 0) {
      showToast(
        `Please evaluate all ${project.g ? "groups" : "students"} before finalizing (${unevaluated.length} remaining).`,
        "error"
      );
      return;
    }

    setIsFinalizing(true);
    try {
      const evaluationsPayload = project.tg.map((targetName, idx) => {
        const res = project.res[targetName];
        const meta = project.targetsData[targetName];
        const matchingGroup = adminGroups.find(
          (g) => g.projectId === project.sourceProjectId && g.id === meta?.groupId
        );
        const existingEval = adminEvaluations?.find(
          (ev) => ev.projectId === project.sourceProjectId && ev.groupId === meta?.groupId
        );
        const nowIso = new Date().toISOString();

        return {
          id: existingEval?.id,
          groupId: meta?.groupId || targetName,
          groupNumber: project.g ? matchingGroup?.groupNumber ?? idx + 1 : idx + 1,
          groupName: targetName,
          targetName,
          rubricId: existingEval?.rubricId || `rubric-${project.sourceProjectId}`,
          rubricTitle: existingEval?.rubricTitle || `${project.t} Rubric`,
          version: existingEval?.version || 1,
          commitSha:
            meta?.commits?.[0]?.shortHash ||
            meta?.commits?.[0]?.hash ||
            existingEval?.commitSha ||
            "HEAD",
          repoUrl: meta?.repoUrl || "",
          aiModel: res?.modelUsed || existingEval?.aiModel || "gemini-3.5-flash-lite",
          summary: res?.sum || "",
          lecturerComments: res?.sum || "",
          requirementsCoverage: existingEval?.requirementsCoverage || [],
          generalSuggestions: existingEval?.generalSuggestions || [],
          evaluatedAt: existingEval?.evaluatedAt || nowIso,
          criterionScores: project.reqs.map((r, i) => {
            const mark = Math.max(0, Math.min(r.m, Number(res?.m?.[i] ?? 0) || 0));
            const prevCrit = existingEval?.criterionScores?.[i];
            return {
              id: prevCrit?.id,
              criterionId: prevCrit?.criterionId || `req-${i}`,
              criterionName: r.t,
              maxMarks: r.m,
              aiScore: prevCrit?.aiScore ?? mark,
              lecturerScore: mark,
              finalScore: mark,
              explanation: res?.ev?.[i] || prevCrit?.explanation || "",
              evidence: prevCrit?.evidence || [],
              suggestions: prevCrit?.suggestions || [],
            };
          }),
        };
      });

      const response = await fetch(
        `/api/projects/${encodeURIComponent(project.sourceProjectId)}/finalize`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectTitle: project.t,
            isGroupProject: Boolean(project.g),
            evaluations: evaluationsPayload,
          }),
        }
      );

      const json = await response.json();
      if (!response.ok || !json?.success) {
        throw new Error(json?.error || "Failed to store finalized marks in database.");
      }

      if (Array.isArray(json.evaluations)) {
        finalizeProjectEvaluations(project.sourceProjectId, json.evaluations);
      }

      // Download official marks PDF
      await generateAndDownloadPdf(project, undefined, true);

      // Update local page state to fin = 1 (Past projects)
      setProjectsList((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, fin: 1 } : p))
      );

      const targetNoun = project.g ? "groups" : "students";
      navigateTo({
        tab: "fin",
        b: null,
        c: null,
        pid: null,
        tgt: null,
        fin: false,
        toast: `Finalized "${project.t}". All ${targetNoun} marks saved to database and moved to Past projects!`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to finalize project marks.";
      showToast(msg, "error");
    } finally {
      setIsFinalizing(false);
    }
  };

  // --------------------------------------------------------------------------
  // SCREEN 1: BATCHES VIEW
  // --------------------------------------------------------------------------
  const renderBatchesView = () => {
    return (
      <>
        {/* Breadcrumb */}
        <div className="crumb">
          <span>Evaluations & Marks</span>
        </div>

        <h1 className="text-2xl font-bold text-white tracking-tight">Evaluations & Marks</h1>
        <p className="sub text-sm text-muted-foreground mb-4">
          Only batches with projects whose duration has ended are available.
        </p>

        {/* Tab Selector: New evaluation vs Past projects */}
        <div className="seg mb-4">
          <button
            className={tab === "new" ? "on" : ""}
            onClick={() => navigateTo({ tab: "new", b: null, c: null, pid: null, tgt: null })}
          >
            New evaluation
          </button>
          <button
            className={tab === "fin" ? "on" : ""}
            onClick={() => navigateTo({ tab: "fin", b: null, c: null, pid: null, tgt: null })}
          >
            Past projects
          </button>
        </div>

        <div className="proj-sec">Select batch</div>
        <div className="proj-grid">
          {BATCHES.map((b) => {
            const count = activeTabProjects.filter((p) => p.b === b).length;
            const isAvailable = count > 0;

            return (
              <div
                key={b}
                className={`proj-card proj-tile ${
                  isAvailable ? "" : "opacity-45 cursor-not-allowed hover:border-border"
                }`}
                onClick={() => {
                  if (isAvailable) navigateTo({ b });
                }}
              >
                <b>Batch {b}</b>
                <span>
                  {isAvailable
                    ? `${count} ${tab === "new" ? "to evaluate" : count === 1 ? "past project" : "past projects"}`
                    : tab === "new"
                    ? "No ended projects"
                    : "No past projects"}
                </span>
              </div>
            );
          })}
        </div>
      </>
    );
  };

  // --------------------------------------------------------------------------
  // SCREEN 2: COURSES VIEW FOR SELECTED BATCH
  // --------------------------------------------------------------------------
  const renderCoursesView = () => {
    const batchCourses = Array.from(
      new Set(activeTabProjects.filter((p) => p.b === selectedBatch).map((p) => p.c))
    );

    return (
      <>
        <div className="crumb">
          <a onClick={() => navigateTo({ b: null, c: null, pid: null, tgt: null })}>
            Evaluations & Marks
          </a>{" "}
          / <span>Batch {selectedBatch}</span>
        </div>

        <h1 className="text-2xl font-bold text-white tracking-tight">Batch {selectedBatch}</h1>
        <p className="sub text-sm text-muted-foreground mb-4">Select a course.</p>

        <div className="proj-grid">
          {batchCourses.map((cCode) => {
            const courseInfo = adminCourses.find((x) => x.code === cCode) || COURSES.find((x) => x.c === cCode);
            const courseProjectCount = activeTabProjects.filter(
              (p) => p.b === selectedBatch && p.c === cCode
            ).length;

            return (
              <div
                key={cCode}
                className="proj-card proj-tile"
                onClick={() => navigateTo({ c: cCode })}
              >
                <b>{cCode}</b>
                <span>{(courseInfo as any)?.name || (courseInfo as any)?.n || "Academic Course"}</span>
                <br />
                <span className="proj-tag">
                  {courseProjectCount} {courseProjectCount === 1 ? "project" : "projects"}
                </span>
              </div>
            );
          })}
        </div>
      </>
    );
  };

  // --------------------------------------------------------------------------
  // SCREEN 3: PROJECTS VIEW FOR SELECTED COURSE
  // --------------------------------------------------------------------------
  const renderProjectsView = () => {
    const courseProjects = activeTabProjects.filter(
      (p) => p.b === selectedBatch && p.c === selectedCourse
    );

    return (
      <>
        <div className="crumb">
          <a onClick={() => navigateTo({ b: null, c: null, pid: null, tgt: null })}>
            Evaluations & Marks
          </a>{" "}
          /{" "}
          <a onClick={() => navigateTo({ c: null, pid: null, tgt: null })}>
            Batch {selectedBatch}
          </a>{" "}
          / <span>{selectedCourse}</span>
        </div>

        <h1 className="text-2xl font-bold text-white tracking-tight">{selectedCourse}</h1>
        <p className="sub text-sm text-muted-foreground mb-4">Select a project.</p>

        <div className="proj-grid">
          {courseProjects.map((p) => {
            const evaluatedCount = countEvaluatedTargets(p);
            const isCompleted = evaluatedCount === p.tg.length;

            return (
              <div
                key={p.id}
                className="proj-card proj-tile"
                onClick={() => navigateTo({ pid: p.id })}
              >
                <b>{p.t}</b>
                <span>{p.g ? "Group project" : "Personal project"}</span>
                <br />
                <span className={`proj-tag ${p.fin ? "ok" : isCompleted ? "ok" : "no"}`}>
                  {p.fin
                    ? "Past project"
                    : `${evaluatedCount} of ${p.tg.length} evaluated`}
                </span>
              </div>
            );
          })}
        </div>
      </>
    );
  };

  // --------------------------------------------------------------------------
  // SCREEN 4: TARGETS VIEW (GROUPS OR STUDENT INDEXES)
  // --------------------------------------------------------------------------
  const renderTargetsView = () => {
    if (!currentProject) return null;

    const evaluatedCount = countEvaluatedTargets(currentProject);
    const totalCount = currentProject.tg.length;
    const isAllEvaluated = evaluatedCount === totalCount;
    const isGroup = Boolean(currentProject.g);
    const targetLabel = isGroup ? "Groups" : "Students";

    return (
      <>
        <div className="crumb">
          <a onClick={() => navigateTo({ b: null, c: null, pid: null, tgt: null })}>
            Evaluations & Marks
          </a>{" "}
          /{" "}
          <a onClick={() => navigateTo({ c: null, pid: null, tgt: null })}>
            Batch {selectedBatch}
          </a>{" "}
          /{" "}
          <a onClick={() => navigateTo({ pid: null, tgt: null })}>
            {selectedCourse}
          </a>{" "}
          / <span>{currentProject.t}</span>
        </div>

        <h1 className="text-2xl font-bold text-white tracking-tight">{currentProject.t}</h1>
        <p className="sub text-sm text-muted-foreground mb-4">
          {targetLabel} · {currentProject.c} · Batch {currentProject.b}
        </p>

        {/* Progress, Batch Evaluate & Finalize Card */}
        <div className="proj-card proj-row mb-4 flex-wrap gap-3">
          <div className="flex-1 min-w-[200px]">
            <div className="proj-row mb-1">
              <b className="text-sm text-white">
                {evaluatedCount} of {totalCount} {targetLabel.toLowerCase()} evaluated
              </b>
              <span className="proj-sp"></span>
              <span className="text-xs text-muted-foreground">{totalCount} total</span>
            </div>
            <div className="proj-bar">
              <i style={{ width: `${totalCount > 0 ? (evaluatedCount / totalCount) * 100 : 0}%` }}></i>
            </div>
          </div>

          {currentProject.fin ? (
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                className="proj-btn flex items-center gap-1.5 disabled:opacity-50"
                disabled={isCheckingSimilarity}
                onClick={() => runSimilarityCheck(currentProject)}
                title="Compare GitHub code across groups and analyze commit/AI integrity with Viva questions"
              >
                <ShieldAlert className={`w-3.5 h-3.5 text-amber-400 ${isCheckingSimilarity ? "animate-pulse" : ""}`} />
                {isCheckingSimilarity ? "Checking Similarity…" : "Similarity & AI Check"}
              </button>
              <button
                className="proj-btn flex items-center gap-1.5 disabled:opacity-50"
                disabled={isGeneratingPdf}
                onClick={() => void generateAndDownloadPdf(currentProject)}
              >
                <Download className={`w-3.5 h-3.5 ${isGeneratingPdf && pdfGeneratingTarget === "__ALL__" ? "animate-bounce" : ""}`} />
                {isGeneratingPdf && pdfGeneratingTarget === "__ALL__"
                  ? "Structuring AI PDF…"
                  : "Download AI Marks PDF"}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                className="proj-btn flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={totalCount === 0 || isCheckingSimilarity}
                onClick={() => runSimilarityCheck(currentProject)}
                title="Compare submitted GitHub repos across groups and generate AI integrity & Viva report"
              >
                <ShieldAlert className={`w-3.5 h-3.5 text-amber-400 ${isCheckingSimilarity ? "animate-pulse" : ""}`} />
                {isCheckingSimilarity ? "Checking…" : "Similarity & AI"}
              </button>

              {isBatchRunningDocker && dockerBatchProgress ? (
                <>
                  <span className="text-xs font-mono text-emerald-400 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                    <span className="sp2"></span>
                    Running Docker ({dockerBatchProgress.completed}/{dockerBatchProgress.total})…
                  </span>
                  <button
                    className="proj-btn text-xs text-red-300 border-red-500/30"
                    onClick={() => {
                      dockerBatchCancelRef.current = true;
                    }}
                  >
                    Stop Batch
                  </button>
                </>
              ) : (
                <button
                  className="proj-btn flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={totalCount === 0}
                  onClick={() => runBatchDockerProjects(currentProject)}
                  title="Compile and launch all submitted repos concurrently in separate Docker containers"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  Run All Repos in Docker
                </button>
              )}

              {isBatchEvaluating && batchProgress ? (
                <>
                  <span className="text-xs font-mono text-teal-400 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-500/10 border border-teal-500/20">
                    <span className="sp2"></span>
                    Evaluating {batchProgress.currentTarget} ({batchProgress.completed}/{batchProgress.total})…
                  </span>
                  <button
                    className="proj-btn text-xs text-red-300 border-red-500/30"
                    onClick={() => {
                      batchCancelRef.current = true;
                    }}
                  >
                    Stop
                  </button>
                </>
              ) : (
                <button
                  className="proj-btn p flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={totalCount === 0 || isLoadingAi}
                  onClick={() => runBatchAiEvaluation(currentProject)}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {isAllEvaluated
                    ? `Re-evaluate All ${targetLabel}`
                    : `Evaluate All ${targetLabel} (${totalCount - evaluatedCount})`}
                </button>
              )}
              <button
                className="proj-btn flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={evaluatedCount === 0 || isGeneratingPdf}
                onClick={() => void generateAndDownloadPdf(currentProject)}
                title="Generate structured AI marks report PDF for all evaluated submissions"
              >
                <Download className={`w-3.5 h-3.5 ${isGeneratingPdf && pdfGeneratingTarget === "__ALL__" ? "animate-bounce" : ""}`} />
                {isGeneratingPdf && pdfGeneratingTarget === "__ALL__"
                  ? "Generating PDF…"
                  : "Marks PDF"}
              </button>
              <button
                className="proj-btn flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={!isAllEvaluated || isBatchEvaluating}
                onClick={() => navigateTo({ fin: true })}
              >
                Finalize
              </button>
            </div>
          )}
        </div>

        {/* Active Concurrent Docker Containers Bar */}
        {(() => {
          const liveEntries = currentProject.tg
            .map((targetName) => ({
              targetName,
              key: getRunnerKey(currentProject.id, targetName),
              state: runnerStates[getRunnerKey(currentProject.id, targetName)],
            }))
            .filter((entry) => entry.state?.activeContainerId || entry.state?.isRunnerActive);

          if (liveEntries.length === 0) return null;

          return (
            <div className="proj-card mb-4 flex items-center justify-between gap-3 flex-wrap border-emerald-500/30 bg-emerald-950/20">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5 mr-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Live Docker Containers ({liveEntries.length}):
                </span>
                {liveEntries.map(({ targetName, key, state }) => (
                  <div
                    key={key}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-background/80 border border-border text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => navigateTo({ tgt: targetName })}
                      className="font-semibold text-white hover:text-teal-300 transition-colors"
                    >
                      {targetName}
                    </button>
                    {state?.isRunnerActive ? (
                      <span className="text-[10px] text-amber-300 font-mono">Starting…</span>
                    ) : state?.livePreviewUrl ? (
                      <a
                        href={state.livePreviewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-mono text-emerald-400 hover:underline flex items-center gap-0.5"
                      >
                        Open
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ) : null}
                    {state?.activeContainerId && (
                      <button
                        type="button"
                        onClick={() => stopTargetContainer(key, state.activeContainerId)}
                        className="text-red-300 hover:text-red-200 ml-0.5"
                        title={`Stop ${targetName} container`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={stopAllDockerContainers}
                className="proj-btn text-xs text-red-300 border-red-500/30 shrink-0"
              >
                Stop All Containers
              </button>
            </div>
          );
        })()}

        {/* Cross-Group Similarity & AI Integrity Panel */}
        {similarityError && (
          <div className="mb-4 p-3 rounded-lg bg-red-950/40 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{similarityError}</span>
          </div>
        )}

        {similarityReports[currentProject.id] && (
          <SimilarityIntegrityPanel
            report={similarityReports[currentProject.id]}
            entityLabel={targetLabel.replace(/s$/i, "")}
            onSelectEntity={(name) => navigateTo({ tgt: name })}
            onClose={() =>
              setSimilarityReports((prev) => {
                const copy = { ...prev };
                delete copy[currentProject.id];
                return copy;
              })
            }
          />
        )}

        {/* Targets Grid */}
        <div className="proj-grid">
          {currentProject.tg.map((targetName) => {
            const targetResult = currentProject.res[targetName];
            const targetInfo = currentProject.targetsData[targetName];
            const runnerKey = getRunnerKey(currentProject.id, targetName);
            const targetRunner = runnerStates[runnerKey];
            const activeReport = similarityReports[currentProject.id];
            const targetTopPair = activeReport?.pairwiseMatches.find(
              (p) => (p.entityA === targetName || p.entityB === targetName) && p.overallSimilarity >= 25
            );
            const targetProfile = activeReport?.integrityProfiles.find((p) => p.targetName === targetName);
            const isEvaluated = Boolean(targetResult);
            const isCurrentlyEvaluating =
              isBatchEvaluating && batchProgress?.currentTarget === targetName;
            const totalScore = calculateTotalMarks(targetResult);

            return (
              <div
                key={targetName}
                className={`proj-card proj-tile ${
                  isCurrentlyEvaluating
                    ? "border-teal-400/50 bg-teal-500/5"
                    : targetRunner?.activeContainerId
                    ? "border-emerald-400/40 bg-emerald-500/5"
                    : ""
                }`}
                onClick={() => navigateTo({ tgt: targetName })}
              >
                <b className={isGroup ? "" : "font-mono"}>{targetName}</b>
                <span>
                  {isCurrentlyEvaluating
                    ? "Evaluating with AI…"
                    : isEvaluated
                    ? `${totalScore} / 100`
                    : "Not evaluated"}
                </span>
                <br />
                {isCurrentlyEvaluating ? (
                  <span className="proj-tag ok inline-flex items-center gap-1">
                    <span className="sp2"></span>
                    Evaluating
                  </span>
                ) : (
                  <span className={`proj-tag ${isEvaluated ? "ok" : "no"}`}>
                    {isEvaluated ? "Evaluated" : "Pending"}
                  </span>
                )}
                {targetRunner?.isRunnerActive && (
                  <span className="proj-tag inline-flex items-center gap-1 ml-1 text-amber-300 border-amber-500/30 bg-amber-500/10">
                    <span className="sp2"></span>
                    Starting Docker…
                  </span>
                )}
                {!targetRunner?.isRunnerActive && targetRunner?.activeContainerId && (
                  <span className="proj-tag ok inline-flex items-center gap-1 ml-1">
                    Live ({(targetRunner.livePreviewMode || "app").toUpperCase()})
                  </span>
                )}
                {targetTopPair && (
                  <span
                    className={`proj-tag inline-flex items-center gap-1 ml-1 ${
                      targetTopPair.overallSimilarity >= 60
                        ? "no"
                        : "text-amber-300 border-amber-500/30 bg-amber-500/10"
                    }`}
                  >
                    Sim {targetTopPair.overallSimilarity}%
                  </span>
                )}
                {targetProfile && targetProfile.riskLevel === "high" && (
                  <span className="proj-tag no inline-flex items-center gap-1 ml-1">
                    High Risk
                  </span>
                )}
                {targetInfo?.repoUrl && (
                  <span className="text-[11px] font-mono text-teal-400 block mt-1.5 truncate">
                    {formatRepoDisplay(targetInfo.repoUrl)}
                  </span>
                )}
                {targetInfo?.repoUrl && (
                  <div
                    className="flex items-center gap-1.5 mt-2 flex-wrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!targetRunner?.isRunnerActive && !targetRunner?.activeContainerId && (
                      <button
                        type="button"
                        onClick={() => runDockerForTarget(currentProject, targetName)}
                        className="px-2 py-0.5 rounded bg-muted hover:bg-muted/80 border border-border text-[11px] text-foreground flex items-center gap-1"
                      >
                        <Play className="w-2.5 h-2.5 text-emerald-400" />
                        Run Docker
                      </button>
                    )}
                    {targetRunner?.livePreviewUrl && (
                      <a
                        href={targetRunner.livePreviewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center gap-1"
                      >
                        Open App
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                    {targetRunner?.activeContainerId && (
                      <button
                        type="button"
                        onClick={() => stopTargetContainer(runnerKey, targetRunner.activeContainerId)}
                        className="px-2 py-0.5 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-[11px] text-red-300"
                      >
                        Stop
                      </button>
                    )}
                  </div>
                )}
                {isEvaluated && (
                  <div
                    className="mt-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={isGeneratingPdf}
                      onClick={() => void generateAndDownloadPdf(currentProject, targetName)}
                      className="px-2 py-0.5 rounded bg-accent/10 hover:bg-accent/20 border border-accent/30 text-[11px] text-accent flex items-center gap-1 disabled:opacity-50"
                      title={`Download structured AI marks sheet PDF for ${targetName}`}
                    >
                      <Download className="w-2.5 h-2.5" />
                      {isGeneratingPdf && pdfGeneratingTarget === targetName
                        ? "Generating PDF…"
                        : `${isGroup ? "Group" : "Student"} Marks PDF`}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </>
    );
  };

  // --------------------------------------------------------------------------
  // SCREEN 5: TARGET DETAIL & EVALUATION WORKSPACE
  // Includes: GitHub repo, branches, member commits, files viewer, auto-runner & grading
  // --------------------------------------------------------------------------
  const renderDetailView = () => {
    if (!currentProject || !selectedTarget) return null;

    const targetMeta = currentProject.targetsData[selectedTarget];
    const targetRepoUrl = targetMeta?.repoUrl || "";
    const targetRepoHref = normalizeGitHubHref(targetRepoUrl);
    const totalCommitsCount =
      activeLiveRepo?.totalCommits ??
      (displayedBranches.length > 0
        ? displayedBranches.reduce((a, b) => a + b[1], 0)
        : 0);
    const maxCommitBar = Math.max(
      1,
      ...displayedBranches.map((b) => b[1]),
      ...displayedMembers.map((m) => m[1])
    );

    const isReadOnly = Boolean(currentProject.fin);
    const targetResult = currentProject.res[selectedTarget];
    const totalRequirementMarks = currentProject.reqs.reduce((a, q) => a + (Number(q.m) || 0), 0);
    const currentTotalScore = calculateTotalMarks(targetResult);
    const isGroup = Boolean(currentProject.g);

    // Full-Width Evaluation (AI) Card (Requirements managed in Projects section)
    const rightColumn = (
      <div className="proj-card w-full">
        <div className="proj-row mb-4">
          <b className="text-base text-foreground">Evaluation (AI)</b>
          <span className="proj-sp"></span>
          {targetResult && (
            <button
              type="button"
              disabled={isGeneratingPdf}
              onClick={() => void generateAndDownloadPdf(currentProject, selectedTarget)}
              className="proj-btn text-xs flex items-center gap-1.5 mr-2 disabled:opacity-50"
              title={`Generate structured AI marks PDF for ${selectedTarget}`}
            >
              <Download className={`w-3.5 h-3.5 ${isGeneratingPdf && pdfGeneratingTarget === selectedTarget ? "animate-bounce" : ""}`} />
              {isGeneratingPdf && pdfGeneratingTarget === selectedTarget
                ? "Generating PDF…"
                : `Download ${isGroup ? "Group" : "Student"} PDF`}
            </button>
          )}
          {targetResult && (
            <span className="proj-tag ok" style={{ margin: 0 }}>
              {currentTotalScore} / {totalRequirementMarks}
            </span>
          )}
        </div>

        {aiEvalError && (
          <div className="mb-3 p-3 rounded-[10px] bg-red-950/40 border border-red-500/30 text-red-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{aiEvalError}</span>
          </div>
        )}

        {isLoadingAi ? (
          <div className="py-6 text-center space-y-3 animate-in fade-in-50">
            <p className="text-xs text-accent font-mono">
              {evalLoadingStep || "Checking requirements against code, commits and deliverables…"}
            </p>
            <button className="proj-btn p text-xs font-semibold px-4 py-2 opacity-85 cursor-not-allowed">
              <span className="sp2"></span>
              Evaluating with AI…
            </button>
          </div>
        ) : !targetResult ? (
          <div className="py-6 space-y-3">
            <button className="proj-btn p text-xs font-semibold flex items-center gap-1.5" onClick={runAiEvaluation}>
              <Sparkles className="w-3.5 h-3.5" />
              Evaluate with AI
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2.5 px-3 w-[28%]">Requirement</th>
                    <th className="py-2.5 px-3 text-center w-36">Mark</th>
                    <th className="py-2.5 px-3">AI Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {currentProject.reqs.map((req, i) => (
                    <tr key={i}>
                      <td className="py-3 px-3 font-semibold text-foreground align-top">{req.t}</td>
                      <td className="py-3 px-3 text-center whitespace-nowrap align-top">
                        <input
                          type="number"
                          min="0"
                          max={req.m}
                          value={targetResult.m[i] ?? 0}
                          disabled={isReadOnly}
                          onChange={(e) => handleUpdateTargetScore(i, Number(e.target.value))}
                          className="w-16 p-1.5 border border-border rounded-[10px] bg-muted text-foreground text-center font-mono text-xs focus:border-accent focus:outline-none"
                        />{" "}
                        <span className="text-muted-foreground text-xs font-mono">/ {req.m}</span>
                      </td>
                      <td className="py-3 px-3 text-muted-foreground text-xs leading-relaxed font-mono">
                        {targetResult.ev?.[i] || "Checked against submitted repository artifacts."}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <b className="text-xs text-foreground block mb-1.5">Project Summary</b>
              <textarea
                rows={5}
                value={targetResult.sum}
                disabled={isReadOnly}
                onChange={(e) => handleUpdateTargetSummary(e.target.value)}
                className="w-full p-3 border border-border rounded-[10px] bg-muted text-xs text-foreground leading-relaxed font-sans focus:outline-none focus:border-accent"
              />
            </div>

            {!isReadOnly && (
              <div className="proj-row mt-2">
                <span className="proj-sp"></span>
                <button
                  className="proj-btn text-xs flex items-center gap-1"
                  onClick={runAiEvaluation}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Re-evaluate with AI
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );

    return (
      <>
        {/* Breadcrumb Navigation */}
        <div className="crumb">
          <a onClick={() => navigateTo({ b: null, c: null, pid: null, tgt: null })}>
            Evaluations & Marks
          </a>{" "}
          /{" "}
          <a onClick={() => navigateTo({ c: null, pid: null, tgt: null })}>
            Batch {selectedBatch}
          </a>{" "}
          /{" "}
          <a onClick={() => navigateTo({ pid: null, tgt: null })}>
            {selectedCourse}
          </a>{" "}
          /{" "}
          <a onClick={() => navigateTo({ tgt: null })}>
            {currentProject.t}
          </a>{" "}
          / <span>{selectedTarget}</span>
        </div>

        {/* Header with linked repository */}
        <h1 className="text-2xl font-bold text-white tracking-tight">
          {selectedTarget} · {currentProject.t}
        </h1>
        <div className="sub text-sm text-muted-foreground mb-4 flex items-center gap-2 flex-wrap">
          <span>Linked repository:</span>
          {targetRepoUrl ? (
            <>
              <a
                href={targetRepoHref}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-teal-400 hover:underline flex items-center gap-1"
              >
                <span>{formatRepoDisplay(targetRepoUrl)}</span>
                <ExternalLink className="w-3 h-3 text-teal-400" />
              </a>
              <button
                type="button"
                onClick={() =>
                  targetMeta &&
                  loadTargetRepository(targetMeta.groupId, targetRepoUrl, activeLiveRepo?.activeBranch, true)
                }
                disabled={activeLiveRepo?.loading}
                className="proj-btn text-[11px] py-0.5 px-2 flex items-center gap-1"
              >
                <RotateCcw className={`w-3 h-3 ${activeLiveRepo?.loading ? "animate-spin" : ""}`} />
                {activeLiveRepo?.loading ? "Syncing..." : "Refresh Repo"}
              </button>
            </>
          ) : (
            <span className="text-amber-400 text-xs font-medium">
              Not yet uploaded by {isGroup ? "this group" : "this student"}
            </span>
          )}
        </div>

        {activeLiveRepo?.error && (
          <div className="mb-4 p-3 rounded-[12px] bg-amber-950/30 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>GitHub sync notice: {activeLiveRepo.error}</span>
          </div>
        )}

        {/* 1. Repository Stats Grid */}
        <div className="proj-stats">
          <div className="proj-card">
            <b>{displayedBranches.length}</b>
            <span>Branches</span>
          </div>
          <div className="proj-card">
            <b>{totalCommitsCount}</b>
            <span>Total commits</span>
          </div>
          <div className="proj-card">
            <b>{isGroup ? Math.max(displayedMembers.length, targetMeta?.members.length || 0) : 1}</b>
            <span>{isGroup ? "Contributors" : "Contributor"}</span>
          </div>
          <div className="proj-card">
            <b>{displayedCommits[0]?.date ? new Date(displayedCommits[0].date).toLocaleDateString() : "—"}</b>
            <span>Latest commit</span>
          </div>
        </div>

        {/* 2. Branches & Commits per member Breakdown */}
        <div className="proj-two mb-4">
          <div className="proj-card">
            <b className="text-base text-white">Branches</b>
            {displayedBranches.length === 0 ? (
              <p className="text-xs text-muted-foreground mt-3">
                {targetRepoUrl ? "Loading branches..." : "No repository linked yet."}
              </p>
            ) : (
              displayedBranches.map((bItem) => {
                const isSelectedBranch = (activeLiveRepo?.activeBranch || activeLiveRepo?.defaultBranch) === bItem[0];
                return (
                  <div
                    key={bItem[0]}
                    onClick={() =>
                      targetMeta &&
                      targetRepoUrl &&
                      loadTargetRepository(targetMeta.groupId, targetRepoUrl, bItem[0], true)
                    }
                    className={`mt-3 cursor-pointer rounded-md p-1.5 -mx-1.5 transition-colors ${
                      isSelectedBranch ? "bg-accent/10 border border-accent/30" : "hover:bg-muted/40"
                    }`}
                  >
                    <div className="proj-row">
                      <span className="font-mono text-xs text-slate-200 flex items-center gap-1.5">
                        <GitBranch className="w-3 h-3 text-teal-400" />
                        {bItem[0]}
                      </span>
                      <span className="proj-sp"></span>
                      <span className="text-xs text-muted-foreground">{bItem[1]} commits</span>
                    </div>
                    <div className="proj-bar">
                      <i style={{ width: `${Math.min(100, Math.round((bItem[1] / maxCommitBar) * 100))}%` }}></i>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="proj-card">
            <b className="text-base text-white">
              {isGroup ? "Commits per member" : "Member Commits"}
            </b>
            {displayedMembers.length === 0 ? (
              <p className="text-xs text-muted-foreground mt-3">
                {targetRepoUrl ? "No contributor commit counts recorded yet." : "No repository linked yet."}
              </p>
            ) : (
              displayedMembers.map((mItem) => (
                <div key={mItem[0]} className="mt-3">
                  <div className="proj-row">
                    <span className="text-xs font-medium text-slate-200">{mItem[0]}</span>
                    <span className="proj-sp"></span>
                    <span className="text-xs text-muted-foreground">{mItem[1]} commits</span>
                  </div>
                  <div className="proj-bar">
                    <i style={{ width: `${Math.min(100, Math.round((mItem[1] / maxCommitBar) * 100))}%` }}></i>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 2b. Recent Commits History */}
        {displayedCommits.length > 0 && (
          <>
            <div className="proj-sec">
              Recent Commits ({activeLiveRepo?.activeBranch || activeLiveRepo?.defaultBranch || "main"})
            </div>
            <div className="proj-card mb-6 max-h-56 overflow-y-auto divide-y divide-border">
              {displayedCommits.slice(0, 15).map((commit, idx) => (
                <div key={commit.hash || idx} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-foreground font-medium truncate">{commit.message}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {commit.author}
                      {commit.date ? ` · ${new Date(commit.date).toLocaleString()}` : ""}
                    </p>
                  </div>
                  {commit.shortHash && (
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-muted border border-border text-teal-400 shrink-0">
                      {commit.shortHash}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {/* 3. Deliverables Status */}
        <div className="proj-sec">Deliverables</div>
        <div className="proj-row mb-6">
          {(targetMeta?.docs || []).map((d) => (
            <div key={d[0]} className="proj-card proj-doc" style={{ minWidth: 210 }}>
              <div className="proj-ic">{d[1]}</div>
              <div>
                <b className="text-xs block text-white">{d[0]}</b>
                <span className={`proj-tag ${d[2] ? "ok" : "no"}`}>
                  {d[2] ? "Uploaded" : "Not yet"}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* 4. Code & Files Inspection on the Same Platform */}
        <div className="proj-sec flex items-center justify-between gap-2">
          <span>
            Project Source Files (Read-only)
            {activeLiveRepo?.activeBranch ? ` · ${activeLiveRepo.activeBranch}` : ""}
          </span>
          <span className="text-[11px] font-normal text-muted-foreground hidden md:inline">
            Drag divider to adjust file list width
          </span>
        </div>
        <div
          ref={workspaceContainerRef}
          className="mb-6 border border-border rounded-[var(--radius-card)] overflow-hidden bg-card flex flex-col md:flex-row h-[540px] md:h-[480px]"
        >
          {/* Adjustable IDE Folder & File Hierarchy Explorer */}
          <div
            className="shrink-0 border-b md:border-b-0 md:border-r border-border bg-card flex flex-col h-[210px] md:h-full w-full md:w-[var(--tree-w)]"
            style={{ "--tree-w": `${fileTreeWidth}px` } as React.CSSProperties}
          >
            <div className="px-3 py-2 border-b border-border/70 text-[11px] font-semibold text-muted-foreground flex items-center justify-between gap-2 shrink-0">
              <span className="uppercase tracking-wider">Explorer ({displayedFiles.length})</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAllFoldersExpanded(true)}
                  className="px-1.5 py-0.5 rounded text-[10px] hover:bg-muted hover:text-foreground transition-colors"
                  title="Expand all folders"
                >
                  Expand
                </button>
                <button
                  type="button"
                  onClick={() => setAllFoldersExpanded(false)}
                  className="px-1.5 py-0.5 rounded text-[10px] hover:bg-muted hover:text-foreground transition-colors"
                  title="Collapse all folders"
                >
                  Collapse
                </button>
              </div>
            </div>

            {displayedFiles.length > 0 && (
              <div className="px-2 py-1.5 border-b border-border/50 shrink-0">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2 pointer-events-none" />
                  <input
                    type="text"
                    value={fileFilterQuery}
                    onChange={(e) => setFileFilterQuery(e.target.value)}
                    placeholder="Find file or folder..."
                    className="w-full pl-7 pr-6 py-1 text-[11px] font-mono bg-muted/60 border border-border rounded-md text-foreground focus:outline-none focus:border-accent"
                  />
                  {fileFilterQuery && (
                    <button
                      type="button"
                      onClick={() => setFileFilterQuery("")}
                      className="absolute right-1.5 text-muted-foreground hover:text-foreground"
                      title="Clear search"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto overflow-x-auto p-1.5 font-mono text-xs">
              {displayedFiles.length === 0 ? (
                <div className="text-xs text-muted-foreground p-2">
                  {activeLiveRepo?.loading
                    ? "Fetching files from GitHub..."
                    : targetRepoUrl
                    ? "No files found in repository."
                    : "Waiting for student GitHub URL."}
                </div>
              ) : ideTreeNodes.length === 0 ? (
                <div className="text-xs text-muted-foreground p-2">
                  No files match &quot;{fileFilterQuery}&quot;.
                </div>
              ) : (
                renderIdeTreeNodes(ideTreeNodes)
              )}
            </div>
          </div>

          {/* Draggable Width Divider */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize file explorer panel"
            title="Drag to resize file explorer width"
            onPointerDown={(e) => {
              e.preventDefault();
              isResizingTreeRef.current = true;
              document.body.style.userSelect = "none";
              document.body.style.cursor = "col-resize";
            }}
            className="hidden md:flex w-1.5 cursor-col-resize bg-border/50 hover:bg-accent/70 active:bg-accent transition-colors items-center justify-center shrink-0 select-none"
          >
            <span className="w-0.5 h-8 rounded-full bg-muted-foreground/50" />
          </div>

          {/* Fixed-Height Read-Only Scrollable Code Viewer */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col h-[330px] md:h-full">
            <div className="px-3.5 py-2 border-b border-border/70 bg-card/80 text-[11px] font-mono text-muted-foreground flex items-center justify-between gap-2 shrink-0">
              <span className="truncate" title={displayedFiles[activeFileIndex]?.path || ""}>
                {displayedFiles[activeFileIndex]?.path
                  ? displayedFiles[activeFileIndex].path.split("/").join(" › ")
                  : "No file selected"}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {loadingFilePath && displayedFiles[activeFileIndex]?.path === loadingFilePath && (
                  <span className="text-accent">Loading...</span>
                )}
                <span className="px-1.5 py-0.5 rounded bg-muted border border-border text-[10px] uppercase tracking-wider">
                  Read-only
                </span>
              </div>
            </div>
            <pre className="proj-pre flex-1 min-h-0 h-full overflow-auto !rounded-none !border-0 m-0 select-text">
              {loadingFilePath && displayedFiles[activeFileIndex]?.path === loadingFilePath
                ? `// Loading ${loadingFilePath} from GitHub...`
                : displayedFiles[activeFileIndex]?.code ||
                  (displayedFiles[activeFileIndex]
                    ? "// Click file or wait for content fetch..."
                    : "// No repository file selected")}
            </pre>
          </div>
        </div>

        {/* 5. Local Docker & AI Runtime Runner */}
        <div className="proj-sec">Run Project (Local Docker + AI)</div>
        <div className="proj-card mb-6 space-y-3">
          <div className="proj-row flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-400" />
              <b className="text-base text-white">Execution Console & Sandbox</b>
            </div>
            <span className="proj-sp"></span>
            {dockerStatus && (
              <span
                className={`proj-tag ${dockerStatus.online ? "ok" : "no"}`}
                style={{ margin: 0 }}
              >
                {dockerStatus.online
                  ? `Local Docker Online${dockerStatus.serverVersion ? ` (v${dockerStatus.serverVersion})` : ""}`
                  : "Local Docker is currently offline"}
              </span>
            )}
            {detectedLanguage ? (
              <span className="proj-tag ok" style={{ margin: 0 }}>
                Detected: {detectedLanguage}
              </span>
            ) : (
              <span className="proj-tag" style={{ margin: 0 }}>
                AI Auto-Detect Ready
              </span>
            )}
          </div>

          {dockerStatus && !dockerStatus.online && (
            <div className="p-3 rounded-lg bg-red-950/40 border border-red-500/30 text-red-300 text-xs flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>
                  <b>Local Docker is currently offline.</b> Open Docker Desktop on your PC to compile &amp; run student projects.
                </span>
              </div>
              <button
                type="button"
                onClick={checkDockerOnline}
                className="px-2.5 py-1 rounded-md bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 text-red-200 font-semibold transition-colors"
              >
                Check Again
              </button>
            </div>
          )}

          {livePreviewUrl && (
            <div className="border border-accent/40 rounded-xl overflow-hidden bg-background">
              <div className="px-3.5 py-2 bg-card border-b border-border flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-accent flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  {livePreviewMode === "gui"
                    ? "Live Interactive Desktop GUI (noVNC in Chrome)"
                    : "Live Web App Preview"}
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href={livePreviewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded-md border border-border bg-muted hover:bg-muted/80 text-foreground flex items-center gap-1"
                  >
                    <span>Open in Tab</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => stopTargetContainer(currentRunnerKey)}
                    className="px-2.5 py-1 rounded-md bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 text-red-300 font-medium"
                  >
                    Stop Container
                  </button>
                </div>
              </div>
              <iframe
                src={livePreviewUrl}
                title="Live Docker Sandbox Preview"
                className="w-full h-[540px] border-0 bg-black"
                allow="clipboard-read; clipboard-write"
              />
            </div>
          )}

          {/* Switcher for other concurrently running group containers */}
          {(() => {
            const otherRunning = currentProject.tg
              .map((t) => ({
                targetName: t,
                key: getRunnerKey(currentProject.id, t),
                state: runnerStates[getRunnerKey(currentProject.id, t)],
              }))
              .filter(
                (entry) =>
                  entry.targetName !== selectedTarget &&
                  (entry.state?.activeContainerId || entry.state?.isRunnerActive)
              );

            if (otherRunning.length === 0) return null;

            return (
              <div className="p-2.5 rounded-lg bg-emerald-950/20 border border-emerald-500/25 flex items-center justify-between gap-2 flex-wrap text-xs">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-emerald-300 font-semibold mr-1">
                    Other Live Containers ({otherRunning.length}):
                  </span>
                  {otherRunning.map(({ targetName, key, state }) => (
                    <span
                      key={key}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-background/80 border border-border"
                    >
                      <button
                        type="button"
                        onClick={() => navigateTo({ tgt: targetName })}
                        className="font-semibold text-white hover:text-teal-300"
                      >
                        {targetName}
                      </button>
                      {state?.livePreviewUrl && (
                        <a
                          href={state.livePreviewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-400 hover:underline font-mono"
                        >
                          Open
                        </a>
                      )}
                      {state?.activeContainerId && (
                        <button
                          type="button"
                          onClick={() => stopTargetContainer(key, state.activeContainerId)}
                          className="text-red-300 hover:text-red-200"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={stopAllDockerContainers}
                  className="px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300"
                >
                  Stop All
                </button>
              </div>
            );
          })()}

          <pre
            className="proj-pre rounded-lg overflow-auto"
            style={{ minHeight: 180, maxHeight: 320 }}
          >
            {terminalOutput}
          </pre>

          <div className="proj-row">
            <button
              className="proj-btn p flex items-center gap-1.5"
              disabled={isRunnerActive}
              onClick={runProjectWithAiAutoDetect}
            >
              <Play className={`w-3.5 h-3.5 fill-current ${isRunnerActive ? "animate-spin" : ""}`} />
              {isRunnerActive
                ? "AI Analyzing & Running in Docker..."
                : "▶ Run Project (Local Docker)"}
            </button>
            <button
              className="proj-btn"
              onClick={() => updateRunnerState(currentRunnerKey, { terminalOutput: "$ \n" })}
            >
              Clear Console
            </button>
            {activeContainerId && (
              <button
                type="button"
                className="proj-btn text-red-300 border-red-500/30"
                onClick={() => stopTargetContainer(currentRunnerKey)}
              >
                Stop Running App
              </button>
            )}
            {Object.values(runnerStates).some((s) => Boolean(s.activeContainerId)) && (
              <button
                type="button"
                className="proj-btn text-red-300 border-red-500/30"
                onClick={stopAllDockerContainers}
              >
                Stop All Containers
              </button>
            )}
          </div>
        </div>

        {/* 6. Full-Width AI Evaluation Grading */}
        <div className="proj-sec">Grading & Pedagogical Evaluation</div>
        <div className="mb-4 w-full">
          {rightColumn}
        </div>

        {/* Back Button */}
        <div className="proj-row mt-4">
          <button
            className="proj-btn text-xs"
            onClick={() => navigateTo({ tgt: null })}
          >
            ← Back to {isGroup ? "groups" : "students"}
          </button>
        </div>
      </>
    );
  };

  // --------------------------------------------------------------------------
  // SCREEN 6: FINALIZE REVIEW SCREEN
  // --------------------------------------------------------------------------
  const renderFinalizeView = () => {
    if (!currentProject) return null;

    const targetLabel = currentProject.g ? "Group" : "Student";

    return (
      <>
        <div className="crumb">
          <a onClick={() => navigateTo({ b: null, c: null, pid: null, tgt: null })}>
            Evaluations & Marks
          </a>{" "}
          /{" "}
          <a onClick={() => navigateTo({ c: null, pid: null, tgt: null })}>
            Batch {selectedBatch}
          </a>{" "}
          /{" "}
          <a onClick={() => navigateTo({ pid: null, tgt: null })}>
            {selectedCourse}
          </a>{" "}
          /{" "}
          <a onClick={() => navigateTo({ fin: false })}>
            {currentProject.t}
          </a>{" "}
          / <span>Finalize</span>
        </div>

        <h1 className="text-2xl font-bold text-white tracking-tight">
          Finalize {currentProject.t}
        </h1>
        <p className="sub text-sm text-muted-foreground mb-4">
          Review every {targetLabel.toLowerCase()} before generating the PDF.
        </p>

        <div className="proj-card space-y-4">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2.5 px-2">{targetLabel}</th>
                <th className="py-2.5 px-2">Marks</th>
                <th className="py-2.5 px-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {currentProject.tg.map((targetName) => {
                const totalScore = calculateTotalMarks(currentProject.res[targetName]);
                return (
                  <tr key={targetName}>
                    <td className={`py-2.5 px-2 font-semibold text-foreground ${currentProject.g ? "" : "font-mono"}`}>
                      {targetName}
                    </td>
                    <td className="py-2.5 px-2 font-mono">
                      <b className="text-accent">{totalScore}</b> / 100
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isGeneratingPdf}
                          onClick={() => void generateAndDownloadPdf(currentProject, targetName, true)}
                          className="proj-btn text-[11px] py-1 px-2 inline-flex items-center gap-1 disabled:opacity-50"
                          title={`Download ${targetName} marks PDF`}
                        >
                          <Download className="w-3 h-3" />
                          {isGeneratingPdf && pdfGeneratingTarget === targetName ? "PDF…" : "PDF"}
                        </button>
                        <span className="proj-tag ok" style={{ margin: 0 }}>
                          Evaluated
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="proj-row pt-2 border-t border-border">
            <span className="proj-sp"></span>
            <button
              className="proj-btn text-xs"
              onClick={() => navigateTo({ fin: false })}
            >
              Back
            </button>
            <button
              className="proj-btn p text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              disabled={isGeneratingPdf || isFinalizing}
              onClick={() => void handleFinalizeProject(currentProject)}
            >
              <Download className={`w-3.5 h-3.5 ${isGeneratingPdf || isFinalizing ? "animate-bounce" : ""}`} />
              {isFinalizing && !(isGeneratingPdf && pdfGeneratingTarget === "__ALL__")
                ? "Saving Marks to Database…"
                : isGeneratingPdf && pdfGeneratingTarget === "__ALL__"
                ? "Generating AI Marks PDF…"
                : "Finalize & download PDF"}
            </button>
          </div>
        </div>
      </>
    );
  };

  if (!mounted) {
    return (
      <div className="max-w-[1100px] mx-auto py-8 px-2.5 sm:px-4 space-y-4 animate-pulse">
        <div className="h-4 w-28 bg-muted rounded" />
        <div className="h-8 w-64 bg-muted rounded" />
        <div className="h-4 w-96 bg-muted rounded" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
          <div className="h-40 bg-card border border-border rounded-[16px]" />
          <div className="h-40 bg-card border border-border rounded-[16px]" />
        </div>
      </div>
    );
  }

  if (activeRole === "student") {
    return (
      <div className="max-w-md mx-auto my-16 p-8 bg-card border border-border rounded-[16px] text-center space-y-4 shadow-sm">
        <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-foreground">Access Restricted</h2>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Faculty assessment criteria, rubric scoring, and evaluation consoles are reserved for course lecturers.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-accent text-accent-foreground hover:bg-accent/90 transition-colors"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-[1100px] mx-auto py-3 px-2.5 sm:px-4">
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="proj-card mb-4 border-emerald-500/40 bg-emerald-950/20 text-emerald-300 flex items-center justify-between text-xs p-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <b className="font-semibold">{toastMessage}</b>
          </div>
          <button
            onClick={() => setToastMessage("")}
            className="text-emerald-400 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {/* Screen Router */}
      {isFinalizeView && currentProject ? (
        renderFinalizeView()
      ) : selectedTarget && currentProject ? (
        renderDetailView()
      ) : selectedProjectId && currentProject ? (
        renderTargetsView()
      ) : selectedCourse ? (
        renderProjectsView()
      ) : selectedBatch ? (
        renderCoursesView()
      ) : (
        renderBatchesView()
      )}
    </div>
  );
}
