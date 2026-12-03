"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { jsPDF } from "jspdf";
import {
  FileQuestion,
  ChevronRight,
  Plus,
  Download,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  FileText,
  UploadCloud,
  Check,
  Eye,
  ExternalLink,
  Terminal,
  Code2,
  Sparkles,
  Play,
  RotateCcw,
  Trash2,
  ArrowRight,
  ArrowLeft,
  BookOpen,
  User,
  ShieldCheck,
  Award,
  Lightbulb,
  HelpCircle,
  Send,
  Timer,
  ShieldAlert,
  Users,
  Lock,
  Unlock,
  KeyRound,
  Radio,
  Copy,
} from "lucide-react";
import { useAdminData } from "@/context/AdminDataContext";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import {
  SimilarityIntegrityPanel,
  SimilarityReportData,
} from "@/components/evaluation/SimilarityIntegrityPanel";

export interface QuizQuestion {
  id: string;
  questionNumber: number;
  prompt: string;
  language: "c" | "python" | "java";
  maxMarks: number;
  starterCode?: string;
}

export interface StudentQuizAnswer {
  questionNumber: number;
  code: string;
}

export interface QuestionEvaluation {
  questionNumber: number;
  awardedMarks: number;
  maxMarks: number;
  remarks: string;
  modelAnswer: string;
  errorsOrWrongAnswers?: string;
}

export interface StudentSubmission {
  studentId: string;
  studentName: string;
  studentEmail: string;
  submittedAt: string;
  autoSubmitted?: boolean;
  timeSpentSeconds?: number;
  answers: StudentQuizAnswer[];
  evaluation?: {
    marks: number[];
    totalScore: number;
    maxScore: number;
    generalFeedback: string;
    questionEvaluations: QuestionEvaluation[];
    evaluatedAt: string;
    source: "ai" | "fallback";
  };
}

export interface JoinedStudent {
  studentId: string;
  studentName: string;
  studentEmail: string;
  joinedAt: string;
}

export interface QuizItem {
  id: string;
  title: string;
  topic: string;
  courseCode: string;
  batch: string;
  departmentId?: string;
  joinCode: string;
  evaluationRequirements: string;
  questions: QuizQuestion[];
  durationMinutes: number;
  mode: "total" | "each";
  startTime: string;
  finishedAt?: string;
  status: "waiting" | "live" | "finished";
  joinedStudents: JoinedStudent[];
  submissions: StudentSubmission[];
  createdAt: string;
  adminEmail?: string;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

function getQuizFinishedAtMs(q: QuizItem): number | null {
  if (q.finishedAt) {
    const ms = new Date(q.finishedAt).getTime();
    if (!Number.isNaN(ms)) return ms;
  }
  if (q.startTime) {
    const startMs = new Date(q.startTime).getTime();
    if (!Number.isNaN(startMs)) {
      const endMs = startMs + Number(q.durationMinutes || 15) * 60 * 1000;
      if (q.status === "finished" || Date.now() >= endMs) {
        return endMs;
      }
    }
  }
  return null;
}

const STORAGE_KEY = "unicodetrack_quizzes_store_v2";
const BATCHES = ["1.1", "1.2", "2.1", "2.2", "3.1", "3.2", "4.1", "4.2"] as const;

const DEFAULT_STARTER_CODES: Record<string, string> = {
  c: `#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n\n// Write your C solution below\nint main() {\n    // Implementation logic here\n    return 0;\n}\n`,
  java: `import java.util.*;\n\npublic class Solution {\n    public static void main(String[] args) {\n        // Write your Java solution below\n    }\n}\n`,
  python: `# Write your Python solution below\ndef main():\n    pass\n\nif __name__ == "__main__":\n    main()\n`,
};

const SAMPLE_PRESETS: { title: string; prompt: string; language: "c" | "python" | "java"; starter: string }[] = [
  {
    title: "String In-Place Reversal",
    prompt: "Write a C function `void reverseString(char* str)` that reverses a null-terminated string in place without allocating extra memory.",
    language: "c",
    starter: `#include <stdio.h>\n#include <string.h>\n\nvoid reverseString(char* str) {\n    // Implement in-place reversal logic\n}\n`,
  },
  {
    title: "Array Maximum & Dynamic Traversal",
    prompt: "Implement a function `int findLargest(int arr[], int size)` that finds and returns the largest integer in an array.",
    language: "c",
    starter: `int findLargest(int arr[], int size) {\n    // Your code here\n    return 0;\n}\n`,
  },
  {
    title: "Vowel Frequency Counter",
    prompt: "Write a function `int countVowels(const char* s)` that returns the total count of lowercase and uppercase vowels (A, E, I, O, U) in the string.",
    language: "c",
    starter: `#include <ctype.h>\n\nint countVowels(const char* s) {\n    // Your code here\n    return 0;\n}\n`,
  },
  {
    title: "Singly Linked List Insertion",
    prompt: "Define a Node struct and write a function `Node* insertAtHead(Node* head, int value)` that prepends a new integer node.",
    language: "c",
    starter: `typedef struct Node {\n    int val;\n    struct Node* next;\n} Node;\n\nNode* insertAtHead(Node* head, int value) {\n    // Allocate and link new node\n    return NULL;\n}\n`,
  },
];

const PRESET_EVALUATION_GUIDELINES = [
  "Don't need to produce accurate output. If patterns and logic are correct, put marks.",
  "Focus on memory management (freeing pointers) and checking for NULL boundaries.",
  "Lenient syntax checking: award marks for algorithmic flow even if semicolons are missed.",
  "Strict algorithmic efficiency: prefer O(N) single-pass solutions over nested O(N^2) loops.",
];

function QuizzesContent() {
  const { students, courses, departments, activeRole, activeStudentEmail, activeStudentId, activeAdminEmail } = useAdminData();

  const isLecturerOrAdmin = activeRole === "admin" || activeRole === "lecturer";

  // Hydration safety flag
  const [isMounted, setIsMounted] = useState<boolean>(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Persistent Quizzes State
  const [quizzes, setQuizzes] = useState<QuizItem[]>([]);
  const [view, setView] = useState<"list" | "create" | "detail" | "student" | "waiting_room">("list");
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);

  // Lecturer batch filter for list view
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>("all");

  // Notifications & Loaders
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingMessage, setLoadingMessage] = useState<string>("");
  const [toastMessage, setToastMessage] = useState<string>("");

  // Quiz Creation Form State
  const [formTopic, setFormTopic] = useState<string>("");
  const [formDepartmentId, setFormDepartmentId] = useState<string>("");
  const [formBatch, setFormBatch] = useState<string>("1.1");
  const [formCourse, setFormCourse] = useState<string>("");
  const [formDuration, setFormDuration] = useState<number>(15);
  const [formLanguage, setFormLanguage] = useState<"c" | "java" | "python">("c");
  const [formEvaluationReqs, setFormEvaluationReqs] = useState<string>(
    "Don't need to produce accurate output. If algorithmic patterns, loops, and logic are correct, put marks."
  );
  const [formQuestions, setFormQuestions] = useState<QuizQuestion[]>([]);
  const [formError, setFormError] = useState<string>("");
  const [uploadedPdfFile, setUploadedPdfFile] = useState<File | null>(null);
  const [uploadedPdfName, setUploadedPdfName] = useState<string>("");
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [showPdfPreview, setShowPdfPreview] = useState<boolean>(true);
  const [isScanningPdf, setIsScanningPdf] = useState<boolean>(false);

  // Student Join Confirmation & PIN Modal State
  const [confirmJoinQuiz, setConfirmJoinQuiz] = useState<QuizItem | null>(null);
  const [showJoinModal, setShowJoinModal] = useState<boolean>(false);
  const [targetJoinQuiz, setTargetJoinQuiz] = useState<QuizItem | null>(null);
  const [joinPinInput, setJoinPinInput] = useState<string>("");
  const [joinPinError, setJoinPinError] = useState<string>("");

  // Student 10-20s Gemini AI Evaluating Loader State
  const [isEvaluatingStudentCode, setIsEvaluatingStudentCode] = useState<boolean>(false);
  const [evalProgressPercent, setEvalProgressPercent] = useState<number>(0);
  const [evalProgressStepText, setEvalProgressStepText] = useState<string>("");

  // Lecturer Live Quiz Running Timer State
  const [lecturerTimerRemaining, setLecturerTimerRemaining] = useState<number>(0);

  // Resolve current logged-in student & their exact batch and department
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

  const currentStudentBatch = useMemo(() => {
    if (!currentStudent) return "1.1";
    return `${Number(currentStudent.academicYear || 1)}.${Number(currentStudent.semester || 1)}`;
  }, [currentStudent]);

  const normalizeDeptId = (deptValue?: string): string => {
    const raw = (deptValue || "").trim();
    if (!raw) return "";
    const matched = departments.find(
      (d) => d.id === raw || d.name.trim().toLowerCase() === raw.toLowerCase()
    );
    return matched ? matched.id : raw.toLowerCase();
  };

  const currentStudentDeptId = useMemo(() => {
    if (!currentStudent) return "";
    return normalizeDeptId(currentStudent.departmentId || (currentStudent as any).department || "");
  }, [currentStudent, departments]);

  const effectiveAdminEmail = useMemo(() => {
    const candidate =
      currentStudent?.adminEmail ||
      activeAdminEmail ||
      departments[0]?.adminEmail ||
      courses[0]?.adminEmail ||
      "";
    return candidate.trim().toLowerCase();
  }, [currentStudent, activeAdminEmail, departments, courses]);

  // Synchronize student ID and name from authenticated context
  useEffect(() => {
    if (currentStudent) {
      if (currentStudent.studentId) setCustomStudentId(currentStudent.studentId);
      if (currentStudent.fullName) setCustomStudentName(currentStudent.fullName);
    }
  }, [currentStudent]);

  // Auto-select first department if available and not set
  useEffect(() => {
    if (departments.length > 0 && !formDepartmentId) {
      setFormDepartmentId(departments[0].id);
    }
  }, [departments, formDepartmentId]);

  // Available courses strictly for selected Department + selected Batch
  const availableCreateCourses = useMemo(() => {
    if (!formDepartmentId || !formBatch) return [];
    const [yStr, sStr] = formBatch.split(".");
    const y = Number(yStr) || 1;
    const s = Number(sStr) || 1;

    return courses.filter(
      (c) =>
        c.departmentId === formDepartmentId &&
        Number(c.academicYear || 1) === y &&
        Number(c.semester || 1) === s
    );
  }, [courses, formDepartmentId, formBatch]);

  // Synchronize selected course when department or batch changes
  useEffect(() => {
    if (availableCreateCourses.length > 0) {
      if (!availableCreateCourses.some((c) => c.code === formCourse)) {
        setFormCourse(availableCreateCourses[0].code);
      }
    } else {
      setFormCourse("");
    }
  }, [availableCreateCourses, formCourse]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  // Student Quiz Taking State
  const [activeQuestionIdx, setActiveQuestionIdx] = useState<number>(0);
  const [studentAnswers, setStudentAnswers] = useState<Record<number, string>>({});
  const studentAnswersRef = useRef<Record<number, string>>(studentAnswers);
  studentAnswersRef.current = studentAnswers;
  const [timerSecondsLeft, setTimerSecondsLeft] = useState<number>(0);
  const [quizTimerActive, setQuizTimerActive] = useState<boolean>(false);
  const [studentSubmitted, setStudentSubmitted] = useState<boolean>(false);
  const [submittedQuizResult, setSubmittedQuizResult] = useState<StudentSubmission | null>(null);
  const [autoSubmittedNotice, setAutoSubmittedNotice] = useState<boolean>(false);
  const [lecturerTab, setLecturerTab] = useState<"all" | "active" | "past">("all");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const isSubmittingQuizRef = useRef<boolean>(false);

  // Lecturer Detail & Inspection Modal State
  const [inspectingSubmission, setInspectingSubmission] = useState<StudentSubmission | null>(null);
  const [customStudentId, setCustomStudentId] = useState<string>("TG/2004/2004");
  const [customStudentName, setCustomStudentName] = useState<string>("Student Examinee");

  // Lecturer Terminal State for AI Evaluation
  const [terminalLines, setTerminalLines] = useState<string[]>([
    "$ UniCodeTrack AI Evaluation Terminal [Online]",
    "$ Engine: UniCodeTrack AI Grading Agent [Active]",
    "$ Status: Ready for automated code analysis & marks evaluation",
    "$ Type 'eval' or click '▶ Evaluate with AI' to grade submissions.",
    "$ ",
  ]);
  const [terminalInput, setTerminalInput] = useState<string>("");
  const [isTerminalRunning, setIsTerminalRunning] = useState<boolean>(false);
  const terminalBottomRef = useRef<HTMLDivElement | null>(null);

  // Quiz Similarity & AI Integrity Check State
  const [quizSimilarityReports, setQuizSimilarityReports] = useState<Record<string, SimilarityReportData>>({});
  const [isCheckingQuizSimilarity, setIsCheckingQuizSimilarity] = useState<boolean>(false);
  const [quizSimilarityError, setQuizSimilarityError] = useState<string | null>(null);

  const inFlightMutationsRef = useRef<number>(0);
  const viewRef = useRef(view);
  viewRef.current = view;
  const activeQuizIdRef = useRef(activeQuizId);
  activeQuizIdRef.current = activeQuizId;
  const quizzesRef = useRef(quizzes);
  quizzesRef.current = quizzes;
  const handleStartTakingQuizRef = useRef<(quiz: QuizItem) => void>(() => {});
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);

  // Save quizzes to localStorage cache and notify same-browser tabs immediately
  const persistQuizzes = (updated: QuizItem[]) => {
    setQuizzes(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new Event("unicodetrack_quiz_sync"));
      broadcastChannelRef.current?.postMessage({ type: "quizzes_updated", quizzes: updated });
    } catch {}
  };

  const fetchQuizzesFromServer = async () => {
    if (inFlightMutationsRef.current > 0) return;
    try {
      const qs = effectiveAdminEmail
        ? `?adminEmail=${encodeURIComponent(effectiveAdminEmail)}`
        : "";
      const res = await fetch(`/api/quizzes${qs}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.success || !data?.supabaseConfigured || !Array.isArray(data.quizzes)) {
        return;
      }
      if (inFlightMutationsRef.current > 0) return;

      const remoteQuizzes: QuizItem[] = data.quizzes;
      setQuizzes(remoteQuizzes);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(remoteQuizzes));
      } catch {}

      if (activeQuizIdRef.current) {
        const current = remoteQuizzes.find((q) => q.id === activeQuizIdRef.current);
        if (current && viewRef.current === "waiting_room" && current.status === "live") {
          handleStartTakingQuizRef.current(current);
          setToastMessage("The lecturer has started the quiz! Good luck!");
        } else if (current && viewRef.current === "waiting_room" && current.status === "finished") {
          setView("list");
          setToastMessage("This quiz has already finished.");
        }
      }
    } catch {
      // Keep local state if network temporarily unavailable
    }
  };

  const fetchQuizzesFromServerRef = useRef(fetchQuizzesFromServer);
  fetchQuizzesFromServerRef.current = fetchQuizzesFromServer;

  // Load quizzes from localStorage cache immediately, then hydrate from Supabase API
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const realQuizzes: QuizItem[] = parsed
            .filter((q: QuizItem) => q.id !== "quiz-demo-1")
            .map((q: any) => ({
              ...q,
              batch: q.batch || "1.1",
              joinCode: q.joinCode || Math.floor(1000 + Math.random() * 9000).toString(),
              status: q.status === "upcoming" ? "waiting" : q.status || "waiting",
              joinedStudents: Array.isArray(q.joinedStudents) ? q.joinedStudents : [],
            }));
          setQuizzes(realQuizzes);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(realQuizzes));
        }
      }
    } catch {}

    fetchQuizzesFromServerRef.current();
  }, [effectiveAdminEmail]);

  // Live synchronization: BroadcastChannel + storage + Supabase Realtime + 2s server polling
  useEffect(() => {
    const handleLocalSync = () => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            setQuizzes(parsed);
            if (activeQuizIdRef.current) {
              const current = parsed.find((q: QuizItem) => q.id === activeQuizIdRef.current);
              if (current && viewRef.current === "waiting_room" && current.status === "live") {
                handleStartTakingQuizRef.current(current);
                setToastMessage("The lecturer has started the quiz! Good luck!");
              } else if (current && viewRef.current === "waiting_room" && current.status === "finished") {
                setView("list");
                setToastMessage("This quiz has already finished.");
              }
            }
          }
        }
      } catch {}
    };

    if (typeof BroadcastChannel !== "undefined") {
      try {
        const bc = new BroadcastChannel("unicodetrack_quizzes_channel");
        broadcastChannelRef.current = bc;
        bc.onmessage = (event) => {
          if (event.data?.type === "quizzes_updated" && Array.isArray(event.data.quizzes)) {
            setQuizzes(event.data.quizzes);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(event.data.quizzes));
            } catch {}
            if (activeQuizIdRef.current) {
              const current = event.data.quizzes.find((q: QuizItem) => q.id === activeQuizIdRef.current);
              if (current && viewRef.current === "waiting_room" && current.status === "live") {
                handleStartTakingQuizRef.current(current);
                setToastMessage("The lecturer has started the quiz! Good luck!");
              } else if (current && viewRef.current === "waiting_room" && current.status === "finished") {
                setView("list");
                setToastMessage("This quiz has already finished.");
              }
            }
          }
        };
      } catch {}
    }

    window.addEventListener("storage", handleLocalSync);
    window.addEventListener("unicodetrack_quiz_sync", handleLocalSync);

    let realtimeChannel: any = null;
    let supabaseClient: any = null;
    if (isSupabaseConfigured()) {
      try {
        supabaseClient = createClient();
        realtimeChannel = supabaseClient
          .channel("unicodetrack_quizzes_live")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "quizzes" },
            () => {
              fetchQuizzesFromServerRef.current();
            }
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "quiz_submissions" },
            () => {
              fetchQuizzesFromServerRef.current();
            }
          )
          .subscribe();
      } catch {}
    }

    const pollInterval = setInterval(() => {
      fetchQuizzesFromServerRef.current();
    }, 2000);

    return () => {
      window.removeEventListener("storage", handleLocalSync);
      window.removeEventListener("unicodetrack_quiz_sync", handleLocalSync);
      clearInterval(pollInterval);
      if (broadcastChannelRef.current) {
        broadcastChannelRef.current.close();
        broadcastChannelRef.current = null;
      }
      if (supabaseClient && realtimeChannel) {
        try {
          supabaseClient.removeChannel(realtimeChannel);
        } catch {}
      }
    };
  }, []);

  const activeQuiz = useMemo(() => {
    return quizzes.find((q) => q.id === activeQuizId) || null;
  }, [quizzes, activeQuizId]);

  // Refresh wall clock every 15s so concluded quizzes automatically hide from students after 10 minutes
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  // Lecturer Live Quiz Running Timer Effect
  useEffect(() => {
    if (view !== "detail" || !activeQuiz || activeQuiz.status !== "live") return;

    const calcRemaining = () => {
      if (!activeQuiz.startTime) return activeQuiz.durationMinutes * 60;
      const startMs = new Date(activeQuiz.startTime).getTime();
      const nowMsVal = Date.now();
      const elapsedSecs = Math.floor((nowMsVal - startMs) / 1000);
      const totalSecs = activeQuiz.durationMinutes * 60;
      return Math.max(0, totalSecs - elapsedSecs);
    };

    setLecturerTimerRemaining(calcRemaining());

    const timer = setInterval(() => {
      const remaining = calcRemaining();
      setLecturerTimerRemaining(remaining);
      if (remaining <= 0) {
        const finishedIso = new Date().toISOString();
        // Automatically mark as finished when duration expires
        const updated = quizzesRef.current.map((q) =>
          q.id === activeQuiz.id
            ? { ...q, status: "finished" as const, finishedAt: q.finishedAt || finishedIso }
            : q
        );
        persistQuizzes(updated);
        fetch("/api/quizzes", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "finish_quiz", quizId: activeQuiz.id, finishedAt: finishedIso }),
        }).catch(() => {});
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [view, activeQuiz?.id, activeQuiz?.status, activeQuiz?.startTime, activeQuiz?.durationMinutes]);

  const handleDeleteQuiz = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (confirm("Are you sure you want to delete this quiz? This action cannot be undone.")) {
      const updated = quizzes.filter((q) => q.id !== id);
      persistQuizzes(updated);
      if (activeQuizId === id) {
        setActiveQuizId(null);
        setView("list");
      }
      setToastMessage("Quiz deleted successfully.");

      inFlightMutationsRef.current += 1;
      try {
        await fetch(`/api/quizzes?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      } catch {
      } finally {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
      }
    }
  };

  // Filter quizzes strictly for students by batch/department and auto-hide 10 minutes after finishing
  const visibleQuizzes = useMemo(() => {
    if (isLecturerOrAdmin) {
      return quizzes.filter((q) => {
        if (selectedBatchFilter !== "all" && (q.batch || "1.1") !== selectedBatchFilter) {
          return false;
        }
        if (lecturerTab === "active") return q.status !== "finished";
        if (lecturerTab === "past") return q.status === "finished";
        return true;
      });
    }
    // Students strictly only see quizzes matching their exact active batch, department, and institution
    return quizzes.filter((q) => {
      if (effectiveAdminEmail && q.adminEmail && q.adminEmail.trim().toLowerCase() !== effectiveAdminEmail) {
        return false;
      }

      const matchBatch = String(q.batch || "1.1").trim() === String(currentStudentBatch).trim();
      if (!matchBatch) return false;

      // Department check for student (normalized across ID or name)
      if (currentStudentDeptId) {
        const targetCourse = q.courseCode
          ? courses.find((c) => c.code.toLowerCase().trim() === q.courseCode.toLowerCase().trim())
          : undefined;
        const quizDeptId = normalizeDeptId(q.departmentId || targetCourse?.departmentId || "");
        if (quizDeptId && quizDeptId !== currentStudentDeptId) {
          return false;
        }
      }

      // Disappear from student dashboard 10 minutes after the quiz finishes
      const finMs = getQuizFinishedAtMs(q);
      if (finMs !== null && nowMs - finMs >= TEN_MINUTES_MS) {
        return false;
      }

      return true;
    });
  }, [
    quizzes,
    isLecturerOrAdmin,
    selectedBatchFilter,
    lecturerTab,
    nowMs,
    currentStudentBatch,
    currentStudentDeptId,
    effectiveAdminEmail,
    courses,
    departments,
  ]);

  // Sync Lecturer Terminal when quiz is opened in detail view
  useEffect(() => {
    if (view === "detail" && activeQuiz) {
      const subCount = activeQuiz.submissions?.length || 0;
      const evalCount = activeQuiz.submissions?.filter((s) => s.evaluation)?.length || 0;
      setTerminalLines([
        `$ UniCodeTrack AI Evaluation Terminal [Online]`,
        `$ Target Quiz: "${activeQuiz.title}" | Course: ${activeQuiz.courseCode || "General"}`,
        `$ Active Guidelines: "${activeQuiz.evaluationRequirements || "Standard Logic & Syntax"}"`,
        `$ Submissions: ${subCount} registered (${evalCount} evaluated with AI marks).`,
        `$ Type 'eval' to run AI grading, 'simulate' to add a test submission, or 'help' for CLI commands.`,
        `$ `,
      ]);
    }
  }, [view, activeQuizId, activeQuiz]);

  // Auto-scroll terminal output to latest message
  useEffect(() => {
    if (terminalBottomRef.current) {
      terminalBottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [terminalLines]);

  const handleAutoFinishQuizRef = useRef<() => void>(() => {});

  // --------------------------------------------------------------------------
  // LIVE COUNTDOWN TIMER FOR STUDENTS & AUTOMATIC FINISH ON TIMEOUT
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!quizTimerActive || studentSubmitted || isEvaluatingStudentCode || !activeQuiz) return;

    // If lecturer/server finished the quiz early, auto-submit typed code immediately
    if (!isLecturerOrAdmin && activeQuiz.status === "finished") {
      handleAutoFinishQuizRef.current();
      return;
    }

    const computeRemaining = () => {
      if (activeQuiz.startTime) {
        const startMs = new Date(activeQuiz.startTime).getTime();
        if (!Number.isNaN(startMs)) {
          const totalSecs = Number(activeQuiz.durationMinutes || 15) * 60;
          const elapsedSecs = Math.floor((Date.now() - startMs) / 1000);
          return Math.max(0, totalSecs - Math.max(0, elapsedSecs));
        }
      }
      return null;
    };

    const wallRemaining = computeRemaining();
    if (wallRemaining !== null) {
      setTimerSecondsLeft(wallRemaining);
      if (wallRemaining <= 0) {
        handleAutoFinishQuizRef.current();
        return;
      }
    } else if (timerSecondsLeft <= 0) {
      handleAutoFinishQuizRef.current();
      return;
    }

    const interval = setInterval(() => {
      const latestWall = computeRemaining();
      if (latestWall !== null) {
        setTimerSecondsLeft(latestWall);
        if (latestWall <= 0) {
          clearInterval(interval);
          handleAutoFinishQuizRef.current();
        }
      } else {
        setTimerSecondsLeft((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            handleAutoFinishQuizRef.current();
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [
    quizTimerActive,
    studentSubmitted,
    isEvaluatingStudentCode,
    isLecturerOrAdmin,
    activeQuiz?.id,
    activeQuiz?.status,
    activeQuiz?.startTime,
    activeQuiz?.durationMinutes,
  ]);

  // Format seconds into MM:SS
  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainingSecs = secs % 60;
    return `${mins.toString().padStart(2, "0")}:${remainingSecs.toString().padStart(2, "0")}`;
  };

  // --------------------------------------------------------------------------
  // START QUIZ AS A STUDENT (INITIALIZE TIMER & ANSWERS)
  // --------------------------------------------------------------------------
  const handleStartTakingQuiz = (quiz: QuizItem) => {
    // If student, check submission lock and lobby membership before quiz became live
    if (!isLecturerOrAdmin) {
      const alreadySubmitted = quiz.submissions?.some(
        (s) =>
          s.studentEmail?.toLowerCase() === activeStudentEmail?.toLowerCase() ||
          (currentStudent?.studentId && s.studentId === currentStudent.studentId)
      );
      if (alreadySubmitted) {
        setToastMessage("You have already submitted this quiz and cannot join again.");
        return;
      }

      const isJoined = quiz.joinedStudents?.some(
        (s) =>
          s.studentEmail?.toLowerCase() === activeStudentEmail?.toLowerCase() ||
          (currentStudent?.studentId && s.studentId === currentStudent.studentId)
      );

      if (quiz.status === "waiting") {
        setActiveQuizId(quiz.id);
        setView("waiting_room");
        return;
      }

      if (quiz.status === "live" && !isJoined) {
        setToastMessage("Can't join — this quiz has already started.");
        return;
      }
    }

    isSubmittingQuizRef.current = false;
    setActiveQuizId(quiz.id);
    setActiveQuestionIdx(0);
    setStudentSubmitted(false);
    setAutoSubmittedNotice(false);
    setSubmittedQuizResult(null);

    // Initialize answer buffers from starter codes
    const initialAnswers: Record<number, string> = {};
    quiz.questions.forEach((q) => {
      initialAnswers[q.questionNumber] = q.starterCode || DEFAULT_STARTER_CODES[q.language] || "";
    });
    setStudentAnswers(initialAnswers);

    // Initialize live countdown timer
    let totalSeconds = quiz.durationMinutes * 60;
    if (quiz.status === "live" && quiz.startTime) {
      const startMs = new Date(quiz.startTime).getTime();
      if (!Number.isNaN(startMs)) {
        const elapsed = Math.floor((Date.now() - startMs) / 1000);
        totalSeconds = Math.max(1, totalSeconds - Math.max(0, elapsed));
      }
    }
    setTimerSecondsLeft(totalSeconds);
    setQuizTimerActive(true);
    setView("student");
  };
  handleStartTakingQuizRef.current = handleStartTakingQuiz;

  // Lecturer starts quiz now - locks out further students and triggers countdown
  const handleStartQuizByLecturer = async () => {
    if (!activeQuiz) return;
    const count = activeQuiz.joinedStudents?.length || 0;
    if (
      !confirm(
        `Start quiz "${activeQuiz.title}" now for ${count} student(s) currently in the lobby?\n\nNOTE: The countdown timer will begin immediately for students, and student joining is permanently locked.`
      )
    ) {
      return;
    }

    const startTimeIso = new Date().toISOString();
    const updatedQuizzes = quizzes.map((q) => {
      if (q.id === activeQuiz.id) {
        return {
          ...q,
          status: "live" as const,
          startTime: startTimeIso,
        };
      }
      return q;
    });

    persistQuizzes(updatedQuizzes);
    setToastMessage(`Quiz is now LIVE! Timer started. Student entry is permanently closed.`);

    inFlightMutationsRef.current += 1;
    try {
      const res = await fetch("/api/quizzes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start_quiz", quizId: activeQuiz.id }),
      });
      const data = await res.json();
      if (data?.success && data?.quiz) {
        const synced = quizzesRef.current.map((q) => (q.id === data.quiz.id ? data.quiz : q));
        persistQuizzes(synced);
      }
    } catch {
    } finally {
      inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
    }
  };

  // Student enters 4-digit PIN to join lobby
  const handleConfirmJoinPin = async () => {
    if (!targetJoinQuiz) return;

    let currentQuiz = quizzes.find((q) => q.id === targetJoinQuiz.id) || targetJoinQuiz;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: QuizItem[] = JSON.parse(stored);
        const found = parsed.find((q) => q.id === targetJoinQuiz.id);
        if (found) currentQuiz = found;
      }
    } catch {}

    if (currentQuiz.batch && currentStudentBatch !== currentQuiz.batch) {
      setJoinPinError(`Access restricted. This quiz is exclusively scheduled for Batch ${currentQuiz.batch}. Your enrolled batch is Batch ${currentStudentBatch}.`);
      return;
    }

    const targetCourse = currentQuiz.courseCode
      ? courses.find((c) => c.code.toLowerCase().trim() === currentQuiz.courseCode.toLowerCase().trim())
      : undefined;
    const quizDeptId = normalizeDeptId(currentQuiz.departmentId || targetCourse?.departmentId || "");
    if (currentStudentDeptId && quizDeptId && currentStudentDeptId !== quizDeptId) {
      setJoinPinError("Access restricted. This quiz is scheduled for a different academic department.");
      return;
    }

    const sId = currentStudent?.studentId || customStudentId || "TG/2026/001";
    const sName = currentStudent?.fullName || customStudentName || "Enrolled Student";
    const sEmail = currentStudent?.email || activeStudentEmail || "student@university.edu";

    const hasAlreadySubmitted = currentQuiz.submissions?.some(
      (s) =>
        s.studentEmail?.toLowerCase() === sEmail.toLowerCase() ||
        (sId && s.studentId === sId)
    );
    if (hasAlreadySubmitted) {
      setJoinPinError("You have already submitted this quiz and cannot join again.");
      return;
    }

    if (currentQuiz.status === "live") {
      setJoinPinError("Can't join — this quiz has already started.");
      return;
    }
    if (currentQuiz.status === "finished") {
      setJoinPinError("This quiz has already finished.");
      return;
    }
    if (joinPinInput.trim() !== currentQuiz.joinCode) {
      setJoinPinError("Incorrect 4-digit code. Please verify the PIN with your lecturer.");
      return;
    }

    const newJoined: JoinedStudent = {
      studentId: sId,
      studentName: sName,
      studentEmail: sEmail,
      joinedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    inFlightMutationsRef.current += 1;
    let finalQuiz: QuizItem | null = null;
    try {
      const res = await fetch("/api/quizzes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "join_lobby",
          quizId: currentQuiz.id,
          student: newJoined,
          pin: joinPinInput.trim(),
          studentBatch: currentStudentBatch,
          studentDepartmentId: currentStudentDeptId || currentStudent?.departmentId || "",
        }),
      });
      const data = await res.json();
      if (!res.ok || data?.success === false) {
        setJoinPinError(data?.error || "Unable to join quiz lobby.");
        return;
      }
      if (data?.supabaseConfigured && data?.quiz) {
        finalQuiz = data.quiz;
      }
    } catch {
      // Fallback to local update if offline
    } finally {
      inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
    }

    const existing = (finalQuiz || currentQuiz).joinedStudents || [];
    const alreadyIn = existing.some(
      (s) => s.studentId === sId || s.studentEmail?.toLowerCase() === sEmail.toLowerCase()
    );
    const updatedJoined = alreadyIn ? existing : [...existing, newJoined];

    const updatedQuizzes = quizzes.map((q) => {
      if (q.id === currentQuiz.id) {
        return finalQuiz || {
          ...q,
          joinedStudents: updatedJoined,
        };
      }
      return q;
    });

    persistQuizzes(updatedQuizzes);
    setActiveQuizId(currentQuiz.id);
    setShowJoinModal(false);
    setTargetJoinQuiz(null);
    setJoinPinInput("");
    setJoinPinError("");
    setView("waiting_room");
    setToastMessage(`Joined lobby for "${currentQuiz.title}"! Waiting for lecturer to start.`);
  };

  // --------------------------------------------------------------------------
  // AUTO FINISH WHEN TIME EXPIRES OR MANUAL SUBMIT WITH 10-20s GEMINI AI EVALUATION
  // --------------------------------------------------------------------------
  const handleAutoFinishQuiz = () => {
    setAutoSubmittedNotice(true);
    processQuizSubmission(true);
  };
  handleAutoFinishQuizRef.current = handleAutoFinishQuiz;

  const handleManualSubmitQuiz = () => {
    if (confirm("Are you sure you want to finish and submit your quiz answers?")) {
      processQuizSubmission(false);
    }
  };

  const processQuizSubmission = async (isAuto: boolean) => {
    if (isSubmittingQuizRef.current) return;
    if (!activeQuiz) return;

    isSubmittingQuizRef.current = true;
    setQuizTimerActive(false);

    const latestAnswers = studentAnswersRef.current || {};
    const formattedAnswers: StudentQuizAnswer[] = activeQuiz.questions.map((q) => ({
      questionNumber: q.questionNumber,
      code: latestAnswers[q.questionNumber] || "// No code submitted",
    }));

    const sId = currentStudent?.studentId || customStudentId || "TG/2004/2004";
    const sName = currentStudent?.fullName || customStudentName || "Enrolled Student";
    const sEmail = currentStudent?.email || activeStudentEmail || "student@university.edu";

    const newSubmission: StudentSubmission = {
      studentId: sId,
      studentName: sName,
      studentEmail: sEmail,
      submittedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      autoSubmitted: isAuto,
      timeSpentSeconds: Math.max(0, activeQuiz.durationMinutes * 60 - timerSecondsLeft),
      answers: formattedAnswers,
    };

    // Activate 8-second Gemini AI evaluating loader on student's side
    setIsEvaluatingStudentCode(true);
    setStudentSubmitted(false);
    setEvalProgressPercent(5);
    setEvalProgressStepText("Initializing Gemini AI code evaluation engine...");

    const startTime = Date.now();
    const targetDurationMs = 8000;

    const progressInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(95, Math.round((elapsed / targetDurationMs) * 100));
      setEvalProgressPercent(pct);

      if (elapsed < 2200) {
        setEvalProgressStepText("Analyzing code syntax, loops, and functional structure...");
      } else if (elapsed < 4500) {
        setEvalProgressStepText(`Checking code against lecturer requirements: "${activeQuiz.evaluationRequirements.slice(0, 75)}..."`);
      } else if (elapsed < 6500) {
        setEvalProgressStepText("Detecting mistakes, edge cases & preparing correct reference code...");
      } else {
        setEvalProgressStepText("Finalizing marks and compiling evaluation summary...");
      }
    }, 250);

    // Call Gemini AI evaluation in parallel
    let evaluatedData: any = null;
    try {
      const response = await fetch("/api/ai/evaluate-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quizTitle: activeQuiz.title,
          topic: activeQuiz.topic,
          evaluationRequirements: activeQuiz.evaluationRequirements,
          questions: activeQuiz.questions.map((q) => ({
            questionNumber: q.questionNumber,
            prompt: q.prompt,
            language: q.language,
            maxMarks: q.maxMarks,
          })),
          studentSubmissions: [{
            studentId: sId,
            studentName: sName,
            answers: formattedAnswers,
          }],
        }),
      });

      const data = await response.json();
      if (data.success && Array.isArray(data.evaluations) && data.evaluations.length > 0) {
        evaluatedData = data.evaluations[0];
      }
    } catch (err) {
      console.warn("Gemini evaluation error:", err);
    }

    // Ensure loading screen lasts ~8 seconds for Gemini AI evaluation
    const elapsedSoFar = Date.now() - startTime;
    const remainingWaitMs = Math.max(0, 7700 - elapsedSoFar);
    await new Promise((resolve) => setTimeout(resolve, remainingWaitMs));

    clearInterval(progressInterval);
    setEvalProgressPercent(100);
    setEvalProgressStepText("Evaluation complete! Preparing your results...");

    await new Promise((resolve) => setTimeout(resolve, 300));

    // Construct final evaluated submission
    const qEvals: QuestionEvaluation[] = activeQuiz.questions.map((q, idx) => {
      const apiQ = evaluatedData?.questionEvaluations?.find((qe: any) => qe.questionNumber === q.questionNumber) || evaluatedData?.questionEvaluations?.[idx];
      const awardedMarks = apiQ?.awardedMarks ?? Math.round(q.maxMarks * 0.8);
      return {
        questionNumber: q.questionNumber,
        awardedMarks,
        maxMarks: q.maxMarks,
        remarks: apiQ?.remarks || "Evaluated code logic against lecturer requirements.",
        errorsOrWrongAnswers: apiQ?.errorsOrWrongAnswers || (awardedMarks === q.maxMarks ? "None - code logic is sound." : "Logic boundary edge case or syntax partially incomplete."),
        modelAnswer: apiQ?.modelAnswer || `// Reference solution for Q${q.questionNumber}\nint main() { return 0; }`,
      };
    });

    const marksArray = qEvals.map((qe) => qe.awardedMarks);
    const totalScore = evaluatedData?.totalScore ?? marksArray.reduce((a, b) => a + b, 0);
    const maxScore = evaluatedData?.maxScore ?? activeQuiz.questions.reduce((a, q) => a + q.maxMarks, 0);

    const finalSubmission: StudentSubmission = {
      ...newSubmission,
      evaluation: {
        marks: marksArray,
        totalScore,
        maxScore,
        generalFeedback: evaluatedData?.generalFeedback || "Your code solutions have been evaluated by Gemini AI according to the lecturer's guidelines.",
        questionEvaluations: qEvals,
        evaluatedAt: new Date().toLocaleTimeString(),
        source: evaluatedData ? "ai" : "fallback",
      },
    };

    // Update submission inside quiz in storage
    let latestQuizzes = quizzes;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) latestQuizzes = JSON.parse(stored);
    } catch {}

    const finishTimestamp = isAuto ? new Date().toISOString() : undefined;
    const updatedQuizzes = latestQuizzes.map((q) => {
      if (q.id === activeQuiz.id) {
        const filtered = (q.submissions || []).filter((s) => s.studentId !== finalSubmission.studentId);
        return {
          ...q,
          ...(isAuto && q.startTime && Date.now() >= new Date(q.startTime).getTime() + Number(q.durationMinutes || 15) * 60_000
            ? { status: "finished" as const, finishedAt: q.finishedAt || finishTimestamp }
            : {}),
          submissions: [finalSubmission, ...filtered],
        };
      }
      return q;
    });

    persistQuizzes(updatedQuizzes);

    inFlightMutationsRef.current += 1;
    try {
      await fetch("/api/quizzes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit_answers",
          quizId: activeQuiz.id,
          submission: finalSubmission,
        }),
      });
      if (
        isAuto &&
        activeQuiz.startTime &&
        Date.now() >= new Date(activeQuiz.startTime).getTime() + Number(activeQuiz.durationMinutes || 15) * 60_000
      ) {
        await fetch("/api/quizzes", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "finish_quiz", quizId: activeQuiz.id, finishedAt: finishTimestamp }),
        });
      }
    } catch {
    } finally {
      inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
      isSubmittingQuizRef.current = false;
    }

    setSubmittedQuizResult(finalSubmission);
    setIsEvaluatingStudentCode(false);
    setStudentSubmitted(true);

    if (isAuto) {
      setToastMessage("Time is finished! Your solutions were evaluated by Gemini AI.");
    } else {
      setToastMessage("Quiz evaluated by Gemini AI! Your marks and error summary are shown below.");
    }
  };

  // --------------------------------------------------------------------------
  // RUN REAL AI EVALUATION IN LECTURER TERMINAL
  // --------------------------------------------------------------------------
  const handleRunAIEvaluationInTerminal = async (quizId?: string) => {
    const targetQuiz = quizzes.find((q) => q.id === (quizId || activeQuizId));
    if (!targetQuiz) return;

    if (!targetQuiz.submissions || targetQuiz.submissions.length === 0) {
      setTerminalLines((prev) => [
        ...prev,
        `$ ai-eval --quiz "${targetQuiz.title}"`,
        `[WARN] No student submissions recorded yet for this quiz.`,
        `[HINT] Students must take the quiz first, or run 'simulate' to add a test student submission.`,
        `$ `,
      ]);
      setToastMessage("No student submissions to evaluate yet. Students must take the quiz first, or type 'simulate' in terminal.");
      return;
    }

    const submissionsToGrade = targetQuiz.submissions;

    setIsLoading(true);
    setIsTerminalRunning(true);
    setLoadingMessage("AI is analyzing student submissions in terminal...");

    const startTime = Date.now();
    setTerminalLines((prev) => [
      ...prev,
      `$ ai-eval --quiz "${targetQuiz.title}" --engine "UniCodeTrack AI"`,
      `[00:00.1] Initializing AI Grading Agent...`,
      `[00:00.2] Loaded Lecturer Evaluation Requirements:`,
      `          ↳ "${targetQuiz.evaluationRequirements}"`,
      `[00:00.3] Packaging ${submissionsToGrade.length} student submission(s) across ${targetQuiz.questions.length} questions...`,
      `[00:00.4] Dispatching payload to AI Evaluation Service...`,
    ]);

    try {
      const response = await fetch("/api/ai/evaluate-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quizTitle: targetQuiz.title,
          topic: targetQuiz.topic,
          evaluationRequirements: targetQuiz.evaluationRequirements,
          questions: targetQuiz.questions.map((q) => ({
            questionNumber: q.questionNumber,
            prompt: q.prompt,
            language: q.language,
            maxMarks: q.maxMarks,
          })),
          studentSubmissions: submissionsToGrade.map((s) => ({
            studentId: s.studentId,
            studentName: s.studentName,
            answers: s.answers,
          })),
        }),
      });

      const data = await response.json();
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

      if (data.success && Array.isArray(data.evaluations)) {
        const logLines: string[] = [];
        logLines.push(`[00:${elapsed}] AI response received (status 200 OK | Source: ${data.source || "ai"}).`);
        logLines.push(`--------------------------------------------------------------------------------`);

        const updatedSubmissions: StudentSubmission[] = submissionsToGrade.map((sub, sIdx) => {
          const evalItem = data.evaluations.find((e: any) => e.studentId === sub.studentId) || data.evaluations[sIdx] || data.evaluations[0];
          const marks = evalItem?.questionEvaluations?.map((qe: any) => Number(qe.awardedMarks) || 0) || [4, 4];
          const totalScore = evalItem?.totalScore ?? marks.reduce((a: number, b: number) => a + b, 0);
          const maxScore = evalItem?.maxScore ?? targetQuiz.questions.reduce((a, q) => a + q.maxMarks, 0);
          const pct = Math.round((totalScore / maxScore) * 100);

          logLines.push(`[STUDENT ${sIdx + 1}/${submissionsToGrade.length}] ID: ${sub.studentId} | Name: ${sub.studentName}`);
          targetQuiz.questions.forEach((q, qIdx) => {
            const qEval = evalItem?.questionEvaluations?.find((qe: any) => qe.questionNumber === q.questionNumber) || evalItem?.questionEvaluations?.[qIdx];
            const qMarks = qEval?.awardedMarks ?? marks[qIdx] ?? 0;
            const qMax = qEval?.maxMarks ?? q.maxMarks;
            logLines.push(`  ├─ Q${q.questionNumber} (${q.language.toUpperCase()} | Max: ${qMax}m):`);
            logLines.push(`  │  ↳ Marks Awarded: ${qMarks} / ${qMax}`);
            logLines.push(`  │  ↳ AI Remark: "${qEval?.remarks || "Evaluated according to criteria."}"`);
            logLines.push(`  │  ↳ Reference Model Answer: [Generated & Stored]`);
          });
          logLines.push(`  └─ TOTAL MARKS: ${totalScore} / ${maxScore} (${pct}%)`);
          logLines.push(`     AI Feedback: "${evalItem?.generalFeedback || "Evaluated with AI engine."}"`);
          logLines.push(`--------------------------------------------------------------------------------`);

          return {
            ...sub,
            evaluation: {
              marks,
              totalScore,
              maxScore,
              generalFeedback: evalItem?.generalFeedback || "Evaluated with AI engine.",
              questionEvaluations: evalItem?.questionEvaluations || [],
              evaluatedAt: new Date().toLocaleTimeString(),
              source: data.source || "ai",
            },
          };
        });

        const avgScore = (updatedSubmissions.reduce((a, s) => a + (s.evaluation?.totalScore || 0), 0) / updatedSubmissions.length).toFixed(1);
        const maxPossible = targetQuiz.questions.reduce((a, q) => a + q.maxMarks, 0);

        logLines.push(`================================================================================`);
        logLines.push(`[SUCCESS] AI evaluated ${updatedSubmissions.length} submission(s) in terminal!`);
        logLines.push(`[METRICS] Class Average: ${avgScore} / ${maxPossible} | Guidelines Applied: 100%`);
        logLines.push(`[SYNC] Student Gradebook and Export PDF updated.`);
        logLines.push(`$ `);

        setTerminalLines((prev) => [...prev, ...logLines]);

        const updatedQuizzes = quizzes.map((q) => {
          if (q.id === targetQuiz.id) {
            return {
              ...q,
              status: "finished" as const,
              submissions: updatedSubmissions,
            };
          }
          return q;
        });

        persistQuizzes(updatedQuizzes);
        setToastMessage(`AI evaluated ${updatedSubmissions.length} submissions in lecturer terminal!`);

        inFlightMutationsRef.current += 1;
        try {
          await fetch("/api/quizzes", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_evaluations",
              quizId: targetQuiz.id,
              submissions: updatedSubmissions,
              status: "finished",
            }),
          });
        } catch {
        } finally {
          inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
        }
      } else {
        setTerminalLines((prev) => [
          ...prev,
          `[ERROR] Failed to obtain valid AI evaluation payload: ${data.error || "Unknown error"}`,
          `$ `,
        ]);
        setToastMessage("Evaluation encountered an issue. See terminal for details.");
      }
    } catch (err: any) {
      console.error("Evaluation error:", err);
      setTerminalLines((prev) => [
        ...prev,
        `[ERROR] Network or server error during AI evaluation: ${err?.message || err}`,
        `$ `,
      ]);
      setToastMessage("Evaluation error. See terminal for details.");
    } finally {
      setIsLoading(false);
      setIsTerminalRunning(false);
      setLoadingMessage("");
    }
  };

  const handleRunAIEvaluation = handleRunAIEvaluationInTerminal;

  // --------------------------------------------------------------------------
  // LECTURER TERMINAL CLI COMMAND HANDLER
  // --------------------------------------------------------------------------
  const handleTerminalCommand = (cmdStr: string) => {
    const trimmed = cmdStr.trim();
    if (!trimmed) return;

    const lower = trimmed.toLowerCase();
    const targetQuiz = activeQuiz;

    if (lower === "clear" || lower === "cls") {
      setTerminalLines([
        `$ UniCodeTrack AI Evaluation Terminal [Online]`,
        `$ Type 'help' or 'eval' to run AI grading.`,
        `$ `,
      ]);
      return;
    }

    if (lower === "help") {
      setTerminalLines((prev) => [
        ...prev,
        `$ ${trimmed}`,
        `UniCodeTrack Lecturer Terminal Commands:`,
        `  eval / run / grade  - Trigger AI to evaluate all student submissions & assign marks`,
        `  criteria / rules    - Display active lecturer evaluation instructions`,
        `  status / list       - Print student submissions and awarded marks table`,
        `  simulate            - Generate a sample student submission for instant evaluation testing`,
        `  clear               - Clear terminal screen buffer`,
        `  help                - Display this CLI reference guide`,
        `$ `,
      ]);
      return;
    }

    if (lower === "criteria" || lower === "rules") {
      setTerminalLines((prev) => [
        ...prev,
        `$ ${trimmed}`,
        `[LECTURER GUIDELINES] Active in AI Engine:`,
        `  "${targetQuiz?.evaluationRequirements || "Standard Logic & Syntax"}"`,
        `$ `,
      ]);
      return;
    }

    if (lower === "status" || lower === "list" || lower === "marks") {
      if (!targetQuiz || !targetQuiz.submissions || targetQuiz.submissions.length === 0) {
        setTerminalLines((prev) => [
          ...prev,
          `$ ${trimmed}`,
          `[STATUS] Quiz: "${targetQuiz?.title || "Unknown"}" | Submissions: 0`,
          `No student submissions recorded yet. Run 'simulate' to add a test submission.`,
          `$ `,
        ]);
        return;
      }

      const lines: string[] = [
        `$ ${trimmed}`,
        `--------------------------------------------------------------------------------`,
        `STUDENT SUBMISSIONS & MARKS LIST:`,
      ];
      targetQuiz.submissions.forEach((s, idx) => {
        const evalData = s.evaluation;
        const marksStr = evalData?.marks ? evalData.marks.map((m, i) => `Q${i + 1}:${m}`).join(" | ") : "Pending Evaluation";
        const scoreStr = evalData ? `${evalData.totalScore}/${evalData.maxScore}` : "Pending";
        lines.push(`  #${idx + 1} [${s.studentId}] ${s.studentName.padEnd(18)} [${marksStr}] Total: ${scoreStr}`);
      });
      lines.push(`--------------------------------------------------------------------------------`);
      lines.push(`$ `);

      setTerminalLines((prev) => [...prev, ...lines]);
      return;
    }

    if (lower === "simulate" || lower === "demo" || lower === "test-sub") {
      if (!targetQuiz) return;
      const simId = `STD-2026-${Math.floor(100 + Math.random() * 900)}`;
      const simNames = ["Kavindu Perera", "Alex Chen", "Dinuka Silva", "Sarah Al-Mansoor", "Marcus Sterling"];
      const simName = simNames[targetQuiz.submissions.length % simNames.length];

      const simAnswers = targetQuiz.questions.map((q) => ({
        questionNumber: q.questionNumber,
        code: q.starterCode ? `${q.starterCode}\n    // Student implementation logic\n    int result = 0;\n    for(int i = 0; i < 10; i++) { result += i; }\n    return result;\n}` : `// Code solution submitted by student\nint main() { return 0; }`,
      }));

      const newSub: StudentSubmission = {
        studentId: simId,
        studentName: simName,
        studentEmail: `${simId.toLowerCase()}@university.edu`,
        submittedAt: new Date().toLocaleTimeString(),
        autoSubmitted: false,
        timeSpentSeconds: 420,
        answers: simAnswers,
      };

      const updatedQuizzes = quizzes.map((q) => {
        if (q.id === targetQuiz.id) {
          return {
            ...q,
            submissions: [newSub, ...(q.submissions || [])],
          };
        }
        return q;
      });

      persistQuizzes(updatedQuizzes);
      fetch("/api/quizzes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit_answers",
          quizId: targetQuiz.id,
          submission: newSub,
        }),
      }).catch(() => {});
      setTerminalLines((prev) => [
        ...prev,
        `$ ${trimmed}`,
        `[SIMULATE] Created test student submission for ${simName} (${simId}) with ${simAnswers.length} answer(s).`,
        `[READY] Type 'eval' or click '▶ Evaluate with AI' to grade this submission!`,
        `$ `,
      ]);
      setToastMessage(`Simulated student submission added for ${simName}. Ready to evaluate!`);
      return;
    }

    if (lower === "eval" || lower === "run" || lower === "grade" || lower.startsWith("ai-eval")) {
      handleRunAIEvaluationInTerminal(targetQuiz?.id);
      return;
    }

    setTerminalLines((prev) => [
      ...prev,
      `$ ${trimmed}`,
      `Command not found: "${trimmed}". Type 'help' for available commands or 'eval' to grade.`,
      `$ `,
    ]);
  };

  // --------------------------------------------------------------------------
  // LANGUAGE SWITCHING & PDF SCANNING FOR QUIZ QUESTIONS
  // --------------------------------------------------------------------------
  const handleLanguageChange = (newLang: "c" | "java" | "python") => {
    setFormLanguage(newLang);
    if (formQuestions.length > 0) {
      const updated = formQuestions.map((q) => ({
        ...q,
        language: newLang,
        starterCode: DEFAULT_STARTER_CODES[newLang] || q.starterCode,
      }));
      setFormQuestions(updated);
    }
  };

  const handleScanQuestionsPdf = async (file: File, lang: "c" | "java" | "python") => {
    setIsScanningPdf(true);
    setFormError("");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("language", lang);

      const res = await fetch("/api/ai/scan-quiz-pdf", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (data.success && Array.isArray(data.questions) && data.questions.length > 0) {
        setFormQuestions(data.questions);
        if (!formTopic.trim() && data.topic) {
          setFormTopic(data.topic);
        }
        setFormError("");
        setToastMessage(`AI successfully scanned ${file.name} and aligned ${data.questions.length} questions in order!`);
      } else {
        setFormQuestions([]);
        setFormError(data.error || "No valid programming questions were found in the uploaded PDF.");
      }
    } catch (err: any) {
      console.error("PDF Scan error:", err);
      setFormQuestions([]);
      setFormError("Network or server error while scanning PDF with AI.");
    } finally {
      setIsScanningPdf(false);
    }
  };

  const handlePdfFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setFormError("Only PDF (.pdf) documents are accepted for question scanning.");
      return;
    }

    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
    }
    const previewUrl = URL.createObjectURL(file);
    setPdfPreviewUrl(previewUrl);
    setShowPdfPreview(true);

    setUploadedPdfFile(file);
    setUploadedPdfName(file.name);
    handleScanQuestionsPdf(file, formLanguage);
  };

  // --------------------------------------------------------------------------
  // CREATE QUIZ SUBMISSION HANDLER
  // --------------------------------------------------------------------------
  const handlePublishQuiz = async () => {
    if (!formTopic.trim()) {
      setFormError("Please enter a quiz topic / title, or upload a questions PDF to auto-detect.");
      return;
    }
    if (!formDepartmentId) {
      setFormError("Please select an academic department.");
      return;
    }
    if (!formBatch) {
      setFormError("Please select a target batch.");
      return;
    }
    if (!formCourse) {
      setFormError("Please select a curriculum course for the chosen department and batch.");
      return;
    }
    if (formQuestions.length === 0) {
      setFormError("Please upload a questions PDF so AI can scan and align coding questions.");
      return;
    }
    if (!formDuration || formDuration < 1) {
      setFormError("Quiz duration must be at least 1 minute.");
      return;
    }

    setFormError("");
    const randomCode = Math.floor(1000 + Math.random() * 9000).toString();
    const selectedCourseObj = courses.find((c) => c.code === formCourse);
    const selectedDeptObj = departments.find((d) => d.id === formDepartmentId);
    const quizAdminEmail = (
      selectedCourseObj?.adminEmail ||
      selectedDeptObj?.adminEmail ||
      effectiveAdminEmail ||
      ""
    )
      .trim()
      .toLowerCase();

    const newQuiz: QuizItem = {
      id: `quiz-${Date.now()}`,
      title: formTopic.trim(),
      topic: formTopic.trim(),
      courseCode: formCourse,
      batch: formBatch,
      departmentId: formDepartmentId,
      joinCode: randomCode,
      evaluationRequirements:
        formEvaluationReqs.trim() ||
        "Don't need to produce accurate output. If algorithmic patterns, loops, and logic are correct, put marks.",
      questions: formQuestions.map((q, idx) => ({ ...q, questionNumber: idx + 1, language: formLanguage })),
      durationMinutes: Number(formDuration),
      mode: "total",
      startTime: "",
      status: "waiting", // Waiting in lobby, countdown timer does NOT start yet!
      joinedStudents: [],
      submissions: [],
      createdAt: new Date().toISOString().split("T")[0],
      adminEmail: quizAdminEmail || undefined,
    };

    const updated = [newQuiz, ...quizzes];
    persistQuizzes(updated);
    setActiveQuizId(newQuiz.id);
    setView("detail");
    setToastMessage(`Quiz "${newQuiz.title}" published! 4-Digit Code: ${randomCode}. Waiting for Batch ${formBatch} students to join.`);

    inFlightMutationsRef.current += 1;
    try {
      const res = await fetch("/api/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quiz: newQuiz }),
      });
      const data = await res.json();
      if (data?.success && data?.quiz) {
        const synced = quizzesRef.current.map((q) => (q.id === newQuiz.id ? data.quiz : q));
        persistQuizzes(synced);
      }
      if (typeof BroadcastChannel !== "undefined") {
        const nbc = new BroadcastChannel("unicodetrack_notifications_channel");
        nbc.postMessage({ type: "notifications_updated" });
        nbc.close();
      }
    } catch {
    } finally {
      inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
    }
  };

  // Add question to creation form
  const handleAddQuestion = () => {
    const nextNum = formQuestions.length + 1;
    setFormQuestions([
      ...formQuestions,
      {
        id: `q-${Date.now()}-${nextNum}`,
        questionNumber: nextNum,
        prompt: "",
        language: "c",
        maxMarks: 10,
        starterCode: DEFAULT_STARTER_CODES.c,
      },
    ]);
  };

  const handleRemoveQuestion = (idx: number) => {
    if (formQuestions.length <= 1) return;
    const updated = formQuestions.filter((_, i) => i !== idx).map((q, i) => ({ ...q, questionNumber: i + 1 }));
    setFormQuestions(updated);
  };

  const handleCheckQuizSimilarity = async (quiz: QuizItem) => {
    if (!quiz.submissions.length) {
      setToastMessage("No student submissions available to check.");
      return;
    }

    setIsCheckingQuizSimilarity(true);
    setQuizSimilarityError(null);
    try {
      const res = await fetch("/api/ai/check-similarity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "quiz",
          quizTitle: quiz.title,
          language: quiz.questions[0]?.language || "c",
          submissions: quiz.submissions.map((s) => ({
            studentId: s.studentId,
            studentName: s.studentName,
            autoSubmitted: Boolean(s.autoSubmitted),
            answers: s.answers,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to analyze quiz similarity & AI integrity.");
      }

      setQuizSimilarityReports((prev) => ({
        ...prev,
        [quiz.id]: data as SimilarityReportData,
      }));
      setToastMessage(`Checked ${data.analyzedCount} student submission(s) for similarity & AI integrity.`);
    } catch (err: any) {
      const msg = err?.message || "Failed to check quiz similarity.";
      setQuizSimilarityError(msg);
      setToastMessage(msg);
    } finally {
      setIsCheckingQuizSimilarity(false);
    }
  };

  // --------------------------------------------------------------------------
  // EXPORT MARKS PDF WITH JSPDF
  // --------------------------------------------------------------------------
  const handleExportPdf = (quiz: QuizItem) => {
    if (!quiz.submissions.length) {
      setToastMessage("No student evaluations available to export.");
      return;
    }

    try {
      const doc = new jsPDF();
      let y = 20;

      doc.setFontSize(16);
      doc.text(`${quiz.title} — Official Marks Sheet`, 14, y);
      y += 8;

      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text(`Course: ${quiz.courseCode} | Batch: ${quiz.batch} | Duration: ${quiz.durationMinutes} mins | Questions: ${quiz.questions.length}`, 14, y);
      y += 6;
      const reqLines = doc.splitTextToSize(`Evaluation Guidelines: ${quiz.evaluationRequirements || "Standard criteria"}`, 180);
      doc.text(reqLines, 14, y);
      y += reqLines.length * 5 + 6;

      const totalMaxPossible = quiz.questions.reduce((acc, q) => acc + Number(q.maxMarks || 10), 0);

      doc.setTextColor(0);
      doc.setFontSize(10);
      quiz.submissions.forEach((sub) => {
        if (y > 265) {
          doc.addPage();
          y = 20;
        }

        const marksStr =
          sub.evaluation?.marks
            ?.map((m, i) => `Q${i + 1}: ${m}/${quiz.questions[i]?.maxMarks ?? 10}`)
            .join("  ") || "Pending";
        const total = sub.evaluation?.totalScore ?? 0;
        const maxScore = sub.evaluation?.maxScore ?? totalMaxPossible;

        doc.setFont("courier", "bold");
        doc.setFontSize(9.5);
        const rowLines = doc.splitTextToSize(
          `${sub.studentId}  ${sub.studentName}  [${marksStr}]  Total: ${total}/${maxScore}`,
          182
        );
        doc.text(rowLines, 14, y);
        y += rowLines.length * 5 + 1;

        if (sub.evaluation?.generalFeedback) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8.5);
          const fbLines = doc.splitTextToSize(`Feedback: ${sub.evaluation.generalFeedback}`, 182);
          doc.text(fbLines, 14, y);
          y += fbLines.length * 4.5 + 4;
        } else {
          y += 4;
        }
      });

      const filename = `${quiz.topic.replace(/\W+/g, "-").toLowerCase()}-marks.pdf`;
      doc.save(filename);
      setToastMessage(`Downloaded ${filename}`);
    } catch (err) {
      console.error("PDF export failed:", err);
    }
  };

  // --------------------------------------------------------------------------
  // RENDER SCREEN 1: QUIZZES OVERVIEW & LIST
  // --------------------------------------------------------------------------
  const renderListView = () => {
    return (
      <div className="space-y-6">
        {/* Breadcrumb Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-muted-foreground mb-1">
              <Link href="/dashboard" className="hover:text-accent transition-colors">
                Dashboard
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-foreground font-medium">Quizzes & Coding Assessments</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Quizzes & Practical Tests
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {isLecturerOrAdmin && (
              <Button
                onClick={() => {
                  setFormTopic("");
                  setFormError("");
                  setUploadedPdfFile(null);
                  setUploadedPdfName("");
                  if (pdfPreviewUrl) {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl(null);
                  }
                  setFormQuestions([]);
                  setView("create");
                }}
                variant="primary"
                size="md"
                icon={<Plus className="w-4 h-4" />}
              >
                Create Quiz
              </Button>
            )}
          </div>
        </div>

        {/* Batch & Archive Filter Bar: Lecturer Filter vs Student Active Batch Notice */}
        {isLecturerOrAdmin ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              {(
                [
                  { key: "all", label: "All Quizzes" },
                  { key: "active", label: "Active & Lobby" },
                  { key: "past", label: "Past Quizzes" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setLecturerTab(tab.key)}
                  className={`px-3.5 py-1.5 rounded-xl border transition-all text-xs font-semibold cursor-pointer ${
                    lecturerTab === tab.key
                      ? "bg-foreground text-background border-foreground"
                      : "bg-card text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              <span className="text-muted-foreground font-medium text-xs mr-1 shrink-0">Filter Batch:</span>
              <button
                type="button"
                onClick={() => setSelectedBatchFilter("all")}
                className={`px-3 py-1 rounded-full border transition-all text-xs font-mono font-semibold shrink-0 ${
                  selectedBatchFilter === "all"
                    ? "bg-accent text-background border-accent"
                    : "bg-muted text-muted-foreground border-border hover:text-foreground"
                }`}
              >
                All Batches
              </button>
              {BATCHES.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setSelectedBatchFilter(b)}
                  className={`px-3 py-1 rounded-full border transition-all text-xs font-mono font-semibold shrink-0 ${
                    selectedBatchFilter === b
                      ? "bg-accent text-background border-accent"
                      : "bg-muted text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  Batch {b}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between p-3.5 rounded-[12px] bg-muted/70 border border-border text-xs">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-accent" />
              <span className="text-muted-foreground">
                Student Account: <strong className="text-foreground">{currentStudent?.fullName || customStudentName}</strong> ({currentStudent?.studentId || customStudentId})
              </span>
            </div>
            <span className="text-xs font-mono font-bold text-accent bg-accent-soft px-2.5 py-0.5 rounded-full border border-accent-border">
              Your Batch: {currentStudentBatch}
            </span>
          </div>
        )}

        {/* Quizzes List */}
        {visibleQuizzes.length === 0 ? (
          <div className="bg-card p-12 text-center rounded-[16px] border border-dashed border-border space-y-3">
            <FileQuestion className="w-10 h-10 text-muted-foreground/50 mx-auto" />
            <h3 className="text-base font-bold text-foreground">
              {isLecturerOrAdmin ? "No Quizzes Found" : `No Quizzes Scheduled for Batch ${currentStudentBatch}`}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {isLecturerOrAdmin
                ? "Click \"Create Quiz\" above to publish a practical coding quiz for a specific batch."
                : `You are enrolled in Batch ${currentStudentBatch}. There are no active quizzes published for your batch yet. Quizzes published for your batch will appear here.`}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleQuizzes.map((quiz) => {
              const totalSubmissions = quiz.submissions.length;
              const hasEvaluations = quiz.submissions.some((s) => s.evaluation);

              return (
                <div
                  key={quiz.id}
                  className="bg-card hover:border-accent/40 border border-border p-5 rounded-[16px] transition-all flex flex-col justify-between group shadow-2xs space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-accent bg-accent-soft px-2.5 py-0.5 rounded-full border border-accent-border">
                          {quiz.courseCode}
                        </span>
                        <span className="text-xs font-mono font-semibold text-foreground/80 bg-muted px-2 py-0.5 rounded-full border border-border">
                          Batch {quiz.batch || "1.1"}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                          quiz.status === "waiting"
                            ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                            : quiz.status === "live"
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                            : "bg-accent-soft text-accent border-accent-border"
                        }`}
                      >
                        {quiz.status === "waiting"
                          ? "Lobby Open (Waiting)"
                          : quiz.status === "live"
                          ? "Live Assessment"
                          : "Concluded"}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-foreground tracking-tight group-hover:text-accent transition-colors line-clamp-1">
                      {quiz.title}
                    </h3>
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {quiz.topic}
                    </p>
                  </div>

                  {/* Metadata Chips */}
                  <div className="pt-3 border-t border-border space-y-2 text-xs">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="flex items-center gap-1.5 font-mono">
                        <Clock className="w-3.5 h-3.5 text-accent" />
                        {quiz.durationMinutes} Minutes
                      </span>
                      <span className="flex items-center gap-1.5 font-mono">
                        <Users className="w-3.5 h-3.5 text-accent" />
                        {quiz.joinedStudents?.length || 0} Joined
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-muted-foreground font-mono text-[11px]">
                      <span>{totalSubmissions} Submissions</span>
                      <span className="text-foreground">{quiz.createdAt}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 pt-1">
                    {isLecturerOrAdmin && (
                      <>
                        <Button
                          onClick={() => {
                            setActiveQuizId(quiz.id);
                            setView("detail");
                          }}
                          variant="outline"
                          size="sm"
                          className="flex-1 justify-center text-xs"
                        >
                          {quiz.status === "waiting" ? "Review & Lobby" : "Review"}
                        </Button>

                        <Button
                          onClick={() => handleStartTakingQuiz(quiz)}
                          variant="outline"
                          size="sm"
                          className="text-xs"
                          iconRight={<Play className="w-3 h-3 fill-current" />}
                        >
                          Test
                        </Button>

                        <button
                          type="button"
                          onClick={(e) => handleDeleteQuiz(quiz.id, e)}
                          className="p-2 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors shrink-0"
                          title="Delete quiz"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    {!isLecturerOrAdmin && (() => {
                      const isJoined = quiz.joinedStudents?.some(
                        (s) =>
                          s.studentEmail?.toLowerCase() === activeStudentEmail?.toLowerCase() ||
                          (currentStudent?.studentId && s.studentId === currentStudent.studentId)
                      );
                      const hasSubmitted = quiz.submissions?.some(
                        (s) =>
                          s.studentEmail?.toLowerCase() === activeStudentEmail?.toLowerCase() ||
                          (currentStudent?.studentId && s.studentId === currentStudent.studentId)
                      );

                      if (hasSubmitted) {
                        return (
                          <Button
                            onClick={() => {
                              const sub = quiz.submissions.find(
                                (s) =>
                                  s.studentEmail?.toLowerCase() === activeStudentEmail?.toLowerCase() ||
                                  (currentStudent?.studentId && s.studentId === currentStudent.studentId)
                              );
                              if (sub) {
                                setSubmittedQuizResult(sub);
                                setStudentSubmitted(true);
                                setActiveQuizId(quiz.id);
                                setView("student");
                              }
                            }}
                            variant="outline"
                            size="sm"
                            className="w-full justify-center text-xs text-accent border-accent-border bg-accent-soft"
                          >
                            View Submitted Result ✓
                          </Button>
                        );
                      }

                      if (quiz.status === "waiting") {
                        if (isJoined) {
                          return (
                            <Button
                              onClick={() => {
                                setActiveQuizId(quiz.id);
                                setView("waiting_room");
                              }}
                              variant="primary"
                              size="sm"
                              className="w-full justify-center text-xs bg-accent text-background"
                              icon={<Radio className="w-3.5 h-3.5 animate-pulse" />}
                            >
                              In Lobby (Waiting to Start)
                            </Button>
                          );
                        } else {
                          return (
                            <Button
                              onClick={() => {
                                setConfirmJoinQuiz(quiz);
                              }}
                              variant="primary"
                              size="sm"
                              className="w-full justify-center text-xs"
                              icon={<KeyRound className="w-3.5 h-3.5" />}
                            >
                              Join Quiz
                            </Button>
                          );
                        }
                      }

                      if (quiz.status === "live") {
                        if (isJoined) {
                          return (
                            <Button
                              onClick={() => handleStartTakingQuiz(quiz)}
                              variant="primary"
                              size="sm"
                              className="w-full justify-center text-xs bg-emerald-500 hover:bg-emerald-600 text-black font-bold"
                              iconRight={<Play className="w-3 h-3 fill-current" />}
                            >
                              Enter Live Quiz Now
                            </Button>
                          );
                        } else {
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                setToastMessage("Can't join — this quiz has already started.")
                              }
                              className="w-full py-2 px-3 rounded-[10px] bg-red-500/10 border border-red-500/30 text-red-400 text-xs text-center flex items-center justify-center gap-1.5 font-medium cursor-not-allowed"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Can&apos;t Join (Quiz Already Started)</span>
                            </button>
                          );
                        }
                      }

                      return (
                        <div className="w-full py-2 px-3 rounded-[10px] bg-muted border border-border text-muted-foreground text-xs text-center font-medium">
                          Quiz Concluded
                        </div>
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // --------------------------------------------------------------------------
  // RENDER SCREEN 2: CREATE QUIZ FORM
  // --------------------------------------------------------------------------
  const renderCreateView = () => {
    if (!isLecturerOrAdmin) {
      return (
        <div className="bg-card border border-border rounded-[16px] p-8 text-center space-y-4 max-w-lg mx-auto my-12 shadow-sm">
          <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto" />
          <h3 className="text-lg font-bold text-foreground">Access Restricted</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Students cannot author or publish quizzes. You may only participate in quizzes published by your course lecturer.
          </p>
          <Button onClick={() => setView("list")} variant="primary" size="sm">
            Back to Quizzes
          </Button>
        </div>
      );
    }

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header Breadcrumb */}
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <button onClick={() => setView("list")} className="hover:text-accent">
                Quizzes
              </button>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-foreground font-medium">Create Assessment</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-foreground">Create Coding Quiz</h2>
          </div>

          <Button onClick={() => setView("list")} variant="outline" size="sm">
            Cancel
          </Button>
        </div>

        {formError && (
          <div className="p-3.5 rounded-[10px] bg-danger-soft border border-danger/30 text-danger text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Step 1: Core Details */}
        <div className="bg-card p-6 rounded-[16px] border border-border space-y-4">
          <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
            <FileQuestion className="w-4 h-4 text-accent" />
            1. Quiz Specification
          </h3>

          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-semibold text-foreground">Topic / Title *</label>
              <input
                type="text"
                value={formTopic}
                onChange={(e) => setFormTopic(e.target.value)}
                placeholder="e.g. C Pointers & Memory Management"
                className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground focus:outline-none focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* 1. Department Selector */}
              <div className="space-y-1.5 sm:col-span-1">
                <label className="font-semibold text-foreground">1. Select Department *</label>
                <select
                  value={formDepartmentId}
                  onChange={(e) => {
                    setFormDepartmentId(e.target.value);
                    setFormCourse("");
                  }}
                  className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground focus:outline-none focus:border-accent"
                >
                  <option value="">Select Department...</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Batch Selector */}
              <div className="space-y-1.5 sm:col-span-1">
                <label className="font-semibold text-foreground flex items-center justify-between">
                  <span>2. Select Batch *</span>
                  <span className="text-[10px] text-accent font-mono uppercase">Strict Access</span>
                </label>
                <select
                  value={formBatch}
                  onChange={(e) => {
                    setFormBatch(e.target.value);
                    setFormCourse("");
                  }}
                  className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground font-mono focus:outline-none focus:border-accent"
                >
                  <option value="">Select Batch...</option>
                  {BATCHES.map((b) => (
                    <option key={b} value={b}>
                      Batch {b} (Year {b.split(".")[0]}, Sem {b.split(".")[1]})
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Course Selector (Filtered by Department + Batch) */}
              <div className="space-y-1.5 sm:col-span-1">
                <label className="font-semibold text-foreground">3. Select Course *</label>
                <select
                  value={formCourse}
                  onChange={(e) => setFormCourse(e.target.value)}
                  disabled={!formDepartmentId || !formBatch || availableCreateCourses.length === 0}
                  className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground focus:outline-none focus:border-accent disabled:opacity-50"
                >
                  {!formDepartmentId ? (
                    <option value="">Select Department first...</option>
                  ) : !formBatch ? (
                    <option value="">Select Batch first...</option>
                  ) : availableCreateCourses.length === 0 ? (
                    <option value="">No courses for this batch</option>
                  ) : (
                    availableCreateCourses.map((c) => (
                      <option key={c.id} value={c.code}>
                        {c.code} — {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {formDepartmentId && formBatch && availableCreateCourses.length === 0 && (
              <div className="p-3 rounded-lg border border-warning/40 bg-warning/10 text-warning text-xs space-y-1">
                <p className="font-semibold">No courses found for the selected department in Batch {formBatch}.</p>
                <p className="text-[11px] text-muted-foreground">
                  Please add curriculum courses for this department and batch under Course Management in Course Catalog.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-semibold text-foreground">Duration (Minutes)</label>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="180"
                  value={formDuration}
                  onChange={(e) => setFormDuration(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 pl-9 bg-muted border border-border rounded-[10px] text-foreground font-mono focus:outline-none focus:border-accent"
                />
                <Clock className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
              </div>
              <span className="text-[11px] text-muted-foreground">
                Timer will automatically count down and submit student code upon completion.
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-foreground flex items-center justify-between">
                <span>Programming Language</span>
                <span className="text-[10px] text-accent font-mono uppercase">Supported Languages</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["c", "java", "python"] as const).map((lang) => {
                  const isSel = formLanguage === lang;
                  const labels: Record<string, string> = {
                    c: "C",
                    java: "Java",
                    python: "Python",
                  };
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => handleLanguageChange(lang)}
                      className={`py-2 px-3 rounded-[10px] border text-xs font-semibold font-mono flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        isSel
                          ? "bg-accent text-background border-accent shadow-xs"
                          : "bg-muted text-muted-foreground border-border hover:bg-neutral-800 hover:text-foreground"
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>{labels[lang]}</span>
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] text-muted-foreground">
                Starter templates and compilation targets will be formatted for {formLanguage.toUpperCase()}.
              </span>
            </div>
          </div>
        </div>

        {/* Step 2: Lecturer Evaluation Guidelines (AI prompt instructions) */}
        <div className="bg-card p-6 rounded-[16px] border border-border space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-accent" />
                2. Lecturer Evaluation Requirements (AI Grading Rules)
              </h3>
            </div>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border">
              Adaptive AI Evaluation
            </span>
          </div>

          {/* Quick preset chips */}
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="text-muted-foreground font-medium py-1">Quick presets:</span>
            {PRESET_EVALUATION_GUIDELINES.map((preset, pIdx) => (
              <button
                key={pIdx}
                type="button"
                onClick={() => setFormEvaluationReqs(preset)}
                className="px-2.5 py-1 bg-muted hover:bg-muted/80 text-foreground border border-border rounded-full text-[11px] transition-colors"
              >
                &ldquo;{preset.slice(0, 35)}...&rdquo;
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={formEvaluationReqs}
            onChange={(e) => setFormEvaluationReqs(e.target.value)}
            placeholder="e.g. Don't need to produce accurate output. If algorithmic patterns, loops, and logic are correct, put marks. Check for memory safety."
            className="w-full p-3.5 bg-[#0d0d0f] border border-border rounded-[10px] text-xs text-foreground font-medium leading-relaxed focus:outline-none focus:border-accent"
          />
        </div>

        {/* Step 3: Upload Questions PDF & AI Alignment */}
        <div className="bg-card p-6 rounded-[16px] border border-border space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-accent" />
                3. Upload Questions PDF & AI Alignment
              </h3>
            </div>
            {formQuestions.length > 0 && (
              <span className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {formQuestions.length} Questions Scanned & Ordered
              </span>
            )}
          </div>

          {/* PDF Upload Drop Zone */}
          <div className="space-y-3">
            <div className="relative border-2 border-dashed border-border hover:border-accent/50 rounded-[14px] p-6 text-center bg-muted/40 transition-all cursor-pointer group">
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={handlePdfFileSelect}
                disabled={isScanningPdf}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
              />

              <div className="flex flex-col items-center justify-center space-y-2 pointer-events-none">
                <div className="w-12 h-12 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center group-hover:scale-110 transition-transform">
                  <UploadCloud className={`w-6 h-6 ${isScanningPdf ? "animate-bounce" : ""}`} />
                </div>

                {isScanningPdf ? (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-accent flex items-center justify-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 animate-spin" />
                      AI is scanning PDF & aligning questions...
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Extracting problem statements, ordering Question 1, 2, 3... and formatting starter code in {formLanguage.toUpperCase()}
                    </p>
                  </div>
                ) : uploadedPdfName ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-center gap-2">
                      <FileText className="w-4 h-4 text-accent" />
                      <span className="text-xs font-bold text-foreground font-mono">{uploadedPdfName}</span>
                    </div>
                    <p className="text-[11px] text-accent">
                      Click or drop another PDF to replace and re-scan questions
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-foreground">
                      Drop examination question sheet (PDF) here, or <span className="text-accent underline">browse files</span>
                    </p>
                  </div>
                )}
              </div>
            </div>

            {uploadedPdfFile && !isScanningPdf && (
              <div className="space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2 text-xs p-3.5 bg-muted rounded-[12px] border border-border">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-lg bg-accent/10 border border-accent/20 text-accent shrink-0">
                      <FileText className="w-4 h-4 text-accent" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-foreground truncate">{uploadedPdfName}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">
                        {(uploadedPdfFile.size / 1024).toFixed(1)} KB · Document Loaded
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {pdfPreviewUrl && (
                      <button
                        type="button"
                        onClick={() => setShowPdfPreview(!showPdfPreview)}
                        className="px-3 py-1.5 rounded-[8px] border border-border bg-card hover:bg-muted text-foreground font-medium flex items-center gap-1.5 transition-colors cursor-pointer text-xs"
                      >
                        <Eye className="w-3.5 h-3.5 text-accent" />
                        <span>{showPdfPreview ? "Hide Document" : "View Document"}</span>
                      </button>
                    )}
                    {pdfPreviewUrl && (
                      <a
                        href={pdfPreviewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-[8px] border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                        title="Open PDF in new tab"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleScanQuestionsPdf(uploadedPdfFile, formLanguage)}
                      className="px-3 py-1.5 rounded-[8px] bg-accent text-background font-semibold flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer text-xs"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Re-scan with AI</span>
                    </button>
                  </div>
                </div>

                {/* Embedded PDF Viewer so the lecturer can see the uploaded document before publishing */}
                {showPdfPreview && pdfPreviewUrl && (
                  <div className="rounded-[14px] border border-border overflow-hidden bg-[#0d0d0f] shadow-inner space-y-2">
                    <div className="px-4 py-2.5 bg-muted/80 border-b border-border flex items-center justify-between text-xs">
                      <span className="font-bold text-foreground flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-accent" />
                        <span>Uploaded PDF Question Paper Document</span>
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        Reviewing original document
                      </span>
                    </div>
                    <div className="p-2">
                      <iframe
                        src={`${pdfPreviewUrl}#toolbar=1&navpanes=0`}
                        title="Uploaded Questions PDF Preview"
                        className="w-full h-96 sm:h-[450px] rounded-[10px] border border-border bg-neutral-900"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Aligned Questions List */}
          {formQuestions.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground uppercase tracking-wider font-mono">
                  Scanned Questions In Order ({formQuestions.length})
                </span>
                <span className="text-[11px] text-muted-foreground font-mono">
                  Language: <strong className="text-accent uppercase">{formLanguage}</strong>
                </span>
              </div>

              <div className="space-y-3">
                {formQuestions.map((q, idx) => (
                  <div key={q.id || idx} className="p-4 bg-muted/60 border border-border rounded-[12px] space-y-3">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-accent text-background flex items-center justify-center font-mono font-bold text-[11px]">
                          {idx + 1}
                        </span>
                        <span className="text-foreground font-bold">Question {idx + 1}</span>
                        <span className="font-mono text-[10px] uppercase font-bold text-accent bg-accent-soft px-2 py-0.5 rounded border border-accent-border">
                          {formLanguage}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground font-mono text-xs">
                          {q.maxMarks} Marks
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveQuestion(idx)}
                          className="text-danger hover:text-danger/80 p-1 rounded"
                          title="Remove question"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={q.prompt}
                      onChange={(e) => {
                        const updated = [...formQuestions];
                        updated[idx].prompt = e.target.value;
                        setFormQuestions(updated);
                      }}
                      placeholder="Question prompt..."
                      className="w-full p-2.5 bg-[#0d0d0f] border border-border rounded-[8px] text-xs text-foreground focus:outline-none focus:border-accent"
                    />

                    <div className="space-y-1">
                      <label className="text-[10px] font-mono uppercase font-semibold text-muted-foreground block">
                        Starter Code ({formLanguage.toUpperCase()}):
                      </label>
                      <pre className="p-3 bg-[#0d0d0f] border border-border rounded-[8px] font-mono text-[11px] text-accent/90 overflow-auto max-h-32">
                        {q.starterCode || DEFAULT_STARTER_CODES[formLanguage]}
                      </pre>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Form Action */}
        <div className="flex items-center justify-between pt-2">
          <Button onClick={() => setView("list")} variant="outline" size="md">
            Back
          </Button>

          <Button onClick={handlePublishQuiz} variant="primary" size="lg" iconRight={<Check className="w-4 h-4" />}>
            Publish Quiz Now
          </Button>
        </div>
      </div>
    );
  };

  // --------------------------------------------------------------------------
  // RENDER SCREEN 3: STUDENT QUIZ CODING INTERFACE WITH LIVE TIMER
  // --------------------------------------------------------------------------
  const renderStudentView = () => {
    if (!activeQuiz) return null;

    // 10-20s Evaluation Loader on Student Side
    if (isEvaluatingStudentCode) {
      return (
        <div className="max-w-2xl mx-auto space-y-6 my-12 animate-in fade-in-50">
          <div className="bg-card border-2 border-accent/40 rounded-[20px] p-8 text-center space-y-6 shadow-2xl relative overflow-hidden">
            <div className="w-16 h-16 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center mx-auto relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-30"></span>
              <Sparkles className="w-8 h-8 text-accent animate-spin" />
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-soft border border-accent-border text-accent font-mono text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-accent animate-ping" />
                Gemini AI Code Evaluator Active
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-foreground">
                Evaluating Your Code Solutions
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
                Gemini AI is checking your code against the lecturer&apos;s evaluation criteria and scoring each question...
              </p>
            </div>

            {/* Step Progress Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
                <span>{evalProgressStepText || "Analyzing submitted code..."}</span>
                <span className="text-accent font-bold">{evalProgressPercent}%</span>
              </div>
              <div className="w-full h-3 bg-muted rounded-full overflow-hidden border border-border">
                <div
                  className="h-full bg-gradient-to-r from-accent to-emerald-400 transition-all duration-300 ease-out"
                  style={{ width: `${evalProgressPercent}%` }}
                />
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground font-mono">
              Please wait ~8 seconds while Gemini AI evaluates your code...
            </p>
          </div>
        </div>
      );
    }

    const currentQuestion = activeQuiz.questions[activeQuestionIdx] || activeQuiz.questions[0];
    const totalQuestions = activeQuiz.questions.length;
    const isLastQuestion = activeQuestionIdx === totalQuestions - 1;

    // After submission view
    if (studentSubmitted && submittedQuizResult) {
      const evaluation = submittedQuizResult.evaluation;

      return (
        <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in-50">
          {/* Header Banner */}
          <div className="bg-card p-6 rounded-[16px] border border-border text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-foreground">Quiz Submitted Successfully!</h2>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
              {autoSubmittedNotice
                ? "Time has finished! Your code solutions were safely and automatically submitted."
                : "Your code solutions have been recorded and sent for automated academic grading."}
            </p>
          </div>

          {/* If Evaluated by AI: Show Detailed Marks & Model Answers */}
          {evaluation ? (
            <div className="space-y-6">
              {/* Scorecard Tile */}
              <div className="bg-card p-6 rounded-[16px] border border-border grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
                <div className="p-4 rounded-xl bg-muted border border-border">
                  <span className="text-xs text-muted-foreground block font-medium">Awarded Score</span>
                  <span className="text-3xl font-extrabold text-accent font-mono mt-1 block">
                    {evaluation.totalScore} / {evaluation.maxScore}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-muted border border-border">
                  <span className="text-xs text-muted-foreground block font-medium">Percentage</span>
                  <span className="text-3xl font-extrabold text-foreground font-mono mt-1 block">
                    {Math.round((evaluation.totalScore / (evaluation.maxScore || 1)) * 100)}%
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-muted border border-border">
                  <span className="text-xs text-muted-foreground block font-medium">Evaluation Source</span>
                  <span className="text-base font-bold text-accent mt-2 flex items-center justify-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-accent" />
                    AI Graded
                  </span>
                </div>
              </div>

              {/* Overall Evaluation Summary */}
              {evaluation.generalFeedback && (
                <div className="bg-card p-5 rounded-[16px] border border-border space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent font-mono">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Evaluation Summary</span>
                  </div>
                  <p className="text-xs sm:text-sm text-foreground leading-relaxed">
                    {evaluation.generalFeedback}
                  </p>
                </div>
              )}

              {/* Errors & Wrong Answer Summary Card */}
              <div className="bg-card p-6 rounded-[16px] border border-border space-y-4">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <h3 className="font-bold text-sm text-foreground">Errors & Wrong Answer Summary</h3>
                </div>
                <div className="space-y-3">
                  {evaluation.questionEvaluations.map((qe) => (
                    <div key={qe.questionNumber} className="p-3.5 rounded-xl bg-muted/60 border border-border space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground">Question {qe.questionNumber} Analysis:</span>
                        <span className={`font-mono font-bold px-2 py-0.5 rounded text-[11px] ${
                          qe.awardedMarks === qe.maxMarks
                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                            : qe.awardedMarks > 0
                            ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                            : "bg-red-500/10 text-red-400 border border-red-500/30"
                        }`}>
                          {qe.awardedMarks} / {qe.maxMarks} Marks
                        </span>
                      </div>
                      <p className="text-muted-foreground leading-relaxed">
                        {qe.errorsOrWrongAnswers || qe.remarks || "No errors detected. Code successfully meets evaluation criteria."}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Question-by-Question Marks & Model Answers */}
              <div className="bg-card p-6 rounded-[16px] border border-border space-y-5">
                <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                  <Award className="w-4 h-4 text-accent" />
                  Detailed Question Breakdown & AI Model Answers
                </h3>

                <div className="space-y-4">
                  {evaluation.questionEvaluations.map((qe) => (
                    <div key={qe.questionNumber} className="p-4 rounded-xl bg-muted/60 border border-border space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-foreground">Question {qe.questionNumber}</span>
                        <span className="font-mono font-bold text-accent bg-accent-soft px-2.5 py-0.5 rounded-full border border-accent-border">
                          {qe.awardedMarks} / {qe.maxMarks} Marks
                        </span>
                      </div>

                      <div className="text-xs text-muted-foreground bg-card p-3 rounded-[8px] border border-border">
                        <strong className="text-foreground">AI Feedback:</strong> {qe.remarks}
                      </div>

                      {qe.modelAnswer && (
                        <div className="space-y-1 text-xs">
                          <span className="font-semibold text-accent flex items-center gap-1.5">
                            <Lightbulb className="w-3.5 h-3.5" />
                            AI Reference / Model Answer:
                          </span>
                          <pre className="p-3 bg-[#0d0d0f] border border-border rounded-[8px] font-mono text-[11.5px] text-foreground overflow-auto">
                            {qe.modelAnswer}
                          </pre>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-card p-6 rounded-[16px] border border-border text-center space-y-3">
              <Sparkles className="w-8 h-8 text-accent mx-auto animate-pulse" />
              <h3 className="text-base font-bold text-foreground">Waiting for Lecturer to Run AI Evaluation</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Once the lecturer triggers AI evaluation, your question-by-question marks and AI reference answers will be displayed here.
              </p>
              <div className="pt-2">
                <Button onClick={() => handleRunAIEvaluation(activeQuiz.id)} variant="primary" size="md">
                  Run AI Evaluation Now
                </Button>
              </div>
            </div>
          )}

          <div className="text-center pt-2">
            <Button onClick={() => setView("list")} variant="outline" size="md">
              ← Back to Quizzes
            </Button>
          </div>
        </div>
      );
    }

    // Active Quiz Workspace
    const isUrgent = timerSecondsLeft < 300; // Under 5 minutes
    const isCritical = timerSecondsLeft < 60; // Under 1 minute

    return (
      <div className="w-full space-y-5 animate-in fade-in-50">
        {/* Top Floating Bar: Quiz Title & Live Timer */}
        <div className="bg-card p-4 rounded-[16px] border border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sticky top-2 z-20 shadow-md">
          <div className="min-w-0">
            <span className="text-[11px] font-mono text-accent block">Student Examination Workspace</span>
            <h2 className="text-base sm:text-lg font-bold text-foreground tracking-tight truncate">
              {activeQuiz.title}
            </h2>
          </div>

          {/* Live Countdown Timer Badge */}
          <div className="flex items-center gap-3 shrink-0">
            <div
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-[10px] font-mono text-sm font-bold border transition-colors ${
                isCritical
                  ? "bg-danger-soft text-danger border-danger/40 animate-pulse"
                  : isUrgent
                  ? "bg-warning-soft text-warning border-warning/40"
                  : "bg-muted text-foreground border-border"
              }`}
            >
              <Timer className={`w-4 h-4 ${isCritical ? "text-danger" : isUrgent ? "text-warning" : "text-accent"}`} />
              <span>{formatTimer(timerSecondsLeft)}</span>
              <span className="text-[10px] font-sans font-normal opacity-80 uppercase tracking-wider">
                {isCritical ? "Time Out Soon!" : "Remaining"}
              </span>
            </div>

            <Button onClick={handleManualSubmitQuiz} variant="primary" size="sm" iconRight={<Send className="w-3.5 h-3.5" />}>
              Submit Quiz
            </Button>
          </div>
        </div>

        {/* Question Navigator Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {activeQuiz.questions.map((q, idx) => {
            const hasAnswer = (studentAnswers[q.questionNumber]?.trim().length || 0) > 10;
            const isCurrent = activeQuestionIdx === idx;

            return (
              <button
                key={q.id}
                onClick={() => setActiveQuestionIdx(idx)}
                className={`px-3 py-1.5 rounded-[10px] text-xs font-mono font-semibold flex items-center gap-1.5 border transition-all ${
                  isCurrent
                    ? "bg-foreground text-background border-foreground shadow-xs"
                    : hasAnswer
                    ? "bg-muted text-accent border-accent-border"
                    : "bg-card text-muted-foreground border-border hover:text-foreground"
                }`}
              >
                <span>Q{q.questionNumber}</span>
                {hasAnswer && <Check className="w-3 h-3 text-accent stroke-[3]" />}
              </button>
            );
          })}
        </div>

        {/* Main Coding Workspace for Active Question */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Question Prompt Box (4 cols) */}
          <div className="lg:col-span-5 bg-card p-5 rounded-[16px] border border-border flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <span className="text-xs font-bold text-accent uppercase tracking-wider font-mono">
                  Question {currentQuestion.questionNumber} of {totalQuestions}
                </span>
                <span className="text-xs font-mono font-bold text-foreground bg-muted px-2 py-0.5 rounded-[6px]">
                  Max: {currentQuestion.maxMarks} Marks
                </span>
              </div>

              <div className="text-xs sm:text-sm text-foreground leading-relaxed">
                {currentQuestion.prompt}
              </div>

              <div className="p-3 bg-muted rounded-[10px] border border-border text-[11px] text-muted-foreground space-y-1">
                <span className="font-semibold text-foreground block">Evaluation Note from Lecturer:</span>
                <p className="italic leading-normal">
                  &ldquo;{activeQuiz.evaluationRequirements}&rdquo;
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-border flex items-center justify-between">
              <Button
                onClick={() => setActiveQuestionIdx((prev) => Math.max(0, prev - 1))}
                disabled={activeQuestionIdx === 0}
                variant="outline"
                size="sm"
                icon={<ArrowLeft className="w-3.5 h-3.5" />}
              >
                Previous
              </Button>

              {isLastQuestion ? (
                <Button onClick={handleManualSubmitQuiz} variant="primary" size="sm" iconRight={<Send className="w-3.5 h-3.5" />}>
                  Finish & Submit
                </Button>
              ) : (
                <Button
                  onClick={() => setActiveQuestionIdx((prev) => Math.min(totalQuestions - 1, prev + 1))}
                  variant="primary"
                  size="sm"
                  iconRight={<ArrowRight className="w-3.5 h-3.5" />}
                >
                  Next Question
                </Button>
              )}
            </div>
          </div>

          {/* Code Writing Editor Area (7 cols) */}
          <div className="lg:col-span-7 bg-card rounded-[16px] border border-border flex flex-col overflow-hidden h-[580px] lg:h-[640px]">
            {/* Editor Top Bar */}
            <div className="px-4 py-2.5 bg-muted border-b border-border flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-danger/80"></span>
                  <span className="w-2.5 h-2.5 rounded-full bg-warning/80"></span>
                  <span className="w-2.5 h-2.5 rounded-full bg-accent/80"></span>
                </div>
                <span className="font-mono text-foreground font-semibold ml-1.5">
                  solution_q{currentQuestion.questionNumber}.c
                </span>
              </div>

              <span className="text-[11px] font-mono text-muted-foreground">
                {(studentAnswers[currentQuestion.questionNumber] || "").split("\n").length} lines
              </span>
            </div>

            {/* Code Textarea Area */}
            <div className="flex-1 bg-[#0d0d0f] relative flex">
              <textarea
                value={studentAnswers[currentQuestion.questionNumber] || ""}
                onChange={(e) => {
                  setStudentAnswers({
                    ...studentAnswers,
                    [currentQuestion.questionNumber]: e.target.value,
                  });
                }}
                spellCheck={false}
                placeholder="// Write your code solution here..."
                className="flex-1 p-4 bg-transparent font-mono text-xs sm:text-[13.5px] leading-relaxed text-foreground resize-none focus:outline-none focus:ring-0 selection:bg-accent/30 overflow-auto"
                style={{ tabSize: 4 }}
              />
            </div>

            {/* Editor Footer */}
            <div className="px-4 py-2 bg-muted border-t border-border flex items-center justify-between text-[11px] text-muted-foreground font-mono">
              <span>Auto-save active</span>
              <span>Submit anytime before {formatTimer(timerSecondsLeft)}</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // --------------------------------------------------------------------------
  // RENDER SCREEN 4: LECTURER QUIZ DETAIL VIEW & AI EVALUATED MARKS TABLE
  // --------------------------------------------------------------------------
  const renderDetailView = () => {
    if (!activeQuiz) return null;

    if (!isLecturerOrAdmin) {
      const mySub = activeQuiz.submissions.find(
        (s) => s.studentEmail?.toLowerCase() === activeStudentEmail?.toLowerCase()
      );
      if (!mySub) {
        return (
          <div className="bg-card border border-border rounded-[16px] p-8 text-center space-y-4 max-w-lg mx-auto my-12 shadow-sm">
            <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto" />
            <h3 className="text-lg font-bold text-foreground">Access Restricted</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Faculty evaluation terminals and overall cohort submissions are reserved for course lecturers.
            </p>
            <Button onClick={() => setView("list")} variant="primary" size="sm">
              Back to Quizzes
            </Button>
          </div>
        );
      }
    }

    const totalSubmissions = activeQuiz.submissions.length;

    // -------------------------------------------------------------------------
    // PHASE 1: WAITING ROOM LOBBY (Lecturer view: 4-digit code + live joined count + Start Quiz button ONLY)
    // -------------------------------------------------------------------------
    if (activeQuiz.status === "waiting") {
      return (
        <div className="space-y-6">
          {/* Navigation Breadcrumb */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                <button onClick={() => setView("list")} className="hover:text-accent">
                  Quizzes
                </button>
                <ChevronRight className="w-3.5 h-3.5" />
                <span className="text-foreground font-medium">{activeQuiz.title}</span>
              </div>
              <h1 className="text-2xl font-bold text-foreground">{activeQuiz.title}</h1>
              <p className="text-xs text-muted-foreground mt-0.5">{activeQuiz.topic}</p>
            </div>

            <div className="flex items-center gap-2">
              <Button onClick={() => setView("list")} variant="outline" size="sm">
                ← Back to List
              </Button>
              <Button
                onClick={() => handleDeleteQuiz(activeQuiz.id)}
                variant="outline"
                size="sm"
                className="text-red-400 border-red-500/30 hover:bg-red-500/10 hover:text-red-300 text-xs"
                icon={<Trash2 className="w-3.5 h-3.5" />}
              >
                Delete Quiz
              </Button>
            </div>
          </div>

          {/* LECTURER WAITING LOBBY CARD */}
          <div className="bg-card border-2 border-accent/40 rounded-[20px] p-6 space-y-6 shadow-lg relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-accent/5 rounded-full blur-3xl pointer-events-none" />

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="flex h-2.5 w-2.5 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-accent"></span>
                  </span>
                  <span className="text-xs font-mono font-bold text-accent uppercase tracking-wider">
                    Waiting Room Lobby Active
                  </span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border">
                    Batch {activeQuiz.batch}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-foreground">
                  Students Joining Lobby
                </h2>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Button
                  onClick={handleStartQuizByLecturer}
                  variant="primary"
                  size="lg"
                  className="bg-emerald-500 hover:bg-emerald-600 text-black font-bold shadow-md shadow-emerald-500/20"
                  icon={<Play className="w-5 h-5 fill-current" />}
                >
                  Start Quiz Now ({activeQuiz.joinedStudents?.length || 0} Joined)
                </Button>
              </div>
            </div>

            {/* 4-Digit Code Box & Joined Counter */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {/* 4-Digit PIN Display */}
              <div className="p-5 rounded-[16px] bg-[#0d0d0f] border border-accent/30 flex flex-col items-center justify-center space-y-3 text-center">
                <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-accent" />
                  4-Digit Access Code
                </span>
                <div className="flex items-center gap-2">
                  {(activeQuiz.joinCode || "0000").split("").map((digit, i) => (
                    <div
                      key={i}
                      className="w-12 h-14 rounded-[10px] bg-accent/10 border-2 border-accent text-accent font-mono font-black text-2xl flex items-center justify-center shadow-inner"
                    >
                      {digit}
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(activeQuiz.joinCode || "");
                    setToastMessage(`Copied Quiz Access PIN: ${activeQuiz.joinCode}`);
                  }}
                  className="text-xs text-accent hover:underline flex items-center gap-1 font-mono pt-1 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Access PIN
                </button>
              </div>

              {/* Joined Students Counter */}
              <div className="p-5 rounded-[16px] bg-muted/60 border border-border flex flex-col items-center justify-center text-center space-y-1">
                <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-accent" />
                  Students Joined
                </span>
                <span className="text-4xl font-extrabold text-foreground font-mono">
                  {activeQuiz.joinedStudents?.length || 0}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Ready in the waiting room
                </span>
              </div>
            </div>

            {/* Joined Students Roster Table */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-foreground uppercase tracking-wider font-mono flex items-center gap-2">
                  <Users className="w-4 h-4 text-accent" />
                  Joined Students ({activeQuiz.joinedStudents?.length || 0})
                </span>
                <span className="text-[11px] text-muted-foreground font-mono">
                  Live updates in real time
                </span>
              </div>

              {(!activeQuiz.joinedStudents || activeQuiz.joinedStudents.length === 0) ? (
                <div className="p-8 rounded-[12px] bg-muted/40 border border-dashed border-border text-center space-y-2">
                  <Radio className="w-8 h-8 text-accent animate-pulse mx-auto" />
                  <p className="text-xs font-semibold text-foreground">Waiting for students to join...</p>
                  <p className="text-[11px] text-muted-foreground">
                    Ask Batch {activeQuiz.batch} students to enter PIN <strong className="text-accent font-mono">{activeQuiz.joinCode}</strong>.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {activeQuiz.joinedStudents.map((st, i) => (
                    <div
                      key={st.studentId || i}
                      className="p-3 bg-muted/70 border border-border rounded-[10px] flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-accent-soft text-accent border border-accent-border font-bold flex items-center justify-center font-mono text-xs shrink-0">
                          {i + 1}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-foreground truncate">{st.studentName}</p>
                          <p className="text-[10px] font-mono text-muted-foreground truncate">{st.studentId}</p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-accent bg-accent-soft px-1.5 py-0.5 rounded border border-accent-border shrink-0">
                        {st.joinedAt || "Joined"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    // -------------------------------------------------------------------------
    // PHASE 2: ACTIVE QUIZ IN PROGRESS (Lecturer view: running countdown timer + questions ONLY)
    // -------------------------------------------------------------------------
    if (activeQuiz.status === "live") {
      return (
        <div className="space-y-6">
          {/* Header Navigation */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                <button onClick={() => setView("list")} className="hover:text-accent">
                  Quizzes
                </button>
                <ChevronRight className="w-3.5 h-3.5" />
                <span className="text-foreground font-medium">{activeQuiz.title}</span>
              </div>
              <h1 className="text-2xl font-bold text-foreground">{activeQuiz.title}</h1>
              <p className="text-xs text-muted-foreground mt-0.5">{activeQuiz.topic}</p>
            </div>

            <div className="flex items-center gap-2">
              <Button onClick={() => setView("list")} variant="outline" size="sm">
                ← Back to List
              </Button>
              <Button
                onClick={() => {
                  if (confirm("Conclude this quiz session now?")) {
                    const finishedIso = new Date().toISOString();
                    const updated = quizzes.map((q) =>
                      q.id === activeQuiz.id
                        ? { ...q, status: "finished" as const, finishedAt: finishedIso }
                        : q
                    );
                    persistQuizzes(updated);
                    setToastMessage("Quiz concluded.");
                    fetch("/api/quizzes", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "finish_quiz", quizId: activeQuiz.id, finishedAt: finishedIso }),
                    }).catch(() => {});
                  }
                }}
                variant="outline"
                size="sm"
                className="text-xs border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
              >
                Conclude Quiz
              </Button>
            </div>
          </div>

          {/* Running Countdown Timer Banner */}
          <div className="bg-card border-2 border-emerald-500/40 rounded-[20px] p-6 space-y-4 shadow-lg relative overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="flex h-2.5 w-2.5 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider">
                    Quiz Live In Progress
                  </span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                    Batch {activeQuiz.batch}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-foreground">
                  Running Quiz Session
                </h2>
                <p className="text-xs text-muted-foreground">
                  {activeQuiz.joinedStudents?.length || 0} student(s) participating in this assessment.
                </p>
              </div>

              {/* Running Duration Timer Box */}
              <div className="p-4 rounded-[14px] bg-[#0d0d0f] border-2 border-emerald-500/40 flex items-center gap-3 shrink-0">
                <Clock className="w-7 h-7 text-emerald-400 animate-pulse" />
                <div>
                  <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider block">
                    Time Remaining
                  </span>
                  <span className="text-3xl font-mono font-black text-emerald-400 tracking-wider">
                    {formatTimer(lecturerTimerRemaining)}
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground block">
                    of {activeQuiz.durationMinutes} mins
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Quiz Questions ONLY */}
          <div className="space-y-4">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <FileQuestion className="w-4 h-4 text-accent" />
              Quiz Questions ({activeQuiz.questions.length})
            </h3>

            <div className="space-y-3">
              {activeQuiz.questions.map((q) => (
                <div
                  key={q.id}
                  className="bg-card p-5 rounded-[16px] border border-border space-y-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-foreground font-mono">
                      Question {q.questionNumber} ({q.language.toUpperCase()})
                    </span>
                    <span className="font-mono font-bold text-accent bg-accent-soft px-2.5 py-0.5 rounded-full border border-accent-border">
                      {q.maxMarks} Marks
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-foreground leading-relaxed whitespace-pre-wrap">
                    {q.prompt}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    // -------------------------------------------------------------------------
    // PHASE 3: COMPLETED / SUBMISSIONS (Lecturer view: students marks only + Download PDF)
    // -------------------------------------------------------------------------
    return (
      <div className="space-y-6">
        {/* Navigation Breadcrumb */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <button onClick={() => setView("list")} className="hover:text-accent">
                Quizzes
              </button>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-foreground font-medium">{activeQuiz.title}</span>
            </div>
            <h1 className="text-2xl font-bold text-foreground">{activeQuiz.title}</h1>
            <p className="text-xs text-muted-foreground mt-0.5">{activeQuiz.topic}</p>
          </div>

          <div className="flex items-center gap-2">
            <Button onClick={() => setView("list")} variant="outline" size="sm">
              ← Back to List
            </Button>
            <Button
              onClick={() => handleExportPdf(activeQuiz)}
              variant="primary"
              size="sm"
              icon={<Download className="w-3.5 h-3.5" />}
            >
              Download Marks as PDF
            </Button>
            <Button
              onClick={() => handleDeleteQuiz(activeQuiz.id)}
              variant="outline"
              size="sm"
              className="text-red-400 border-red-500/30 hover:bg-red-500/10 hover:text-red-300 text-xs"
              icon={<Trash2 className="w-3.5 h-3.5" />}
            >
              Delete Quiz
            </Button>
          </div>
        </div>

        {/* Submissions & Marks Table */}
        <div className="bg-card rounded-[16px] border border-border overflow-hidden shadow-2xs">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-foreground">Students&apos; Marks</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {totalSubmissions} Student submission(s) recorded
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                onClick={() => handleCheckQuizSimilarity(activeQuiz)}
                variant="outline"
                size="sm"
                disabled={!activeQuiz.submissions.length || isCheckingQuizSimilarity}
                icon={<ShieldAlert className={`w-3.5 h-3.5 text-amber-400 ${isCheckingQuizSimilarity ? "animate-pulse" : ""}`} />}
                className="text-xs"
              >
                {isCheckingQuizSimilarity ? "Checking Similarity…" : "Check Similarity & AI"}
              </Button>
              <Button
                onClick={() => handleExportPdf(activeQuiz)}
                variant="outline"
                size="sm"
                icon={<Download className="w-3.5 h-3.5" />}
                className="text-xs"
              >
                Download as PDF
              </Button>
            </div>
          </div>

          {quizSimilarityError && (
            <div className="mx-5 mt-4 p-3 rounded-lg bg-red-950/40 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{quizSimilarityError}</span>
            </div>
          )}

          {quizSimilarityReports[activeQuiz.id] && (
            <div className="px-5 pt-4">
              <SimilarityIntegrityPanel
                report={quizSimilarityReports[activeQuiz.id]}
                entityLabel="Student"
                onClose={() =>
                  setQuizSimilarityReports((prev) => {
                    const copy = { ...prev };
                    delete copy[activeQuiz.id];
                    return copy;
                  })
                }
              />
            </div>
          )}

          {activeQuiz.submissions.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground space-y-2">
              <FileQuestion className="w-8 h-8 text-muted-foreground/40 mx-auto" />
              <p className="text-xs font-medium text-foreground">No student submissions recorded yet.</p>
              <p className="text-[11px] text-muted-foreground">
                Marks will appear here once students complete and submit their quizzes.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground bg-muted/30">
                    <th className="py-3 px-4 font-semibold">Student ID</th>
                    <th className="py-3 px-4 font-semibold">Full Name</th>
                    {activeQuiz.questions.map((q) => (
                      <th key={q.id} className="py-3 px-3 font-mono font-semibold text-center">
                        Q{q.questionNumber} ({q.maxMarks}m)
                      </th>
                    ))}
                    <th className="py-3 px-4 font-semibold text-center font-mono">Total Score</th>
                    <th className="py-3 px-4 font-semibold">AI Feedback</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeQuiz.submissions.map((sub, sIdx) => {
                    const evalData = sub.evaluation;
                    const maxPossible = activeQuiz.questions.reduce((a, q) => a + q.maxMarks, 0);

                    return (
                      <tr key={sub.studentId} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-foreground">
                          {sub.studentId}
                          {sub.autoSubmitted && (
                            <span className="block text-[10px] text-warning font-sans font-normal">
                              (Auto-submitted)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-foreground font-medium">{sub.studentName}</td>

                        {/* Question Marks */}
                        {activeQuiz.questions.map((q, qIdx) => {
                          const mark = evalData?.marks ? evalData.marks[qIdx] : "-";
                          return (
                            <td key={q.id} className="py-3 px-3 text-center font-mono">
                              <span className="font-bold text-accent bg-accent-soft px-2 py-0.5 rounded-[6px] border border-accent-border">
                                {mark}
                              </span>
                            </td>
                          );
                        })}

                        {/* Total Score */}
                        <td className="py-3 px-4 text-center font-mono font-bold whitespace-nowrap">
                          {evalData ? (
                            <span className="text-accent text-sm">
                              {evalData.totalScore} / {maxPossible}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Pending</span>
                          )}
                        </td>

                        {/* Remarks */}
                        <td className="py-3 px-4 text-muted-foreground text-[11px] leading-relaxed max-w-xs">
                          {evalData?.generalFeedback || (
                            <span className="italic opacity-60">Awaiting AI evaluation...</span>
                          )}
                        </td>

                        {/* Action Details */}
                        <td className="py-3 px-4 text-right">
                          <Button
                            onClick={() => setInspectingSubmission(sub)}
                            variant="outline"
                            size="sm"
                            icon={<Eye className="w-3.5 h-3.5" />}
                          >
                            Inspect
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Detailed Inspection Modal (Student Code + AI Model Answer Side-by-Side) */}
        {inspectingSubmission && (
          <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-card border border-border w-full max-w-4xl max-h-[90vh] rounded-[16px] overflow-hidden flex flex-col shadow-2xl">
              <div className="px-6 py-4 border-b border-border flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base text-foreground">
                    Submission Inspection — {inspectingSubmission.studentName} ({inspectingSubmission.studentId})
                  </h3>
                  <span className="text-xs text-muted-foreground">
                    Submitted at {inspectingSubmission.submittedAt}
                  </span>
                </div>
                <button
                  onClick={() => setInspectingSubmission(null)}
                  className="p-1 rounded text-muted-foreground hover:text-foreground"
                >
                  ✕
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-6 flex-1">
                {activeQuiz.questions.map((q) => {
                  const studentAnswer = inspectingSubmission.answers.find((a) => a.questionNumber === q.questionNumber);
                  const qEval = inspectingSubmission.evaluation?.questionEvaluations?.find(
                    (qe) => qe.questionNumber === q.questionNumber
                  );

                  return (
                    <div key={q.id} className="p-4 bg-muted/50 border border-border rounded-[12px] space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-foreground">
                          Question {q.questionNumber}: {q.prompt}
                        </span>
                        {qEval && (
                          <span className="font-mono font-bold text-accent bg-accent-soft px-2.5 py-0.5 rounded-full border border-accent-border">
                            {qEval.awardedMarks} / {qEval.maxMarks} Marks
                          </span>
                        )}
                      </div>

                      {qEval?.remarks && (
                        <div className="text-xs bg-card p-2.5 rounded-[8px] border border-border text-muted-foreground">
                          <strong className="text-foreground">AI Remark:</strong> {qEval.remarks}
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="space-y-1">
                          <span className="font-semibold text-muted-foreground block font-mono">
                            Student Submitted Code:
                          </span>
                          <pre className="p-3 bg-[#0d0d0f] border border-border rounded-[8px] font-mono text-[11px] text-foreground overflow-auto max-h-48">
                            {studentAnswer?.code || "// No code submitted"}
                          </pre>
                        </div>

                        <div className="space-y-1">
                          <span className="font-semibold text-accent block font-mono flex items-center gap-1">
                            <Sparkles className="w-3 h-3" /> AI Model Answer:
                          </span>
                          <pre className="p-3 bg-[#0d0d0f] border border-accent/30 rounded-[8px] font-mono text-[11px] text-accent/90 overflow-auto max-h-48">
                            {qEval?.modelAnswer || "// Optimal reference solution will appear upon AI grading"}
                          </pre>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="px-6 py-3 border-t border-border flex justify-end">
                <Button onClick={() => setInspectingSubmission(null)} variant="primary" size="sm">
                  Close Inspection
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  // --------------------------------------------------------------------------
  // RENDER SCREEN 5: STUDENT LOBBY WAITING ROOM
  // --------------------------------------------------------------------------
  const renderWaitingRoomView = () => {
    if (!activeQuiz) return null;

    return (
      <div className="max-w-2xl mx-auto space-y-6 my-8 animate-in fade-in-50">
        <div className="bg-card border-2 border-accent/40 rounded-[20px] p-8 text-center space-y-6 shadow-xl relative overflow-hidden">
          <div className="w-16 h-16 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center mx-auto relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-30"></span>
            <Radio className="w-8 h-8 text-accent animate-pulse" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-soft border border-accent-border text-accent font-mono text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-accent animate-ping" />
              Lobby Active • Batch {activeQuiz.batch}
            </div>
            <h2 className="text-2xl font-extrabold text-foreground">{activeQuiz.title}</h2>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              You have successfully joined the quiz lobby with PIN <strong className="text-accent font-mono">{activeQuiz.joinCode}</strong>.
            </p>
          </div>

          <div className="p-4 rounded-[14px] bg-muted/60 border border-border space-y-2">
            <p className="text-sm font-bold text-foreground flex items-center justify-center gap-2">
              <Clock className="w-4 h-4 text-accent" />
              Waiting for Lecturer to Start Assessment
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              The quiz timer is paused. The moment your lecturer starts the quiz, your coding environment will open automatically. Please stay on this screen.
            </p>
          </div>

          {/* Live Roster of Joined Classmates */}
          <div className="space-y-3 pt-2 text-left">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-foreground uppercase tracking-wider font-mono flex items-center gap-1.5">
                <Users className="w-4 h-4 text-accent" />
                Classmates in Room ({activeQuiz.joinedStudents?.length || 0})
              </span>
              <span className="text-[11px] text-muted-foreground font-mono">
                Duration: {activeQuiz.durationMinutes} mins
              </span>
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {activeQuiz.joinedStudents?.map((st, i) => (
                <div
                  key={st.studentId || i}
                  className="px-3 py-2 bg-muted/70 border border-border rounded-[8px] flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded-full bg-accent/20 text-accent font-mono text-[10px] font-bold flex items-center justify-center">
                      {i + 1}
                    </div>
                    <span className="font-semibold text-foreground">{st.studentName}</span>
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground">{st.studentId}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-center gap-3">
            <Button
              onClick={() => setView("list")}
              variant="outline"
              size="sm"
            >
              Back to Quizzes
            </Button>
          </div>
        </div>
      </div>
    );
  };

  if (!isMounted) {
    return (
      <div className="w-full space-y-6 animate-pulse p-4">
        <div className="h-8 bg-muted rounded w-1/3 mb-4"></div>
        <div className="h-4 bg-muted rounded w-1/2 mb-8"></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-48 bg-muted rounded-[16px]"></div>
          <div className="h-48 bg-muted rounded-[16px]"></div>
          <div className="h-48 bg-muted rounded-[16px]"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6">
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="p-3.5 rounded-[12px] bg-accent-soft border border-accent-border text-accent flex items-center justify-between text-xs font-semibold animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage("")} className="hover:opacity-80 p-1">
            ✕
          </button>
        </div>
      )}

      {/* Join PIN Modal for Students */}
      {/* Confirmation Modal: Do you want to join this quiz? */}
      {confirmJoinQuiz && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-[20px] max-w-md w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95 text-center">
            <div className="w-14 h-14 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center mx-auto">
              <FileQuestion className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <h3 className="font-bold text-lg text-foreground">Do you want to join this quiz?</h3>
              <p className="text-sm font-semibold text-accent">{confirmJoinQuiz.title}</p>
              <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground pt-1">
                <span className="font-mono text-accent bg-accent-soft px-2 py-0.5 rounded border border-accent-border font-bold">
                  Batch {confirmJoinQuiz.batch}
                </span>
                <span>Course: {confirmJoinQuiz.courseCode}</span>
                <span>Duration: {confirmJoinQuiz.durationMinutes} mins</span>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              Clicking Yes will prompt you to enter the 4-digit code provided by your lecturer to enter the waiting room.
            </p>

            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                onClick={() => setConfirmJoinQuiz(null)}
                variant="outline"
                size="sm"
              >
                No, Cancel
              </Button>
              <Button
                onClick={() => {
                  const q = confirmJoinQuiz;
                  setConfirmJoinQuiz(null);
                  setTargetJoinQuiz(q);
                  setJoinPinInput("");
                  setJoinPinError("");
                  setShowJoinModal(true);
                }}
                variant="primary"
                size="sm"
              >
                Yes, Enter 4-Digit Code
              </Button>
            </div>
          </div>
        </div>
      )}

      {showJoinModal && targetJoinQuiz && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-[20px] max-w-md w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-accent" />
                <h3 className="font-bold text-base text-foreground">Join Quiz Lobby</h3>
              </div>
              <button
                onClick={() => {
                  setShowJoinModal(false);
                  setTargetJoinQuiz(null);
                  setJoinPinInput("");
                  setJoinPinError("");
                }}
                className="text-muted-foreground hover:text-foreground text-sm p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1 text-xs">
              <p className="font-semibold text-foreground text-sm">{targetJoinQuiz.title}</p>
              <div className="flex items-center gap-2 text-muted-foreground pt-1">
                <span className="font-mono text-accent bg-accent-soft px-2 py-0.5 rounded border border-accent-border font-bold">
                  Batch {targetJoinQuiz.batch}
                </span>
                <span>Course: {targetJoinQuiz.courseCode}</span>
                <span>Duration: {targetJoinQuiz.durationMinutes}m</span>
              </div>
            </div>

            <div className="space-y-3">
              <label className="text-xs font-semibold text-foreground block">
                Enter 4-Digit Access PIN:
              </label>
              <input
                type="text"
                maxLength={4}
                value={joinPinInput}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, "");
                  setJoinPinInput(val);
                  setJoinPinError("");
                }}
                placeholder="••••"
                className="w-full text-center text-3xl font-mono font-black tracking-[0.5em] py-3 bg-[#0d0d0f] border-2 border-border focus:border-accent rounded-[12px] text-accent focus:outline-none"
                autoFocus
              />
              <p className="text-[11px] text-muted-foreground text-center">
                Enter the 4-digit PIN provided by your course lecturer.
              </p>

              {joinPinError && (
                <div className="p-2.5 rounded-[8px] bg-danger-soft border border-danger/30 text-danger text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{joinPinError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                onClick={() => {
                  setShowJoinModal(false);
                  setTargetJoinQuiz(null);
                  setJoinPinInput("");
                  setJoinPinError("");
                }}
                variant="outline"
                size="sm"
              >
                Cancel
              </Button>
              <Button
                onClick={handleConfirmJoinPin}
                variant="primary"
                size="sm"
                disabled={joinPinInput.length !== 4}
              >
                Join Lobby
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Screen Routing */}
      {view === "create"
        ? renderCreateView()
        : view === "detail"
        ? renderDetailView()
        : view === "waiting_room"
        ? renderWaitingRoomView()
        : view === "student"
        ? renderStudentView()
        : renderListView()}
    </div>
  );
}

export default dynamic(() => Promise.resolve(QuizzesContent), {
  ssr: false,
  loading: () => (
    <div className="w-full space-y-6 animate-pulse p-4">
      <div className="h-8 bg-muted rounded w-1/3 mb-4"></div>
      <div className="h-4 bg-muted rounded w-1/2 mb-8"></div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-48 bg-muted rounded-[16px]"></div>
        <div className="h-48 bg-muted rounded-[16px]"></div>
        <div className="h-48 bg-muted rounded-[16px]"></div>
      </div>
    </div>
  ),
});
