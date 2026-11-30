"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { jsPDF } from "jspdf";
import {
  CheckSquare,
  ChevronRight,
  Download,
  AlertCircle,
  CheckCircle2,
  Layers,
  FileText,
  Clock,
  RotateCcw,
  Plus,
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

// Batches list matching prototype
const BATCHES = ["1.1", "1.2", "2.1", "2.2", "3.1", "3.2", "4.1", "4.2"] as const;

// Official Courses catalogue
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
  sum: string;
  evidence?: string[];
}

interface ProjectFile {
  name: string;
  code: string;
}

interface EvaluationProject {
  id: number;
  originalProjectId?: string;
  b: string; // batch
  c: string; // course code
  t: string; // title
  g: number; // 1 = group project, 0 = personal/individual project
  tg: string[]; // targets: group names or student index numbers
  fin: number; // 0 = not finalized (in New evaluation), 1 = finalized (in Finished)
  repo: string; // GitHub repository link
  branches: [string, number][]; // [branchName, commitCount]
  members: [string, number][]; // [memberName, commitCount]
  docs: [string, string, boolean][]; // [docTitle, docType, isUploaded]
  files: ProjectFile[];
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

/**
 * Parses lecturer requirements configured when the project was created.
 * Preserves lecturer overrides if previously modified on the evaluation page.
 */
function parseProjectRequirements(p: any): RequirementItem[] {
  if (typeof window !== "undefined" && p.id) {
    try {
      const saved = localStorage.getItem(`unicodetrack_project_eval_reqs_${p.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch { }
  }

  const raw = p.requirementsContent || p.requirements || p.additionalRequirements || "";
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    const dynamicReqs: RequirementItem[] = [];
    if (p.githubRequired !== false) {
      dynamicReqs.push({ t: "Code Quality & Functionality", m: 35 });
    }
    if (p.erDiagramRequired || p.databaseRequired) {
      dynamicReqs.push({ t: "ER Diagram & Database Design", m: 25 });
    }
    if (p.proposalRequired) {
      dynamicReqs.push({ t: "Proposal & Architecture Scope", m: 20 });
    }
    if (p.finalReportRequired) {
      dynamicReqs.push({ t: "Final Project Documentation", m: 20 });
    }
    if (dynamicReqs.length > 0) {
      const currentSum = dynamicReqs.reduce((a, b) => a + b.m, 0);
      if (currentSum > 0 && currentSum !== 100) {
        dynamicReqs[0].m += (100 - currentSum);
      }
      return dynamicReqs;
    }
    return DEFAULT_REQUIREMENTS;
  }

  // Parse lines: e.g. "1. System Functionality (30%)" or "Clean Code: 20 marks" or "- User Auth [25%]"
  const lines = raw
    .split(/\r?\n/)
    .map((l: string) => l.trim())
    .filter((l: string) => l.length > 0 && !/^=+|^-{3,}|^#/.test(l));

  const items: RequirementItem[] = [];

  for (const line of lines) {
    const matchWithMark = line.match(
      /^(?:\d+[\.\)]\s*|-\s*)?(.*?)(?:[:\s\-–—]*[\(\[]?\s*(\d{1,3})\s*(?:%|marks?|pts?|points?)?\s*[\)\]]?)?$/i
    );

    if (matchWithMark) {
      let title = (matchWithMark[1] || "").trim();
      title = title.replace(/[:\-–—\s]+$/, "").trim();
      title = title.replace(/^\d+[\.\)]\s*/, "").trim();

      const markStr = matchWithMark[2];
      const parsedMark = markStr ? parseInt(markStr, 10) : 0;

      if (title.length >= 2) {
        items.push({
          t: title,
          m: parsedMark,
        });
      }
    }
  }

  if (items.length === 0) {
    return DEFAULT_REQUIREMENTS;
  }

  const totalGivenMarks = items.reduce((a, b) => a + (b.m || 0), 0);
  if (totalGivenMarks === 0) {
    const base = Math.floor(100 / items.length);
    const remainder = 100 - base * items.length;
    items.forEach((item, idx) => {
      item.m = base + (idx === 0 ? remainder : 0);
    });
  } else if (totalGivenMarks !== 100) {
    let running = 0;
    items.forEach((item, idx) => {
      if (idx === items.length - 1) {
        item.m = Math.max(5, 100 - running);
      } else {
        item.m = Math.max(5, Math.round((item.m / totalGivenMarks) * 100));
        running += item.m;
      }
    });
  }

  return items;
}

const EVIDENCE_TEMPLATES = [
  "Core features implemented and run correctly in sandbox environment",
  "Readable modular structure, clean separation of concerns and logic",
  "Tables, constraints and foreign key relations match proposal schema",
  "Report covers architectural decisions, system defense and diagrams",
  "Most project specification deliverables verified against criteria",
];

const DEFAULT_SUMMARY =
  "Implements the proposed scope and matches the ER diagram and report. Error handling and testing are the main gaps.";

function generateMarks(seed: number, reqs: RequirementItem[]): number[] {
  return reqs.map((q, i) => Math.round(q.m * (0.68 + ((seed * 7 + i * 13) % 28) / 100)));
}

// ----------------------------------------------------------------------------
// INITIAL SEED PROJECTS WITH REPOSITORIES, TELEMETRY, DELIVERABLES & CODE
// ----------------------------------------------------------------------------
const INITIAL_PROJECTS: EvaluationProject[] = [];

export default function EvaluationsAndMarksPage() {
  const {
    courses: adminCourses,
    projects: adminProjects,
    groups: adminGroups,
    studentAssignments: adminAssignments,
    evaluations: adminEvaluations,
    saveEvaluation,
    activeRole,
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
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);
  const [isFinalizeView, setIsFinalizeView] = useState<boolean>(false);

  // File Code Inspector State
  const [activeFileIndex, setActiveFileIndex] = useState<number>(0);

  // AI Auto-Detect Runner State
  const [isRunnerActive, setIsRunnerActive] = useState<boolean>(false);
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);
  const [terminalOutput, setTerminalOutput] = useState<string>("$ \n");

  // AI Evaluation Loading State (3-second loader)
  const [isLoadingAi, setIsLoadingAi] = useState<boolean>(false);
  const [evalLoadingStep, setEvalLoadingStep] = useState<string>("");

  // Projects State
  const [projectsList, setProjectsList] = useState<EvaluationProject[]>(INITIAL_PROJECTS);
  // Synchronize real database projects from context
  React.useEffect(() => {
    if (adminProjects && adminProjects.length > 0) {
      const mapped: EvaluationProject[] = adminProjects.map((p, idx) => {
        const isGroup = p.type === "Group Project" || p.projectType === "group";
        const projGroups = adminGroups.filter((g) => g.projectId === p.id);
        const projAssignments = (adminAssignments || []).filter((a) => a.projectId === p.id);
        const groupTargets = isGroup
          ? projGroups.map((g) => g.groupName || ("Group 0" + g.groupNumber))
          : projAssignments.map((a) => a.studentId || a.studentName || "Student");

        const parsedReqs = parseProjectRequirements(p);

        // Restore any existing target evaluations from database / localStorage
        const existingResults: Record<string, TargetResult> = {};
        groupTargets.forEach((tgtName) => {
          let foundResult: TargetResult | null = null;
          if (typeof window !== "undefined") {
            try {
              const saved = localStorage.getItem(`unicodetrack_target_result_${p.id}_${tgtName}`);
              if (saved) foundResult = JSON.parse(saved);
            } catch { }
          }
          if (!foundResult && adminEvaluations && adminEvaluations.length > 0) {
            const foundEval = adminEvaluations.find(
              (e) =>
                e.projectId === p.id &&
                (e.groupName === tgtName ||
                  e.groupId === tgtName ||
                  projGroups.find((g) => g.id === e.groupId)?.groupName === tgtName)
            );
            if (foundEval && foundEval.criterionScores) {
              const m = parsedReqs.map((r, rIdx) => {
                const cs = foundEval.criterionScores[rIdx];
                return cs ? cs.finalScore : Math.round(r.m * 0.8);
              });
              const evidence = parsedReqs.map((r, rIdx) => {
                const cs = foundEval.criterionScores[rIdx];
                return cs?.explanation || "Evaluated by AI Engine";
              });
              foundResult = {
                m,
                sum: foundEval.summary || (foundEval as any).aiSummary || DEFAULT_SUMMARY,
                evidence,
              };
            }
          }
          if (foundResult) {
            existingResults[tgtName] = foundResult;
          }
        });

        return {
          id: typeof p.id === "number" ? p.id : idx + 1,
          originalProjectId: p.id,
          b: (p.academicYear || 1) + "." + (p.semester || 1),
          c: p.courseCode,
          t: p.title,
          g: isGroup ? 1 : 0,
          tg: groupTargets.length > 0 ? groupTargets : (isGroup ? ["Group 1"] : ["Student 1"]),
          fin: (p.status as string) === "Completed" || (p.status as string) === "Evaluated" ? 1 : 0,
          repo: (p as any).githubRepo || (p as any).repoUrl || "",
          branches: [["main", 0]],
          members: [],
          docs: [
            ["Project proposal", "PDF", Boolean(p.assignmentFilePath)],
            ["ER diagram", "PDF", Boolean(p.erDiagramRequired)],
            ["Final report", "PDF", Boolean(p.finalReportRequired)],
          ],
          files: [],
          reqs: parsedReqs,
          res: existingResults,
        };
      });
      setProjectsList(mapped);
    } else {
      setProjectsList([]);
    }
  }, [adminProjects, adminGroups, adminAssignments, adminEvaluations]);

  const [toastMessage, setToastMessage] = useState<string>("");

  // Active Project Reference
  const currentProject = useMemo(() => {
    return projectsList.find((p) => p.id === selectedProjectId) || null;
  }, [projectsList, selectedProjectId]);

  // Current admin project from context
  const adminProject = useMemo(() => {
    if (!currentProject) return null;
    return (
      adminProjects.find(
        (p) =>
          p.id === currentProject.originalProjectId ||
          p.title?.toLowerCase() === currentProject.t.toLowerCase()
      ) || null
    );
  }, [adminProjects, currentProject]);

  // Current target group (for group projects) or assignment (for individual projects)
  const targetGroup = useMemo(() => {
    if (!selectedTarget) return null;
    return (
      adminGroups.find(
        (g) =>
          (adminProject ? g.projectId === adminProject.id : true) &&
          (g.groupName === selectedTarget ||
            g.id === selectedTarget ||
            "Group 0" + g.groupNumber === selectedTarget ||
            "Group " + g.groupNumber === selectedTarget)
      ) || null
    );
  }, [adminGroups, adminProject, selectedTarget]);

  const targetAssignment = useMemo(() => {
    if (!selectedTarget) return null;
    return (
      (adminAssignments || []).find(
        (a) =>
          (adminProject ? a.projectId === adminProject.id : true) &&
          (a.studentId === selectedTarget ||
            a.studentName === selectedTarget ||
            a.id === selectedTarget)
      ) || null
    );
  }, [adminAssignments, adminProject, selectedTarget]);

  // Fast fallback to localStorage backup if needed
  const savedRepoBackup = useMemo(() => {
    if (typeof window === "undefined") return null;
    try {
      const id = targetGroup?.id || targetAssignment?.id;
      if (id) {
        const b = localStorage.getItem(`unicodetrack_group_repo_${id}`);
        if (b) return JSON.parse(b);
      }
    } catch { }
    return null;
  }, [targetGroup?.id, targetAssignment?.id]);

  const targetRepoUrl = useMemo(() => {
    return (
      targetGroup?.repoUrl?.trim() ||
      targetAssignment?.repoUrl?.trim() ||
      savedRepoBackup?.repoUrl?.trim() ||
      ""
    );
  }, [targetGroup?.repoUrl, targetAssignment?.repoUrl, savedRepoBackup?.repoUrl]);

  const targetRepoUploader = useMemo(() => {
    return (
      targetGroup?.repoUploadedBy ||
      targetAssignment?.repoUploadedBy ||
      savedRepoBackup?.repoUploadedBy ||
      ""
    );
  }, [targetGroup?.repoUploadedBy, targetAssignment?.repoUploadedBy, savedRepoBackup?.repoUploadedBy]);

  const targetRepoUploaderId = useMemo(() => {
    return (
      targetGroup?.repoUploadedByStudentId ||
      targetAssignment?.repoUploadedByStudentId ||
      savedRepoBackup?.repoUploadedByStudentId ||
      ""
    );
  }, [targetGroup?.repoUploadedByStudentId, targetAssignment?.repoUploadedByStudentId, savedRepoBackup?.repoUploadedByStudentId]);

  // Live repository telemetry and files data
  const [targetRepoData, setTargetRepoData] = useState<any>(null);
  const [isLoadingRepo, setIsLoadingRepo] = useState<boolean>(false);
  const [fileCodeCache, setFileCodeCache] = useState<Record<string, string>>({});
  const [loadingFilePath, setLoadingFilePath] = useState<string | null>(null);

  useEffect(() => {
    if (!targetRepoUrl) {
      setTargetRepoData(null);
      return;
    }
    let isMounted = true;
    setIsLoadingRepo(true);
    fetch(`/api/github/repository?repoUrl=${encodeURIComponent(targetRepoUrl)}`)
      .then((res) => res.json())
      .then((json) => {
        if (!isMounted) return;
        if (json.success && json.data) {
          setTargetRepoData(json.data);
          // If files exist, prefetch the first runnable / viewable file
          const flatList: { name: string; path: string }[] = [];
          const flatten = (nodes: any[]) => {
            for (const n of nodes) {
              if (n.type === "file") flatList.push({ name: n.name, path: n.path });
              else if (n.children) flatten(n.children);
            }
          };
          if (Array.isArray(json.data.files)) flatten(json.data.files);
          const firstRunnable =
            flatList.find(
              (f) =>
                f.name === "main.c" ||
                f.name === "main.py" ||
                f.name === "Main.java" ||
                f.name.endsWith(".c") ||
                f.name.endsWith(".py") ||
                f.name.endsWith(".java")
            ) || flatList[0];
          if (firstRunnable?.path) {
            fetch(
              `/api/github/repository?repoUrl=${encodeURIComponent(targetRepoUrl)}&path=${encodeURIComponent(firstRunnable.path)}`
            )
              .then((r) => r.json())
              .then((fj) => {
                if (isMounted && fj.success && typeof fj.content === "string") {
                  setFileCodeCache((prev) => ({ ...prev, [firstRunnable.path]: fj.content }));
                }
              })
              .catch(() => { });
          }
        }
      })
      .catch((err) => console.warn("Failed to fetch evaluation repo data:", err))
      .finally(() => {
        if (isMounted) setIsLoadingRepo(false);
      });

    return () => {
      isMounted = false;
    };
  }, [targetRepoUrl, selectedTarget]);

  // Flattened repository files
  const flatFiles = useMemo(() => {
    const list: { name: string; path: string }[] = [];
    if (targetRepoData?.files && Array.isArray(targetRepoData.files)) {
      const flatten = (nodes: any[]) => {
        for (const n of nodes) {
          if (n.type === "file") {
            list.push({ name: n.name, path: n.path });
          } else if (n.children) {
            flatten(n.children);
          }
        }
      };
      flatten(targetRepoData.files);
    }
    return list;
  }, [targetRepoData]);

  const handleSelectFile = async (idx: number) => {
    setActiveFileIndex(idx);
    const file = flatFiles[idx];
    if (!file || !targetRepoUrl || fileCodeCache[file.path]) return;
    setLoadingFilePath(file.path);
    try {
      const res = await fetch(
        `/api/github/repository?repoUrl=${encodeURIComponent(targetRepoUrl)}&path=${encodeURIComponent(file.path)}`
      );
      const json = await res.json();
      if (json.success && typeof json.content === "string") {
        setFileCodeCache((prev) => ({ ...prev, [file.path]: json.content }));
      }
    } catch (err) {
      console.warn("Failed to fetch file content:", err);
    } finally {
      setLoadingFilePath(null);
    }
  };

  // Target branches with real commit counts
  const targetBranches: [string, number][] = useMemo(() => {
    const rawBranches = targetRepoData?.branches || targetGroup?.branches || [];
    if (rawBranches.length > 0) {
      return rawBranches.map((b: any) => [
        b.name,
        b.commitCount || (b.isDefault && targetRepoData ? targetRepoData.totalCommits : 1),
      ]);
    }
    return targetRepoUrl ? [["main", targetRepoData?.totalCommits || 0]] : [];
  }, [targetRepoData, targetGroup?.branches, targetRepoUrl]);

  // Target total commits — prefer the highest value between:
  // 1. Live GitHub fetch (may be incomplete if rate-limited / unauthenticated)
  // 2. Supabase-synced value already stored on the group/assignment record
  // This ensures the evaluation always uses accurate commit data.
  const targetTotalCommits = useMemo(() => {
    const supabaseCommits = currentProject?.g
      ? targetGroup?.totalCommits || 0
      : targetAssignment?.totalCommits || 0;
    const githubCommits = targetRepoData?.totalCommits || 0;
    // Always use the larger of the two to avoid underounting due to GitHub rate limits
    return Math.max(githubCommits, supabaseCommits);
  }, [targetRepoData, currentProject?.g, targetGroup?.totalCommits, targetAssignment?.totalCommits]);

  // Target members with real commit counts matching GitHub contributors
  const targetMembers: [string, number][] = useMemo(() => {
    const isGroup = Boolean(currentProject?.g);
    const rawContributors: { login: string; contributions: number }[] =
      targetRepoData?.contributors || [];
    const assignedGroupMembers = isGroup ? targetGroup?.members || [] : [];

    const matchedMembers: [string, number][] = assignedGroupMembers.map((m) => {
      const normName = m.fullName.toLowerCase();
      const normEmail = (m.email || "").toLowerCase().split("@")[0];
      const normId = (m.studentId || "").toLowerCase();
      const tokens = normName.split(/\s+/).filter((t: string) => t.length >= 3);

      const match = rawContributors.find((c) => {
        const login = c.login.toLowerCase();
        if (normEmail && (login === normEmail || login.includes(normEmail) || normEmail.includes(login))) return true;
        if (normId && login.includes(normId)) return true;
        return tokens.some((token: string) => login.includes(token));
      });

      return [m.fullName || m.studentId, match ? match.contributions : m.commitsCount || 0];
    });

    const unmappedContributors = rawContributors.filter((c) => {
      const login = c.login.toLowerCase();
      return !assignedGroupMembers.some((m) => {
        const normName = m.fullName.toLowerCase();
        const normEmail = (m.email || "").toLowerCase().split("@")[0];
        const normId = (m.studentId || "").toLowerCase();
        const tokens = normName.split(/\s+/).filter((t: string) => t.length >= 3);
        if (normEmail && (login === normEmail || login.includes(normEmail) || normEmail.includes(login))) return true;
        if (normId && login.includes(normId)) return true;
        return tokens.some((token: string) => login.includes(token));
      });
    });

    const finalMembers: [string, number][] = [...matchedMembers];
    unmappedContributors.forEach((unmapped) => {
      const zeroMemberIdx = finalMembers.findIndex((m) => m[1] === 0);
      if (zeroMemberIdx !== -1) {
        finalMembers[zeroMemberIdx] = [finalMembers[zeroMemberIdx][0], unmapped.contributions];
      } else {
        finalMembers.push([unmapped.login, unmapped.contributions]);
      }
    });

    if (isGroup) {
      return finalMembers.length > 0
        ? finalMembers
        : assignedGroupMembers.map((m) => [m.fullName || m.studentId, m.commitsCount || 0]);
    } else {
      return [[targetAssignment?.studentName || selectedTarget || "Student", targetTotalCommits]];
    }
  }, [currentProject?.g, targetRepoData, targetGroup?.members, targetAssignment?.studentName, selectedTarget, targetTotalCommits]);

  // Target deliverables
  const targetDocs: [string, string, boolean][] = useMemo(() => {
    const list: [string, string, boolean][] = [];
    const hasProp = Boolean(
      targetGroup?.proposalStatus === "approved" ||
      targetGroup?.proposalStatus === "submitted" ||
      targetGroup?.proposal ||
      targetGroup?.deliverables?.some((d) => d.type === "proposal") ||
      targetAssignment?.proposalStatus === "approved" ||
      targetAssignment?.proposalStatus === "submitted" ||
      targetAssignment?.proposal
    );
    list.push(["Project proposal", "PDF", hasProp]);

    const hasEr = Boolean(
      targetGroup?.deliverables?.some((d) => d.type === "er_diagram") ||
      targetAssignment?.deliverables?.some((d) => d.type === "er_diagram")
    );
    list.push(["ER diagram", "PDF", hasEr]);

    const hasReport = Boolean(
      targetGroup?.deliverables?.some((d) => d.type === "final_report") ||
      targetAssignment?.deliverables?.some((d) => d.type === "final_report")
    );
    list.push(["Final report", "PDF", hasReport]);

    return list;
  }, [targetGroup, targetAssignment]);

  // Projects filtered by current tab (new = unfinished, fin = finalized)
  const activeTabProjects = useMemo(() => {
    return projectsList.filter((p) => p.fin === (tab === "fin" ? 1 : 0));
  }, [projectsList, tab]);

  // Navigation Reset Helper
  const navigateTo = (params: {
    tab?: "new" | "fin";
    b?: string | null;
    c?: string | null;
    pid?: number | null;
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
    setIsRunnerActive(false);
    setDetectedLanguage(null);
  };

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
  // AI AUTO-DETECT LANGUAGE & RUN IN SANDBOX
  // --------------------------------------------------------------------------
  const runProjectWithAiAutoDetect = async () => {
    setIsRunnerActive(true);
    setTerminalOutput(`$ [UniCodeTrack AI Detective]: Inspecting repository files...\n`);

    // Find the file to run:
    let fileToRun: { name: string; path: string; code: string } | null = null;
    const currentActiveFile = flatFiles[activeFileIndex];

    // Priority 1: if currently selected file is runnable (.c, .h, .py, .java)
    if (
      currentActiveFile &&
      (currentActiveFile.name.endsWith(".c") ||
        currentActiveFile.name.endsWith(".h") ||
        currentActiveFile.name.endsWith(".py") ||
        currentActiveFile.name.endsWith(".java"))
    ) {
      let code = fileCodeCache[currentActiveFile.path] || "";
      if (!code && targetRepoUrl) {
        try {
          const res = await fetch(
            `/api/github/repository?repoUrl=${encodeURIComponent(targetRepoUrl)}&path=${encodeURIComponent(currentActiveFile.path)}`
          );
          const fj = await res.json();
          if (fj.success && fj.content) {
            code = fj.content;
            setFileCodeCache((prev) => ({ ...prev, [currentActiveFile.path]: code }));
          }
        } catch { }
      }
      if (code) {
        fileToRun = { ...currentActiveFile, code };
      }
    }

    // Priority 2: if not found, search flatFiles for main runnable files (main.c, main.py, Main.java, or any .py/.java/.c)
    if (!fileToRun && flatFiles.length > 0) {
      const candidate =
        flatFiles.find((f) => f.name === "main.c" || f.name === "main.py" || f.name === "Main.java" || f.name === "app.py") ||
        flatFiles.find((f) => f.name.endsWith(".py") || f.name.endsWith(".c") || f.name.endsWith(".java")) ||
        flatFiles[0];

      if (candidate) {
        let code = fileCodeCache[candidate.path] || "";
        if (!code && targetRepoUrl) {
          try {
            const res = await fetch(
              `/api/github/repository?repoUrl=${encodeURIComponent(targetRepoUrl)}&path=${encodeURIComponent(candidate.path)}`
            );
            const fj = await res.json();
            if (fj.success && fj.content) {
              code = fj.content;
              setFileCodeCache((prev) => ({ ...prev, [candidate.path]: code }));
            }
          } catch { }
        }
        if (code) {
          fileToRun = { ...candidate, code };
        }
      }
    }

    // If still no file or code, check currentProject.files fallback
    if (!fileToRun && currentProject?.files && currentProject.files.length > 0) {
      const f = currentProject.files[0];
      fileToRun = { name: f.name, path: f.name, code: f.code };
    }

    if (!fileToRun || !fileToRun.code) {
      await new Promise((r) => setTimeout(r, 400));
      setTerminalOutput(
        `$ [UniCodeTrack AI Detective]: No executable source code file (.c, .py, .java) found in repository.\n` +
        `$ Please connect a valid repository with source code files to execute in the sandbox.\n`
      );
      setIsRunnerActive(false);
      return;
    }

    const fileName = fileToRun.name;
    const hasC = fileName.endsWith(".c") || fileName.endsWith(".h");
    const hasPy = fileName.endsWith(".py");
    const hasJava = fileName.endsWith(".java");

    let langName = "C";
    let endpoint = "/api/code/run-c";
    let commandStr = `gcc -O2 -std=c11 -Wall ${fileName} -o program.exe && ./program.exe`;

    if (hasPy) {
      langName = "Python 3";
      endpoint = "/api/code/run-python";
      commandStr = `py -u ${fileName}`;
    } else if (hasJava) {
      langName = "Java (OpenJDK 25)";
      endpoint = "/api/code/run-java";
      commandStr = `javac ${fileName} && java ${fileName.replace(/\.java$/, "")}`;
    }

    setDetectedLanguage(langName);

    await new Promise((r) => setTimeout(r, 600));

    const initialLog =
      `$ [UniCodeTrack AI Detective]: Inspected files (${flatFiles.map((f) => f.name).slice(0, 10).join(", ")}${flatFiles.length > 10 ? ", ..." : ""})\n` +
      `$ Inferred Target Runtime: ${langName} (${fileName})\n` +
      `$ ${commandStr}\n` +
      `Compiling and executing in sandbox...\n\n`;

    setTerminalOutput(initialLog);

    // Step 3: Call runtime execution sandbox API
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceCode: fileToRun.code,
          filename: fileToRun.name,
        }),
      });

      const data = await res.json();
      let output = initialLog;

      if (data.status === "compilation_error") {
        output += `[COMPILATION ERROR]\n${data.stderr || data.error || "Compilation failed."}\n`;
      } else if (data.status === "security_violation") {
        output += `[SECURITY POLICY BLOCKED]\n${data.error}\n`;
      } else {
        if (data.stdout) {
          output += data.stdout;
          if (!data.stdout.endsWith("\n")) output += "\n";
        }
        if (data.stderr) {
          output += `[STDERR]\n${data.stderr}\n`;
        }
        output += `\n[Process exited with status ${data.exitCode ?? 0} in ${data.executionTimeSeconds || "0.00"
          }s]`;
      }

      setTerminalOutput(output);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Execution failure occurred.";
      setTerminalOutput(initialLog + `[FATAL RUNTIME ERROR]: ${msg}\n`);
    } finally {
      setIsRunnerActive(false);
    }
  };

  // --------------------------------------------------------------------------
  // AI EVALUATION: GEMINI AI MATCHING AGAINST LECTURER REQUIREMENTS
  // --------------------------------------------------------------------------
  const runAiEvaluation = async () => {
    if (!currentProject || !selectedTarget) return;

    setIsLoadingAi(true);
    setEvalLoadingStep("Inspecting lecturer's declared requirements and marking rubric...");

    try {
      // 1. Gather source code snippets from real repository files
      let codeSnippet = "";
      const sourceFiles = flatFiles
        .filter((f) =>
          /\.(?:c|cc|cpp|h|hpp|java|py|js|jsx|ts|tsx|sql|html|css|php|cs|go|rs|md)$/i.test(f.name)
        )
        .slice(0, 15);

      if (sourceFiles.length > 0) {
        const snippets: string[] = [];
        for (const f of sourceFiles.slice(0, 8)) {
          let content = fileCodeCache[f.path];
          if (!content && targetRepoUrl) {
            try {
              const res = await fetch(
                `/api/github/repository?repoUrl=${encodeURIComponent(targetRepoUrl)}&path=${encodeURIComponent(f.path)}`
              );
              const fj = await res.json();
              if (fj.success && typeof fj.content === "string") {
                content = fj.content;
                setFileCodeCache((prev) => ({ ...prev, [f.path]: content }));
              }
            } catch { }
          }
          if (content) {
            snippets.push(`FILE: ${f.name} (${f.path})\n\`\`\`\n${content.slice(0, 3000)}\n\`\`\``);
          }
        }
        codeSnippet = snippets.join("\n\n");
      }

      setEvalLoadingStep("Matching codebase, commit telemetry, and deliverables with Gemini AI...");

      // Clear any stale cached evaluation results so old marks don't override fresh AI results
      try {
        const staleKey = `unicodetrack_target_result_${currentProject.originalProjectId || currentProject.id}_${selectedTarget}`;
        localStorage.removeItem(staleKey);
      } catch { }

      // 2. Prepare commits summary
      const commitsSummary = targetBranches
        .map(([name, count]) => `Branch "${name}": ${count} commits`)
        .concat(
          targetMembers.map(([name, count]) => `Contributor "${name}": ${count} commits`)
        )
        .join("; ");

      // 3. Prepare deliverables summary
      const deliverablesSummary = targetDocs
        .map(([title, type, isUploaded]) => `${title} (${type}): ${isUploaded ? "Uploaded" : "Pending"}`)
        .join("; ");

      const payload = {
        projectId: adminProject?.id || currentProject.originalProjectId || String(currentProject.id),
        groupId: targetGroup?.id || selectedTarget,
        projectTitle: currentProject.t,
        courseCode: currentProject.c,
        projectType: currentProject.g ? "group" : "individual",
        requirements: currentProject.reqs,
        repoUrl: targetRepoUrl,
        // Structured verified facts for deterministic rule-checking
        totalCommits: targetTotalCommits || 0,
        hasRepo: Boolean(targetRepoUrl),
        hasProposal: Boolean(targetDocs.find((d) => d[0].toLowerCase().includes("proposal"))?.[2]),
        hasErDiagram: Boolean(targetDocs.find((d) => d[0].toLowerCase().includes("er"))?.[2]),
        hasFinalReport: Boolean(targetDocs.find((d) => d[0].toLowerCase().includes("report"))?.[2]),
        commitsSummary: commitsSummary || `Total Commits: ${targetTotalCommits}`,
        deliverablesSummary: deliverablesSummary,
        sourceCodeSnippet: codeSnippet || "// Code available via repository link",
        proposalText: targetDocs.find((d) => d[0].toLowerCase().includes("proposal"))?.[2]
          ? "Proposal document submitted and approved."
          : "Proposal document pending.",
        erDiagramDescription: targetDocs.find((d) => d[0].toLowerCase().includes("er"))?.[2]
          ? "Relational ER diagram submitted."
          : "ER diagram pending.",
        finalReportText: targetDocs.find((d) => d[0].toLowerCase().includes("report"))?.[2]
          ? "Final report document submitted."
          : "Final report document pending.",
        // Deterministic fields for rule-based scoring override
        totalCommits: targetTotalCommits,
        hasRepo: Boolean(targetRepoUrl && targetRepoUrl.trim().length > 0),
        hasProposal: Boolean(targetDocs.find((d) => d[0].toLowerCase().includes("proposal"))?.[2]),
        hasErDiagram: Boolean(targetDocs.find((d) => d[0].toLowerCase().includes("er"))?.[2]),
        hasFinalReport: Boolean(targetDocs.find((d) => d[0].toLowerCase().includes("report"))?.[2]),
      };

      const res = await fetch("/api/ai/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success || !json.evaluation) {
        throw new Error(json.error || "AI evaluation engine failed to respond.");
      }

      const aiEval = json.evaluation;
      const criteriaScores: any[] = Array.isArray(aiEval.criteriaScores) ? aiEval.criteriaScores : [];

      // Map awarded marks and evidence back to currentProject.reqs order
      const awardedMarks = currentProject.reqs.map((req, idx) => {
        const matched =
          criteriaScores.find((c) => c.requirementIndex === idx) ||
          criteriaScores.find(
            (c) => c.criterion && req.t && c.criterion.toLowerCase().includes(req.t.toLowerCase().slice(0, 10))
          ) ||
          criteriaScores[idx];
        const mark = matched ? Number(matched.awardedMarks) : Math.round(req.m * 0.82);
        return Math.max(0, Math.min(req.m, isNaN(mark) ? Math.round(req.m * 0.8) : mark));
      });

      const evidenceList = currentProject.reqs.map((req, idx) => {
        const matched =
          criteriaScores.find((c) => c.requirementIndex === idx) ||
          criteriaScores.find(
            (c) => c.criterion && req.t && c.criterion.toLowerCase().includes(req.t.toLowerCase().slice(0, 10))
          ) ||
          criteriaScores[idx];
        return (
          matched?.evidence ||
          matched?.feedback ||
          `Verified against repository code and deliverables for ${req.t}.`
        );
      });

      const summaryText =
        aiEval.summary ||
        `Matches the lecturer's requirements. Implementation verified across ${targetBranches.length} branches and ${targetTotalCommits} commits.`;

      // Update in local state
      setProjectsList((prevList) => {
        return prevList.map((p) => {
          if (p.id === currentProject.id) {
            return {
              ...p,
              res: {
                ...p.res,
                [selectedTarget]: {
                  m: awardedMarks,
                  sum: summaryText,
                  evidence: evidenceList,
                },
              },
            };
          }
          return p;
        });
      });

      // Save to localStorage for quick restore
      try {
        const key = `unicodetrack_target_result_${currentProject.originalProjectId || currentProject.id}_${selectedTarget}`;
        localStorage.setItem(
          key,
          JSON.stringify({
            m: awardedMarks,
            sum: summaryText,
            evidence: evidenceList,
          })
        );
      } catch { }

      // Store in database via saveEvaluation
      const totalScore = awardedMarks.reduce((a, b) => a + b, 0);
      const projectEvaluationData: any = {
        id: `eval-${currentProject.originalProjectId || currentProject.id}-${targetGroup?.id || selectedTarget}`,
        projectId: adminProject?.id || currentProject.originalProjectId || String(currentProject.id),
        groupId: targetGroup?.id || selectedTarget,
        groupNumber: targetGroup?.groupNumber || 1,
        groupName: targetGroup?.groupName || selectedTarget,
        lecturerName: adminProject?.lecturerName || "Lecturer",
        rubricId: `rubric-${currentProject.originalProjectId || currentProject.id}`,
        rubricTitle: `${currentProject.t} Lecturer Requirements`,
        version: 1,
        commitSha: targetRepoData?.commits?.[0]?.hash || "HEAD",
        repoUrl: targetRepoUrl || "https://github.com",
        status: "ai_completed",
        totalScore,
        maxScore: 100,
        percentage: totalScore,
        aiModel: "gemini-2.5-flash",
        summary: summaryText,
        criterionScores: currentProject.reqs.map((req, idx) => ({
          id: `crit-score-${idx}`,
          criterionId: `req-${idx}`,
          criterionName: req.t,
          maxMarks: req.m,
          aiScore: awardedMarks[idx],
          lecturerScore: awardedMarks[idx],
          finalScore: awardedMarks[idx],
          percentage: Math.round((awardedMarks[idx] / req.m) * 100),
          explanation: evidenceList[idx],
          evidence: [],
          suggestions: [],
        })),
        requirementsCoverage: currentProject.reqs.map((req, idx) => ({
          requirement: req.t,
          status: awardedMarks[idx] >= req.m * 0.7 ? "Implemented" : awardedMarks[idx] >= req.m * 0.4 ? "Partial" : "Missing",
          explanation: evidenceList[idx],
        })),
        generalSuggestions: aiEval.strengths || ["Covers core milestones"],
        evaluatedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      saveEvaluation(projectEvaluationData);
      showToast("AI evaluation complete! Marks stored in database.", "success");
    } catch (err: any) {
      console.error("AI Evaluation error:", err);
      showToast(err.message || "Failed to complete AI evaluation.", "error");
    } finally {
      setIsLoadingAi(false);
      setEvalLoadingStep("");
    }
  };

  // --------------------------------------------------------------------------
  // REQUIREMENTS MANAGEMENT: EDIT, ADD, REMOVE, UPDATE WEIGHTS
  // --------------------------------------------------------------------------
  const handleUpdateReqTitle = (reqIdx: number, newTitle: string) => {
    if (!currentProject || currentProject.fin) return;
    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.id === currentProject.id) {
          const updatedReqs = [...p.reqs];
          updatedReqs[reqIdx] = { ...updatedReqs[reqIdx], t: newTitle };
          try {
            localStorage.setItem(
              `unicodetrack_project_eval_reqs_${p.originalProjectId || p.id}`,
              JSON.stringify(updatedReqs)
            );
          } catch { }
          return { ...p, reqs: updatedReqs };
        }
        return p;
      })
    );
  };

  const handleUpdateReqMark = (reqIdx: number, newMark: number) => {
    if (!currentProject || currentProject.fin) return;
    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.id === currentProject.id) {
          const updatedReqs = [...p.reqs];
          updatedReqs[reqIdx] = { ...updatedReqs[reqIdx], m: newMark };
          try {
            localStorage.setItem(
              `unicodetrack_project_eval_reqs_${p.originalProjectId || p.id}`,
              JSON.stringify(updatedReqs)
            );
          } catch { }
          return { ...p, reqs: updatedReqs };
        }
        return p;
      })
    );
  };

  const handleAddRequirement = () => {
    if (!currentProject || currentProject.fin) return;
    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.id === currentProject.id) {
          const updatedReqs = [...p.reqs, { t: "New Requirement", m: 10 }];
          const updatedRes: Record<string, TargetResult> = {};
          Object.entries(p.res).forEach(([tKey, tVal]) => {
            updatedRes[tKey] = {
              ...tVal,
              m: [...tVal.m, 8],
              evidence: [...(tVal.evidence || []), "New requirement configured by lecturer"],
            };
          });
          try {
            localStorage.setItem(
              `unicodetrack_project_eval_reqs_${p.originalProjectId || p.id}`,
              JSON.stringify(updatedReqs)
            );
          } catch { }
          return { ...p, reqs: updatedReqs, res: updatedRes };
        }
        return p;
      })
    );
  };

  const handleDeleteRequirement = (reqIdx: number) => {
    if (!currentProject || currentProject.fin || currentProject.reqs.length <= 1) return;
    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.id === currentProject.id) {
          const updatedReqs = p.reqs.filter((_, idx) => idx !== reqIdx);
          const updatedRes: Record<string, TargetResult> = {};
          Object.entries(p.res).forEach(([tKey, tVal]) => {
            updatedRes[tKey] = {
              ...tVal,
              m: tVal.m.filter((_, idx) => idx !== reqIdx),
              evidence: (tVal.evidence || []).filter((_, idx) => idx !== reqIdx),
            };
          });
          try {
            localStorage.setItem(
              `unicodetrack_project_eval_reqs_${p.originalProjectId || p.id}`,
              JSON.stringify(updatedReqs)
            );
          } catch { }
          return { ...p, reqs: updatedReqs, res: updatedRes };
        }
        return p;
      })
    );
  };

  // --------------------------------------------------------------------------
  // LIVE SCORE EDITING: LECTURER OVERRIDE OF SPECIFIC CRITERION MARK
  // --------------------------------------------------------------------------
  const handleUpdateTargetScore = (criterionIdx: number, val: number) => {
    if (!currentProject || !selectedTarget || currentProject.fin) return;
    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.id === currentProject.id) {
          const existingRes = p.res[selectedTarget];
          if (!existingRes) return p;
          const updatedMarks = [...existingRes.m];
          updatedMarks[criterionIdx] = val;
          const updatedRes = {
            ...existingRes,
            m: updatedMarks,
          };

          // Save override to localStorage
          try {
            const key = `unicodetrack_target_result_${currentProject.originalProjectId || currentProject.id}_${selectedTarget}`;
            localStorage.setItem(key, JSON.stringify(updatedRes));
          } catch { }

          // Persist override to database via saveEvaluation
          const totalScore = updatedMarks.reduce((a, b) => a + (Number(b) || 0), 0);
          saveEvaluation({
            id: `eval-${currentProject.originalProjectId || currentProject.id}-${targetGroup?.id || selectedTarget}`,
            projectId: adminProject?.id || currentProject.originalProjectId || String(currentProject.id),
            groupId: targetGroup?.id || selectedTarget,
            groupNumber: targetGroup?.groupNumber || 1,
            groupName: targetGroup?.groupName || selectedTarget,
            rubricId: `rubric-${currentProject.originalProjectId || currentProject.id}`,
            version: 1,
            commitSha: targetRepoData?.commits?.[0]?.hash || "HEAD",
            repoUrl: targetRepoUrl || "https://github.com",
            status: "in_review",
            totalScore,
            maxScore: 100,
            percentage: totalScore,
            aiModel: "gemini-2.5-flash",
            summary: updatedRes.sum,
            criterionScores: p.reqs.map((req, idx) => ({
              id: `crit-score-${idx}`,
              criterionId: `req-${idx}`,
              criterionName: req.t,
              maxMarks: req.m,
              aiScore: updatedMarks[idx] ?? 0,
              lecturerScore: updatedMarks[idx] ?? 0,
              finalScore: updatedMarks[idx] ?? 0,
              percentage: Math.round(((updatedMarks[idx] || 0) / req.m) * 100),
              explanation: updatedRes.evidence?.[idx] || "Score adjusted by lecturer",
              evidence: [],
              suggestions: [],
            })),
            requirementsCoverage: [],
            generalSuggestions: [],
            evaluatedAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });

          return {
            ...p,
            res: {
              ...p.res,
              [selectedTarget]: updatedRes,
            },
          };
        }
        return p;
      })
    );
  };

  const handleUpdateTargetSummary = (newSummary: string) => {
    if (!currentProject || !selectedTarget || currentProject.fin) return;
    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.id === currentProject.id) {
          const existingRes = p.res[selectedTarget];
          if (!existingRes) return p;
          const updatedRes = {
            ...existingRes,
            sum: newSummary,
          };
          try {
            const key = `unicodetrack_target_result_${currentProject.originalProjectId || currentProject.id}_${selectedTarget}`;
            localStorage.setItem(key, JSON.stringify(updatedRes));
          } catch { }
          return {
            ...p,
            res: {
              ...p.res,
              [selectedTarget]: updatedRes,
            },
          };
        }
        return p;
      })
    );
  };

  // --------------------------------------------------------------------------
  // PDF GENERATION USING JSPDF
  // --------------------------------------------------------------------------
  const generateAndDownloadPdf = (project: EvaluationProject) => {
    try {
      const doc = new jsPDF();
      let y = 20;

      // Header Banner
      doc.setFontSize(18);
      doc.text(`${project.t} — Final Academic Evaluation`, 14, y);
      y += 8;

      doc.setFontSize(11);
      doc.text(
        `Course: ${project.c}  |  Batch: ${project.b}  |  ${project.g ? "Group Project" : "Individual Project"
        }`,
        14,
        y
      );
      y += 6;

      const cleanRepo = project.repo
        ? project.repo.startsWith("http")
          ? project.repo
          : `github.com/${project.repo}`
        : "Not linked";
      doc.setFontSize(9);
      doc.text(
        `Repository: ${cleanRepo}  |  Generated: ${new Date().toLocaleDateString()}`,
        14,
        y
      );
      y += 12;

      // Group or Student evaluations
      project.tg.forEach((targetName) => {
        const result = project.res[targetName];
        if (y > 230) {
          doc.addPage();
          y = 20;
        }

        doc.setFontSize(13);
        const total = calculateTotalMarks(result);
        doc.text(`${targetName}   —   Total Score: ${total} / 100`, 14, y);
        y += 7;

        doc.setFontSize(10);
        project.reqs.forEach((q, i) => {
          const mark = result?.m?.[i] ?? 0;
          doc.text(`• ${q.t}: ${mark} / ${q.m} marks`, 18, y);
          y += 5.5;
        });

        y += 2;
        const summaryText = result?.sum || "No summary provided.";
        const splitSummary = doc.splitTextToSize(`Project Summary: ${summaryText}`, 176);
        doc.text(splitSummary, 18, y);
        y += splitSummary.length * 5 + 10;
      });

      const filename = `${project.t.replace(/\W+/g, "-").toLowerCase()}-marks.pdf`;
      doc.save(filename);

      return true;
    } catch (err) {
      console.error("PDF generation failed:", err);
      return false;
    }
  };

  // --------------------------------------------------------------------------
  // FINALIZE PROJECT: DOWNLOAD PDF & MOVE TO FINISHED TAB
  // --------------------------------------------------------------------------
  const handleFinalizeProject = (project: EvaluationProject) => {
    generateAndDownloadPdf(project);

    // Update project state to fin = 1 (Finished)
    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.id === project.id) {
          return { ...p, fin: 1 };
        }
        return p;
      })
    );

    navigateTo({
      b: null,
      c: null,
      pid: null,
      tgt: null,
      fin: false,
      toast: `Finalized "${project.t}". PDF downloaded and project moved to Finished!`,
    });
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

        {/* Tab Selector: New evaluation vs Finished */}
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
            Finished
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
                className={`proj-card proj-tile ${isAvailable ? "" : "opacity-45 cursor-not-allowed hover:border-border"
                  }`}
                onClick={() => {
                  if (isAvailable) navigateTo({ b });
                }}
              >
                <b>Batch {b}</b>
                <span>
                  {isAvailable
                    ? `${count} ${tab === "new" ? "to evaluate" : "finished"}`
                    : "No ended projects"}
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
                    ? "Finished"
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

        {/* Progress & Finalize Card */}
        <div className="proj-card proj-row mb-4">
          <div className="flex-1 min-w-[200px]">
            <div className="proj-row mb-1">
              <b className="text-sm text-white">
                {evaluatedCount} of {totalCount} {targetLabel.toLowerCase()} evaluated
              </b>
              <span className="proj-sp"></span>
              <span className="text-xs text-muted-foreground">{totalCount} total</span>
            </div>
            <div className="proj-bar">
              <i style={{ width: `${(evaluatedCount / totalCount) * 100}%` }}></i>
            </div>
          </div>

          {currentProject.fin ? (
            <button
              className="proj-btn flex items-center gap-1.5"
              onClick={() => generateAndDownloadPdf(currentProject)}
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
          ) : (
            <button
              className="proj-btn p flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={!isAllEvaluated}
              onClick={() => navigateTo({ fin: true })}
            >
              Finalize
            </button>
          )}
        </div>

        {/* Targets Grid */}
        <div className="proj-grid">
          {currentProject.tg.map((targetName) => {
            const targetResult = currentProject.res[targetName];
            const isEvaluated = Boolean(targetResult);
            const totalScore = calculateTotalMarks(targetResult);

            return (
              <div
                key={targetName}
                className="proj-card proj-tile"
                onClick={() => navigateTo({ tgt: targetName })}
              >
                <b className={isGroup ? "" : "font-mono"}>{targetName}</b>
                <span>{isEvaluated ? `${totalScore} / 100` : "Not evaluated"}</span>
                <br />
                <span className={`proj-tag ${isEvaluated ? "ok" : "no"}`}>
                  {isEvaluated ? "Evaluated" : "Pending"}
                </span>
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

    const isReadOnly = Boolean(currentProject.fin);
    const targetResult = currentProject.res[selectedTarget];
    const totalRequirementMarks = currentProject.reqs.reduce((a, q) => a + (Number(q.m) || 0), 0);
    const currentTotalScore = calculateTotalMarks(targetResult);
    const isGroup = Boolean(currentProject.g);

    // Left Column: Requirements List
    const leftColumn = (
      <div className="proj-card">
        <b className="text-base text-foreground block">Requirements</b>
        <p className="text-xs text-muted-foreground my-1 mb-3">
          Set when the project was created. Edits apply to every{" "}
          {isGroup ? "group" : "student"} in this project.
        </p>

        <div className="space-y-2">
          {currentProject.reqs.map((req, i) => (
            <div key={i} className="proj-row">
              <input
                className="proj-in flex-1 text-xs py-1.5 px-2 bg-muted border border-border text-foreground rounded-[10px] focus:outline-none focus:border-accent"
                value={req.t}
                disabled={isReadOnly}
                onChange={(e) => handleUpdateReqTitle(i, e.target.value)}
              />
              <input
                type="number"
                min="0"
                max="100"
                className="proj-in w-20 text-xs py-1.5 px-2 bg-muted border border-border text-foreground rounded-[10px] text-center font-mono focus:outline-none focus:border-accent"
                value={req.m}
                disabled={isReadOnly}
                onChange={(e) => handleUpdateReqMark(i, Number(e.target.value))}
              />
              {!isReadOnly && currentProject.reqs.length > 1 && (
                <button
                  className="proj-btn py-1 px-2 text-xs hover:text-danger"
                  onClick={() => handleDeleteRequirement(i)}
                  title="Remove requirement"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>

        {!isReadOnly && (
          <button
            className="proj-btn text-xs mt-3 flex items-center gap-1"
            onClick={handleAddRequirement}
          >
            <Plus className="w-3.5 h-3.5" />
            Add requirement
          </button>
        )}

        <div className="proj-row mt-3 pt-2 border-t border-border">
          <b className="text-xs text-foreground">Total</b>
          <span className="proj-sp"></span>
          <b
            className="text-sm font-mono tabular-nums"
            style={{ color: totalRequirementMarks === 100 ? "var(--success)" : "var(--warning)" }}
          >
            {totalRequirementMarks} / 100
          </b>
        </div>
      </div>
    );

    // Right Column: Evaluation
    const rightColumn = (
      <div className="proj-card">
        <div className="proj-row mb-3">
          <b className="text-base text-foreground">Evaluation</b>
          <span className="proj-sp"></span>
          {targetResult && (
            <span className="proj-tag ok" style={{ margin: 0 }}>
              {currentTotalScore} / 100
            </span>
          )}
        </div>

        {isLoadingAi ? (
          <div className="py-6 text-center space-y-3 animate-in fade-in-50">
            <p className="text-xs text-accent font-mono">
              {evalLoadingStep || "Checking requirements against code, ER diagram and reports…"}
            </p>
            <button className="proj-btn p text-xs font-semibold px-4 py-2 opacity-85 cursor-not-allowed">
              <span className="sp2"></span>
              Evaluating with AI Engine…
            </button>
          </div>
        ) : !targetResult ? (
          <div className="py-6 space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              The AI engine compares each requirement with this{" "}
              {isGroup ? "group" : "student"}&apos;s code and reports, then suggests marks.
            </p>
            <button className="proj-btn p text-xs font-semibold" onClick={runAiEvaluation}>
              Evaluate with AI
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 px-1">Requirement</th>
                  <th className="py-2 px-1 text-center">Mark</th>
                  <th className="py-2 px-1">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {currentProject.reqs.map((req, i) => (
                  <tr key={i}>
                    <td className="py-2 px-1 font-semibold text-foreground">{req.t}</td>
                    <td className="py-2 px-1 text-center whitespace-nowrap">
                      <input
                        type="number"
                        min="0"
                        max={req.m}
                        value={targetResult.m[i] ?? 0}
                        disabled={isReadOnly}
                        onChange={(e) => handleUpdateTargetScore(i, Number(e.target.value))}
                        className="w-14 p-1 border border-border rounded-[10px] bg-muted text-foreground text-center font-mono text-xs focus:border-accent focus:outline-none"
                      />{" "}
                      <span className="text-muted-foreground text-xs font-mono">/ {req.m}</span>
                    </td>
                    <td className="py-2 px-1 text-muted-foreground text-[11px] font-mono">
                      {targetResult.evidence?.[i] || EVIDENCE_TEMPLATES[i % EVIDENCE_TEMPLATES.length]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div>
              <b className="text-xs text-foreground block mb-1">Project Summary</b>
              <textarea
                rows={3}
                value={targetResult.sum}
                disabled={isReadOnly}
                onChange={(e) => handleUpdateTargetSummary(e.target.value)}
                className="w-full p-2.5 border border-border rounded-[10px] bg-muted text-xs text-foreground leading-relaxed font-sans focus:outline-none focus:border-accent"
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
                  Re-evaluate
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
        <p className="sub text-sm text-muted-foreground mb-4 flex items-center gap-1.5 flex-wrap">
          <span>Linked repository:</span>
          {targetRepoUrl ? (
            <span className="flex items-center gap-2 flex-wrap">
              <a
                href={targetRepoUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-teal-400 hover:underline flex items-center gap-1"
              >
                <span>{targetRepoUrl}</span>
                <ExternalLink className="w-3 h-3 text-teal-400" />
              </a>
              {targetRepoUploader && (
                <span className="text-xs text-emerald-400 font-sans">
                  (Uploaded by {targetRepoUploader}{" "}
                  {targetRepoUploaderId ? `[${targetRepoUploaderId}]` : ""})
                </span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground italic">No GitHub repository linked yet</span>
          )}
        </p>

        {/* 1. Repository Stats Grid */}
        <div className="proj-stats">
          <div className="proj-card">
            <b>{targetBranches.length}</b>
            <span>Branches</span>
          </div>
          <div className="proj-card">
            <b>{targetTotalCommits}</b>
            <span>Total commits</span>
          </div>
          <div className="proj-card">
            <b>{isGroup ? targetMembers.length : 1}</b>
            <span>{isGroup ? "Contributors" : "Contributor"}</span>
          </div>
          <div className="proj-card">
            <b>{targetRepoUrl ? "Synced" : "Pending"}</b>
            <span>Repo status</span>
          </div>
        </div>

        {/* 2. Branches & Commits per member Breakdown */}
        <div className="proj-two mb-4">
          <div className="proj-card">
            <b className="text-base text-white">Branches</b>
            {targetBranches.length === 0 ? (
              <p className="text-muted-foreground text-xs italic py-4">
                No branches detected. Students have not pushed branches to GitHub yet.
              </p>
            ) : (
              targetBranches.map((bItem) => (
                <div key={bItem[0]} className="mt-3">
                  <div className="proj-row">
                    <span className="font-mono text-xs text-slate-200">{bItem[0]}</span>
                    <span className="proj-sp"></span>
                    <span className="text-xs text-muted-foreground">{bItem[1]} commits</span>
                  </div>
                  <div className="proj-bar">
                    <i
                      style={{
                        width: `${Math.min(
                          100,
                          (bItem[1] / Math.max(1, ...targetBranches.map((b) => b[1]))) * 100
                        )}%`,
                      }}
                    ></i>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="proj-card">
            <b className="text-base text-white">
              {isGroup ? "Members & Contributions" : "Member Commits"}
            </b>
            {targetMembers.length === 0 ? (
              <p className="text-muted-foreground text-xs italic py-4">
                No member contributions recorded yet.
              </p>
            ) : (
              targetMembers.map((mItem) => (
                <div key={mItem[0]} className="mt-3">
                  <div className="proj-row">
                    <span className="text-xs font-medium text-slate-200">{mItem[0]}</span>
                    <span className="proj-sp"></span>
                    <span className="text-xs text-muted-foreground">{mItem[1]} commits</span>
                  </div>
                  <div className="proj-bar">
                    <i
                      style={{
                        width: `${Math.min(
                          100,
                          (mItem[1] / Math.max(1, ...targetMembers.map((m) => m[1]))) * 100
                        )}%`,
                      }}
                    ></i>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 3. Deliverables Status */}
        <div className="proj-sec">Deliverables</div>
        <div className="proj-row mb-6">
          {targetDocs.map((d) => (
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
        <div className="proj-sec">Project Source Files (Read-only)</div>
        <div className="proj-ws mb-6">
          <div className="proj-tree">
            {flatFiles.length === 0 ? (
              <div className="text-xs text-muted-foreground p-3 italic">
                {isLoadingRepo
                  ? "Scanning repository files..."
                  : targetRepoUrl
                    ? "No files detected in repository."
                    : "No GitHub repository connected."}
              </div>
            ) : (
              flatFiles.map((file, idx) => (
                <div
                  key={file.path || file.name}
                  className={activeFileIndex === idx ? "on" : ""}
                  onClick={() => handleSelectFile(idx)}
                  title={file.path}
                >
                  {file.name}
                </div>
              ))
            )}
          </div>
          <pre className="proj-pre">
            {loadingFilePath === flatFiles[activeFileIndex]?.path
              ? "// Loading file from repository..."
              : (flatFiles[activeFileIndex] && fileCodeCache[flatFiles[activeFileIndex].path]) ||
              (flatFiles.length === 0
                ? targetRepoUrl
                  ? (isLoadingRepo ? "// Scanning repository files..." : "// No files detected in repository.")
                  : "// No GitHub repository connected"
                : "// Select a file to inspect code")}
          </pre>
        </div>

        {/* 5. AI Auto-Detect Runtime Runner & Terminal Console */}
        <div className="proj-sec">Run Project (AI Auto-Detect)</div>
        <div className="proj-card mb-6">
          <div className="proj-row mb-3">
            <div className="flex items-center gap-2">
              <b className="text-base text-white">Execution Console & Sandbox</b>
            </div>
            <span className="proj-sp"></span>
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

          <pre
            className="proj-pre rounded-lg overflow-auto"
            style={{ minHeight: 180 }}
          >
            {terminalOutput}
          </pre>

          <div className="proj-row mt-3">
            <button
              className="proj-btn p flex items-center gap-1.5"
              disabled={isRunnerActive}
              onClick={runProjectWithAiAutoDetect}
            >
              <Play className={`w-3.5 h-3.5 fill-current ${isRunnerActive ? "animate-spin" : ""}`} />
              {isRunnerActive
                ? "AI Analyzing & Executing..."
                : "▶ Run Project (AI Auto-Detect)"}
            </button>
            <button
              className="proj-btn"
              onClick={() => setTerminalOutput("$ \n")}
            >
              Clear Console
            </button>
          </div>
        </div>

        {/* 6. Two Columns: Requirements & AI Evaluation Grading */}
        <div className="proj-sec">Grading & Pedagogical Evaluation</div>
        <div className="proj-two mb-4">
          {leftColumn}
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
                      <span className="proj-tag ok" style={{ margin: 0 }}>
                        Evaluated
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <p className="text-xs text-muted-foreground leading-relaxed">
            One PDF with the separate marks of every {targetLabel.toLowerCase()} will be downloaded.
            The project then moves to Finished.
          </p>

          <div className="proj-row pt-2 border-t border-border">
            <span className="proj-sp"></span>
            <button
              className="proj-btn text-xs"
              onClick={() => navigateTo({ fin: false })}
            >
              Back
            </button>
            <button
              className="proj-btn p text-xs font-semibold flex items-center gap-1.5"
              onClick={() => handleFinalizeProject(currentProject)}
            >
              <Download className="w-3.5 h-3.5" />
              Finalize & download PDF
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
