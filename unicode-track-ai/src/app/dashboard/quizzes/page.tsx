"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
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
  FileText,
  UploadCloud,
  Check,
  Eye,
  ExternalLink,
  Code2,
  Play,
  Trash2,
  ArrowRight,
  ArrowLeft,
  BookOpen,
  User,
  Award,
  Lightbulb,
  Send,
  Timer,
  ShieldAlert,
  Users,
  Lock,
  KeyRound,
  Radio,
  Copy,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useAdminData } from "@/context/AdminDataContext";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

// ─── Interfaces ───────────────────────────────────────────────────────────────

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
  errorSummary?: string;
  modelAnswer?: string;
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
  status: "waiting" | "live" | "finished";
  joinedStudents: JoinedStudent[];
  submissions: StudentSubmission[];
  createdAt: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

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

// ─── Server sync helpers ──────────────────────────────────────────────────────

async function fetchServerQuizzes(): Promise<QuizItem[] | null> {
  try {
    const r = await fetch("/api/quizzes", { cache: "no-store" });
    const d = await r.json();
    if (d.success && Array.isArray(d.quizzes)) return d.quizzes as QuizItem[];
  } catch {}
  return null;
}

async function postQuizAction(payload: Record<string, unknown>): Promise<{ success: boolean; quiz?: QuizItem; quizzes?: QuizItem[] }> {
  try {
    const r = await fetch("/api/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return await r.json();
  } catch {
    return { success: false };
  }
}

// ─── Main Component ───────────────────────────────────────────────────────────

function QuizzesContent() {
  const { students, courses, departments, activeRole, activeStudentEmail } = useAdminData();

  const isLecturerOrAdmin = activeRole === "admin" || activeRole === "lecturer";

  // Hydration safety
  const [isMounted, setIsMounted] = useState<boolean>(false);
  useEffect(() => { setIsMounted(true); }, []);

  // Persistent Quizzes State
  const [quizzes, setQuizzes] = useState<QuizItem[]>([]);
  const [view, setView] = useState<"list" | "create" | "detail" | "student" | "waiting_room">("list");
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);

  // Lecturer batch filter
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

  // Post-publish code modal
  const [showPublishedCodeModal, setShowPublishedCodeModal] = useState<boolean>(false);
  const [publishedCode, setPublishedCode] = useState<string>("");
  const [publishedQuizTitle, setPublishedQuizTitle] = useState<string>("");

  // Student join confirm flow
  const [showJoinConfirmModal, setShowJoinConfirmModal] = useState<boolean>(false);
  const [confirmJoinQuiz, setConfirmJoinQuiz] = useState<QuizItem | null>(null);

  // Student Join PIN Modal State
  const [showJoinModal, setShowJoinModal] = useState<boolean>(false);
  const [targetJoinQuiz, setTargetJoinQuiz] = useState<QuizItem | null>(null);
  const [joinPinInput, setJoinPinInput] = useState<string>("");
  const [joinPinError, setJoinPinError] = useState<string>("");

  // Resolve current student
  const currentStudent = useMemo(() => {
    return students.find((s) => s.email?.toLowerCase() === activeStudentEmail?.toLowerCase()) || null;
  }, [students, activeStudentEmail]);

  const currentStudentBatch = useMemo(() => {
    if (!currentStudent) return "1.1";
    return `${Number(currentStudent.academicYear || 1)}.${Number(currentStudent.semester || 1)}`;
  }, [currentStudent]);

  // Sync student ID and name from authenticated context
  const [customStudentId, setCustomStudentId] = useState<string>("TG/2004/2004");
  const [customStudentName, setCustomStudentName] = useState<string>("Student Examinee");

  useEffect(() => {
    if (currentStudent) {
      if (currentStudent.studentId) setCustomStudentId(currentStudent.studentId);
      if (currentStudent.fullName) setCustomStudentName(currentStudent.fullName);
    }
  }, [currentStudent]);

  // Auto-select first department
  useEffect(() => {
    if (departments.length > 0 && !formDepartmentId) {
      setFormDepartmentId(departments[0].id);
    }
  }, [departments, formDepartmentId]);

  // Available courses for quiz creation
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
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  // Student Quiz Taking State
  const [activeQuestionIdx, setActiveQuestionIdx] = useState<number>(0);
  const [studentAnswers, setStudentAnswers] = useState<Record<number, string>>({});
  const [timerSecondsLeft, setTimerSecondsLeft] = useState<number>(0);
  const [quizTimerActive, setQuizTimerActive] = useState<boolean>(false);
  const [studentSubmitted, setStudentSubmitted] = useState<boolean>(false);
  const [submittedQuizResult, setSubmittedQuizResult] = useState<StudentSubmission | null>(null);
  const [autoSubmittedNotice, setAutoSubmittedNotice] = useState<boolean>(false);
  const [isEvaluatingLoader, setIsEvaluatingLoader] = useState<boolean>(false);

  // Lecturer Inspection Modal
  const [inspectingSubmission, setInspectingSubmission] = useState<StudentSubmission | null>(null);
  const [lecturerNow, setLecturerNow] = useState<number>(() => Date.now());

  // ─── Load quizzes: server-first, localStorage fallback ─────────────────────

  const persistQuizzes = useCallback((updated: QuizItem[]) => {
    setQuizzes(updated);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(updated)); } catch {}
  }, []);

  useEffect(() => {
    // Try server first
    fetchServerQuizzes().then((serverQuizzes) => {
      if (serverQuizzes && serverQuizzes.length > 0) {
        persistQuizzes(serverQuizzes);
        return;
      }
      // Fallback: localStorage
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            const realQuizzes: QuizItem[] = parsed
              .filter((q: QuizItem) => q.id !== "quiz-demo-1")
              .map((q: QuizItem) => ({
                ...q,
                batch: q.batch || "1.1",
                joinCode: q.joinCode || Math.floor(1000 + Math.random() * 9000).toString(),
                status: q.status || "waiting",
                joinedStudents: Array.isArray(q.joinedStudents) ? q.joinedStudents : [],
                submissions: Array.isArray(q.submissions) ? q.submissions : [],
              }));
            setQuizzes(realQuizzes);
            return;
          }
        }
      } catch {}
      setQuizzes([]);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Multi-tab localStorage sync
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setQuizzes(parsed);
        } catch {}
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  // ─── Live polling: server sync for waiting room & lobby ───────────────────

  useEffect(() => {
    if (view !== "waiting_room" && view !== "detail" && view !== "list") return;

    const intervalMs = view === "waiting_room" ? 2000 : view === "detail" ? 2000 : 3000;

    const interval = setInterval(async () => {
      const serverQuizzes = await fetchServerQuizzes();
      if (serverQuizzes) {
        setQuizzes(serverQuizzes);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(serverQuizzes)); } catch {}

        // Auto-navigate student from waiting room to quiz when lecturer starts
        if (view === "waiting_room" && activeQuizId) {
          const current = serverQuizzes.find((q) => q.id === activeQuizId);
          if (current && current.status === "live") {
            clearInterval(interval);
            handleStartTakingQuiz(current);
            setToastMessage("The lecturer has started the quiz! Good luck!");
          }
        }
      } else {
        // Fallback localStorage polling
        try {
          const stored = localStorage.getItem(STORAGE_KEY);
          if (stored) {
            const parsed: QuizItem[] = JSON.parse(stored);
            const current = parsed.find((q) => q.id === activeQuizId);
            if (current) {
              if (view === "waiting_room" && current.status === "live") {
                setQuizzes(parsed);
                clearInterval(interval);
                handleStartTakingQuiz(current);
                setToastMessage("The lecturer has started the quiz! Good luck!");
                return;
              }
              setQuizzes(parsed);
            }
          }
        } catch {}
      }
    }, intervalMs);

    return () => clearInterval(interval);
  }, [view, activeQuizId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Computed ─────────────────────────────────────────────────────────────

  const activeQuiz = useMemo(() => {
    return quizzes.find((q) => q.id === activeQuizId) || null;
  }, [quizzes, activeQuizId]);

  useEffect(() => {
    if (view !== "detail" || activeQuiz?.status !== "live") return;
    setLecturerNow(Date.now());
    const id = setInterval(() => setLecturerNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [view, activeQuiz?.status, activeQuiz?.id]);

  const visibleQuizzes = useMemo(() => {
    if (isLecturerOrAdmin) {
      if (selectedBatchFilter === "all") return quizzes;
      return quizzes.filter((q) => (q.batch || "1.1") === selectedBatchFilter);
    }
    return quizzes.filter((q) => {
      const matchBatch = (q.batch || "1.1") === currentStudentBatch;
      if (!matchBatch) return false;
      if (currentStudent?.departmentId && q.courseCode) {
        const targetCourse = courses.find((c) => c.code.toLowerCase().trim() === q.courseCode.toLowerCase().trim());
        if (targetCourse?.departmentId && targetCourse.departmentId !== currentStudent.departmentId) return false;
      }
      return true;
    });
  }, [quizzes, isLecturerOrAdmin, selectedBatchFilter, currentStudentBatch, currentStudent, courses]);

  // ─── Timer ────────────────────────────────────────────────────────────────

  const handleAutoFinishQuizRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!quizTimerActive || studentSubmitted) return;
    if (timerSecondsLeft <= 0) { handleAutoFinishQuizRef.current(); return; }
    const interval = setInterval(() => {
      setTimerSecondsLeft((prev) => {
        if (prev <= 1) { clearInterval(interval); handleAutoFinishQuizRef.current(); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [quizTimerActive, timerSecondsLeft, studentSubmitted]);

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainingSecs = secs % 60;
    return `${mins.toString().padStart(2, "0")}:${remainingSecs.toString().padStart(2, "0")}`;
  };

  // ─── Start quiz as student ─────────────────────────────────────────────────

  const handleStartTakingQuiz = useCallback((quiz: QuizItem) => {
    if (!isLecturerOrAdmin) {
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
        setToastMessage("Access denied: You did not join the lobby before the quiz was started.");
        return;
      }
    }
    setActiveQuizId(quiz.id);
    setActiveQuestionIdx(0);
    setStudentSubmitted(false);
    setAutoSubmittedNotice(false);
    setSubmittedQuizResult(null);
    setIsEvaluatingLoader(false);
    const initialAnswers: Record<number, string> = {};
    quiz.questions.forEach((q) => {
      initialAnswers[q.questionNumber] = q.starterCode || DEFAULT_STARTER_CODES[q.language] || "";
    });
    setStudentAnswers(initialAnswers);
    const totalSeconds = quiz.durationMinutes * 60;
    setTimerSecondsLeft(totalSeconds);
    setQuizTimerActive(true);
    setView("student");
  }, [isLecturerOrAdmin, activeStudentEmail, currentStudent]);

  // ─── Lecturer starts quiz ─────────────────────────────────────────────────

  const handleStartQuizByLecturer = async () => {
    if (!activeQuiz) return;
    const count = activeQuiz.joinedStudents?.length || 0;
    // Start without confirm dialog
    const res = await postQuizAction({ action: "start", quizId: activeQuiz.id });
    if (res.success && res.quizzes) {
      persistQuizzes(res.quizzes);
      setToastMessage("Quiz is now LIVE! Timer started. Student entry is permanently closed.");
    } else {
      // Fallback: update locally
      const updatedQuizzes = quizzes.map((q) =>
        q.id === activeQuiz.id ? { ...q, status: "live" as const, startTime: new Date().toISOString() } : q
      );
      persistQuizzes(updatedQuizzes);
      setToastMessage(`Quiz is now LIVE! ${count} student(s) can begin.`);
    }
  };

  // ─── Student join: confirm → PIN modal ────────────────────────────────────

  const handleStudentClickJoin = (quiz: QuizItem) => {
    setConfirmJoinQuiz(quiz);
    setShowJoinConfirmModal(true);
  };

  const handleConfirmJoin = () => {
    if (!confirmJoinQuiz) return;
    setShowJoinConfirmModal(false);
    setTargetJoinQuiz(confirmJoinQuiz);
    setJoinPinInput("");
    setJoinPinError("");
    setShowJoinModal(true);
    setConfirmJoinQuiz(null);
  };

  const handleConfirmJoinPin = async () => {
    if (!targetJoinQuiz) return;

    // Fresh quiz state from server
    let currentQuiz = targetJoinQuiz;
    const serverQuizzes = await fetchServerQuizzes();
    if (serverQuizzes) {
      const found = serverQuizzes.find((q) => q.id === targetJoinQuiz.id);
      if (found) currentQuiz = found;
    } else {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed: QuizItem[] = JSON.parse(stored);
          const found = parsed.find((q) => q.id === targetJoinQuiz.id);
          if (found) currentQuiz = found;
        }
      } catch {}
    }

    if (currentQuiz.batch && currentStudentBatch !== currentQuiz.batch) {
      setJoinPinError(`Access restricted. This quiz is for Batch ${currentQuiz.batch}. Your batch is ${currentStudentBatch}.`);
      return;
    }
    if (currentQuiz.status === "live") {
      setJoinPinError("The lecturer has already started this quiz! Late joining is locked.");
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

    const sId = currentStudent?.studentId || customStudentId || "TG/2026/001";
    const sName = currentStudent?.fullName || customStudentName || "Enrolled Student";
    const sEmail = currentStudent?.email || activeStudentEmail || "student@university.edu";

    const newJoined: JoinedStudent = {
      studentId: sId,
      studentName: sName,
      studentEmail: sEmail,
      joinedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    // Post to server
    const res = await postQuizAction({
      action: "join",
      quizId: currentQuiz.id,
      joinCode: joinPinInput.trim(),
      student: newJoined,
    });

    if (res.success && res.quizzes) {
      persistQuizzes(res.quizzes);
    } else {
      // Fallback: local
      const existing = currentQuiz.joinedStudents || [];
      const alreadyIn = existing.some(
        (s) => s.studentId === sId || s.studentEmail?.toLowerCase() === sEmail.toLowerCase()
      );
      const updatedJoined = alreadyIn ? existing : [...existing, newJoined];
      const updatedQuizzes = quizzes.map((q) =>
        q.id === currentQuiz.id ? { ...q, joinedStudents: updatedJoined } : q
      );
      persistQuizzes(updatedQuizzes);
    }

    setActiveQuizId(currentQuiz.id);
    setShowJoinModal(false);
    setTargetJoinQuiz(null);
    setJoinPinInput("");
    setJoinPinError("");
    setView("waiting_room");
    setToastMessage(`Joined lobby for "${currentQuiz.title}"! Waiting for lecturer to start.`);
  };

  // ─── Quiz submission + AI evaluation (student side) ───────────────────────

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
    setQuizTimerActive(false);
    setStudentSubmitted(true);

    if (!activeQuiz) return;

    const formattedAnswers: StudentQuizAnswer[] = activeQuiz.questions.map((q) => ({
      questionNumber: q.questionNumber,
      code: studentAnswers[q.questionNumber] || "// No code submitted",
    }));

    const sId = customStudentId || "TG/2004/2004";
    const sName = customStudentName || "Enrolled Student";
    const sEmail =
      currentStudent?.email ||
      activeStudentEmail ||
      `${(sId || "student").replace(/[^a-zA-Z0-9]/g, "").toLowerCase()}@university.edu`;

    const newSubmission: StudentSubmission = {
      studentId: sId,
      studentName: sName,
      studentEmail: sEmail,
      submittedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      autoSubmitted: isAuto,
      timeSpentSeconds: activeQuiz.durationMinutes * 60 - timerSecondsLeft,
      answers: formattedAnswers,
    };

    // Save submission to server
    await postQuizAction({ action: "submit", quizId: activeQuiz.id, submission: newSubmission });

    // Update local state
    const updatedQuizzes = quizzes.map((q) => {
      if (q.id === activeQuiz.id) {
        const filtered = q.submissions.filter((s) => s.studentId !== newSubmission.studentId);
        return { ...q, submissions: [newSubmission, ...filtered] };
      }
      return q;
    });
    persistQuizzes(updatedQuizzes);
    setSubmittedQuizResult(newSubmission);

    if (isAuto) setToastMessage("Time is up! Your quiz was automatically submitted.");
    else setToastMessage("Quiz submitted successfully!");

    // ── 10–20 second AI evaluation loader ────────────────────────────────────
    setIsEvaluatingLoader(true);
    const delay = 10000 + Math.random() * 10000;

    setTimeout(async () => {
      try {
        const evalRes = await fetch("/api/ai/evaluate-quiz", {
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
            studentSubmissions: [
              {
                studentId: newSubmission.studentId,
                studentName: newSubmission.studentName,
                answers: newSubmission.answers,
              },
            ],
          }),
        });

        const evalData = await evalRes.json();

        if (evalData.success && Array.isArray(evalData.evaluations) && evalData.evaluations.length > 0) {
          const evalItem = evalData.evaluations[0];
          const marks: number[] = (evalItem.questionEvaluations || []).map((qe: QuestionEvaluation) =>
            Number(qe.awardedMarks) || 0
          );
          const totalScore = evalItem.totalScore ?? marks.reduce((a: number, b: number) => a + b, 0);
          const maxScore =
            evalItem.maxScore ?? activeQuiz.questions.reduce((a, q) => a + q.maxMarks, 0);

          const evaluation = {
            marks,
            totalScore,
            maxScore,
            generalFeedback: evalItem.generalFeedback || "Evaluated by AI engine.",
            questionEvaluations: evalItem.questionEvaluations || [],
            evaluatedAt: new Date().toLocaleTimeString(),
            source: (evalData.source || "ai") as "ai" | "fallback",
          };

          const evaluatedSubmission: StudentSubmission = { ...newSubmission, evaluation };

          // Save evaluation to server
          await postQuizAction({
            action: "save_evaluation",
            quizId: activeQuiz.id,
            studentId: newSubmission.studentId,
            studentEmail: newSubmission.studentEmail,
            evaluation,
          });

          // Update local state
          setSubmittedQuizResult(evaluatedSubmission);
          const withEval = quizzes.map((q) => {
            if (q.id === activeQuiz.id) {
              return {
                ...q,
                submissions: q.submissions.map((s) =>
                  s.studentId === newSubmission.studentId ? evaluatedSubmission : s
                ),
              };
            }
            return q;
          });
          persistQuizzes(withEval);
        }
      } catch (err) {
        console.error("AI evaluation error:", err);
      } finally {
        setIsEvaluatingLoader(false);
      }
    }, delay);
  };

  // ─── Publish Quiz ─────────────────────────────────────────────────────────

  const handlePublishQuiz = async () => {
    if (!formTopic.trim()) { setFormError("Please enter a quiz topic / title."); return; }
    if (!formDepartmentId) { setFormError("Please select an academic department."); return; }
    if (!formBatch) { setFormError("Please select a target batch."); return; }
    if (!formCourse) { setFormError("Please select a curriculum course."); return; }
    if (formQuestions.length === 0) { setFormError("Please upload a questions PDF so AI can scan and align coding questions."); return; }
    if (!formDuration || formDuration < 1) { setFormError("Quiz duration must be at least 1 minute."); return; }

    setFormError("");
    const randomCode = Math.floor(1000 + Math.random() * 9000).toString();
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
      status: "waiting",
      joinedStudents: [],
      submissions: [],
      createdAt: new Date().toISOString().split("T")[0],
    };

    // Save to server
    const res = await postQuizAction({ action: "create", quiz: newQuiz });
    if (res.success && res.quizzes) {
      persistQuizzes(res.quizzes);
    } else {
      const updated = [newQuiz, ...quizzes];
      persistQuizzes(updated);
    }

    setActiveQuizId(newQuiz.id);
    setPublishedCode(randomCode);
    setPublishedQuizTitle(newQuiz.title);
    setShowPublishedCodeModal(true);
  };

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

  // ─── Delete quiz ──────────────────────────────────────────────────────────

  const handleDeleteQuiz = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (confirm("Are you sure you want to delete this quiz? This action cannot be undone.")) {
      await postQuizAction({ action: "delete", quizId: id });
      const updated = quizzes.filter((q) => q.id !== id);
      persistQuizzes(updated);
      if (activeQuizId === id) { setActiveQuizId(null); setView("list"); }
      setToastMessage("Quiz deleted successfully.");
    }
  };

  // ─── PDF scanning ─────────────────────────────────────────────────────────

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
      const res = await fetch("/api/ai/scan-quiz-pdf", { method: "POST", body: formData });
      const data = await res.json();
      if (data.success && Array.isArray(data.questions) && data.questions.length > 0) {
        setFormQuestions(data.questions);
        if (!formTopic.trim() && data.topic) setFormTopic(data.topic);
        setFormError("");
        setToastMessage(`AI scanned ${file.name} and found ${data.questions.length} questions!`);
      } else {
        setFormQuestions([]);
        setFormError(data.error || "No valid programming questions were found in the uploaded PDF.");
      }
    } catch {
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
      setFormError("Only PDF (.pdf) documents are accepted.");
      return;
    }
    if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    const previewUrl = URL.createObjectURL(file);
    setPdfPreviewUrl(previewUrl);
    setShowPdfPreview(true);
    setUploadedPdfFile(file);
    setUploadedPdfName(file.name);
    handleScanQuestionsPdf(file, formLanguage);
  };

  // ─── PDF export ───────────────────────────────────────────────────────────

  const handleExportPdf = (quiz: QuizItem) => {
    if (!quiz.submissions.length) { setToastMessage("No student evaluations available to export."); return; }
    try {
      const doc = new jsPDF();
      let y = 20;
      doc.setFontSize(16);
      doc.text(`${quiz.title} — Official Marks Sheet`, 14, y); y += 8;
      doc.setFontSize(10); doc.setTextColor(100);
      doc.text(`Evaluation Guidelines: ${quiz.evaluationRequirements.slice(0, 95)}...`, 14, y); y += 6;
      doc.text(`Duration: ${quiz.durationMinutes} mins | Total Questions: ${quiz.questions.length}`, 14, y); y += 12;
      doc.setTextColor(0); doc.setFontSize(10);
      quiz.submissions.forEach((sub) => {
        if (y > 270) { doc.addPage(); y = 20; }
        const marksStr = sub.evaluation?.marks.map((m, i) => `Q${i + 1}: ${m}`).join("  ") || "Pending";
        const total = sub.evaluation?.totalScore ?? 0;
        const maxScore = sub.evaluation?.maxScore ?? quiz.questions.length * 5;
        doc.setFont("courier", "bold");
        doc.text(`${sub.studentId.padEnd(16)} ${sub.studentName.padEnd(20)} [${marksStr}] Total: ${total}/${maxScore}`, 14, y); y += 5;
        if (sub.evaluation?.generalFeedback) {
          doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
          doc.text(`Feedback: ${sub.evaluation.generalFeedback}`, 14, y); y += 8;
        }
      });
      const filename = `${quiz.topic.replace(/\W+/g, "-").toLowerCase()}-marks.pdf`;
      doc.save(filename);
      setToastMessage(`Downloaded ${filename}`);
    } catch (err) { console.error("PDF export failed:", err); }
  };

  // ─── RENDER: Published Code Modal ─────────────────────────────────────────

  const renderPublishedCodeModal = () => {
    if (!showPublishedCodeModal) return null;
    return (
      <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-card border-2 border-accent/40 rounded-[24px] max-w-md w-full p-8 space-y-6 shadow-2xl animate-in zoom-in-95 text-center">
          <div className="w-16 h-16 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8 text-accent" />
          </div>
          <div>
            <h2 className="text-2xl font-extrabold text-foreground">Quiz Published!</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Share this 4-digit code with <strong>Batch {formBatch}</strong> students
            </p>
          </div>

          <div className="p-5 rounded-[16px] bg-[#0d0d0f] border border-accent/30 space-y-3">
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider flex items-center justify-center gap-1.5">
              <KeyRound className="w-4 h-4 text-accent" /> 4-Digit Access Code
            </p>
            <div className="flex items-center justify-center gap-3">
              {publishedCode.split("").map((digit, i) => (
                <div
                  key={i}
                  className="w-14 h-16 rounded-[12px] bg-accent/10 border-2 border-accent text-accent font-mono font-black text-3xl flex items-center justify-center shadow-inner"
                >
                  {digit}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => { navigator.clipboard.writeText(publishedCode); setToastMessage(`Copied code: ${publishedCode}`); }}
              className="text-xs text-accent hover:underline flex items-center justify-center gap-1 font-mono pt-1 cursor-pointer mx-auto"
            >
              <Copy className="w-3.5 h-3.5" /> Copy Code
            </button>
          </div>

          <p className="text-xs text-muted-foreground">
            Students in <strong className="text-foreground">{publishedQuizTitle}</strong> must enter this code to join the lobby.
          </p>

          <Button
            onClick={() => { setShowPublishedCodeModal(false); setView("detail"); }}
            variant="primary"
            size="lg"
            className="w-full"
          >
            Close & Monitor Lobby →
          </Button>
        </div>
      </div>
    );
  };

  // ─── RENDER: Join Confirm Modal ────────────────────────────────────────────

  const renderJoinConfirmModal = () => {
    if (!showJoinConfirmModal || !confirmJoinQuiz) return null;
    return (
      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-card border border-border rounded-[20px] max-w-sm w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center mx-auto">
              <FileQuestion className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-foreground">Join Quiz?</h3>
            <p className="text-sm text-muted-foreground">
              Do you want to join <strong className="text-foreground">&ldquo;{confirmJoinQuiz.title}&rdquo;</strong>?
            </p>
            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground pt-1">
              <span className="font-mono text-accent bg-accent-soft px-2 py-0.5 rounded border border-accent-border font-bold">
                Batch {confirmJoinQuiz.batch}
              </span>
              <span>Course: {confirmJoinQuiz.courseCode}</span>
              <span>Duration: {confirmJoinQuiz.durationMinutes}m</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => { setShowJoinConfirmModal(false); setConfirmJoinQuiz(null); }} variant="outline" size="sm" className="flex-1">
              No, Cancel
            </Button>
            <Button onClick={handleConfirmJoin} variant="primary" size="sm" className="flex-1">
              Yes, Join
            </Button>
          </div>
        </div>
      </div>
    );
  };

  // ─── RENDER 1: Quizzes List ────────────────────────────────────────────────

  const renderListView = () => {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-muted-foreground mb-1">
              <Link href="/dashboard" className="hover:text-accent transition-colors">Dashboard</Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-foreground font-medium">Quizzes &amp; Coding Assessments</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">Quizzes &amp; Practical Tests</h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              {isLecturerOrAdmin
                ? "Publish coding quizzes, monitor lobbies, and view AI-graded results."
                : "Join coding quizzes scheduled for your batch and view your results."}
            </p>
          </div>
          {isLecturerOrAdmin && (
            <Button
              onClick={() => {
                setFormTopic(""); setFormError(""); setUploadedPdfFile(null); setUploadedPdfName("");
                if (pdfPreviewUrl) { URL.revokeObjectURL(pdfPreviewUrl); setPdfPreviewUrl(null); }
                setFormQuestions([]); setView("create");
              }}
              variant="primary" size="md" icon={<Plus className="w-4 h-4" />}
            >
              Create Quiz
            </Button>
          )}
        </div>

        {/* Batch filter / student batch badge */}
        {isLecturerOrAdmin ? (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <span className="text-muted-foreground font-medium text-xs mr-1 shrink-0">Filter Batch:</span>
            <button type="button" onClick={() => setSelectedBatchFilter("all")}
              className={`px-3 py-1 rounded-full border transition-all text-xs font-mono font-semibold shrink-0 ${selectedBatchFilter === "all" ? "bg-accent text-background border-accent" : "bg-muted text-muted-foreground border-border hover:text-foreground"}`}>
              All Batches
            </button>
            {BATCHES.map((b) => (
              <button key={b} type="button" onClick={() => setSelectedBatchFilter(b)}
                className={`px-3 py-1 rounded-full border transition-all text-xs font-mono font-semibold shrink-0 ${selectedBatchFilter === b ? "bg-accent text-background border-accent" : "bg-muted text-muted-foreground border-border hover:text-foreground"}`}>
                Batch {b}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-between p-3.5 rounded-[12px] bg-muted/70 border border-border text-xs">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-accent" />
              <span className="text-muted-foreground">
                Student: <strong className="text-foreground">{currentStudent?.fullName || customStudentName}</strong> ({currentStudent?.studentId || customStudentId})
              </span>
            </div>
            <span className="text-xs font-mono font-bold text-accent bg-accent-soft px-2.5 py-0.5 rounded-full border border-accent-border">
              Your Batch: {currentStudentBatch}
            </span>
          </div>
        )}

        {/* Quiz cards */}
        {visibleQuizzes.length === 0 ? (
          <div className="bg-card p-12 text-center rounded-[16px] border border-dashed border-border space-y-3">
            <FileQuestion className="w-10 h-10 text-muted-foreground/50 mx-auto" />
            <h3 className="text-base font-bold text-foreground">
              {isLecturerOrAdmin ? "No Quizzes Found" : `No Quizzes Scheduled for Batch ${currentStudentBatch}`}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {isLecturerOrAdmin
                ? "Click \"Create Quiz\" above to publish a practical coding quiz."
                : `You are enrolled in Batch ${currentStudentBatch}. Quizzes published for your batch will appear here.`}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleQuizzes.map((quiz) => {
              const totalSubmissions = quiz.submissions.length;
              return (
                <div key={quiz.id} className="bg-card hover:border-accent/40 border border-border p-5 rounded-[16px] transition-all flex flex-col justify-between group shadow-2xs space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-accent bg-accent-soft px-2.5 py-0.5 rounded-full border border-accent-border">{quiz.courseCode}</span>
                        <span className="text-xs font-mono font-semibold text-foreground/80 bg-muted px-2 py-0.5 rounded-full border border-border">Batch {quiz.batch || "1.1"}</span>
                      </div>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${quiz.status === "waiting" ? "bg-amber-500/10 text-amber-400 border-amber-500/30" : quiz.status === "live" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30" : "bg-accent-soft text-accent border-accent-border"}`}>
                        {quiz.status === "waiting" ? "Lobby Open" : quiz.status === "live" ? "Live" : "Concluded"}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-foreground tracking-tight group-hover:text-accent transition-colors line-clamp-1">{quiz.title}</h3>
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{quiz.topic}</p>
                  </div>

                  <div className="pt-3 border-t border-border space-y-2 text-xs">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="flex items-center gap-1.5 font-mono"><Clock className="w-3.5 h-3.5 text-accent" />{quiz.durationMinutes} Minutes</span>
                      <span className="flex items-center gap-1.5 font-mono"><Users className="w-3.5 h-3.5 text-accent" />{quiz.joinedStudents?.length || 0} Joined</span>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground font-mono text-[11px]">
                      <span>{totalSubmissions} Submissions</span>
                      <span className="text-foreground">{quiz.createdAt}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 pt-1">
                    {isLecturerOrAdmin ? (
                      <>
                        <Button onClick={() => { setActiveQuizId(quiz.id); setView("detail"); }} variant="outline" size="sm" className="flex-1 justify-center text-xs">
                          {quiz.status === "waiting" ? "Lobby" : "Results"}
                        </Button>
                        <button type="button" onClick={(e) => handleDeleteQuiz(quiz.id, e)}
                          className="p-2 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors shrink-0" title="Delete quiz">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (() => {
                      const isJoined = quiz.joinedStudents?.some(
                        (s) => s.studentEmail?.toLowerCase() === activeStudentEmail?.toLowerCase() ||
                          (currentStudent?.studentId && s.studentId === currentStudent.studentId)
                      );
                      const hasSubmitted = quiz.submissions?.some(
                        (s) => s.studentEmail?.toLowerCase() === activeStudentEmail?.toLowerCase() ||
                          (currentStudent?.studentId && s.studentId === currentStudent.studentId)
                      );

                      if (hasSubmitted) {
                        const sub = quiz.submissions.find(
                          (s) => s.studentEmail?.toLowerCase() === activeStudentEmail?.toLowerCase() ||
                            (currentStudent?.studentId && s.studentId === currentStudent.studentId)
                        );
                        return (
                          <Button onClick={() => { if (sub) { setSubmittedQuizResult(sub); setStudentSubmitted(true); setActiveQuizId(quiz.id); setView("student"); } }}
                            variant="outline" size="sm" className="w-full justify-center text-xs text-accent border-accent-border bg-accent-soft">
                            View My Results ✓
                          </Button>
                        );
                      }

                      if (quiz.status === "waiting") {
                        if (isJoined) {
                          return (
                            <Button onClick={() => { setActiveQuizId(quiz.id); setView("waiting_room"); }}
                              variant="primary" size="sm" className="w-full justify-center text-xs" icon={<Radio className="w-3.5 h-3.5 animate-pulse" />}>
                              In Lobby (Waiting)
                            </Button>
                          );
                        }
                        return (
                          <Button onClick={() => handleStudentClickJoin(quiz)} variant="primary" size="sm" className="w-full justify-center text-xs" icon={<KeyRound className="w-3.5 h-3.5" />}>
                            Join Quiz
                          </Button>
                        );
                      }

                      if (quiz.status === "live") {
                        if (isJoined) {
                          return (
                            <Button onClick={() => handleStartTakingQuiz(quiz)} variant="primary" size="sm"
                              className="w-full justify-center text-xs bg-emerald-500 hover:bg-emerald-600 text-black font-bold"
                              iconRight={<Play className="w-3 h-3 fill-current" />}>
                              Enter Live Quiz
                            </Button>
                          );
                        }
                        return (
                          <div className="w-full py-2 px-3 rounded-[10px] bg-red-500/10 border border-red-500/30 text-red-400 text-xs text-center flex items-center justify-center gap-1.5 font-medium">
                            <Lock className="w-3.5 h-3.5" /><span>Joining Closed</span>
                          </div>
                        );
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

  // ─── RENDER 2: Create Quiz Form ────────────────────────────────────────────

  const renderCreateView = () => {
    if (!isLecturerOrAdmin) {
      return (
        <div className="bg-card border border-border rounded-[16px] p-8 text-center space-y-4 max-w-lg mx-auto my-12 shadow-sm">
          <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto" />
          <h3 className="text-lg font-bold text-foreground">Access Restricted</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">Students cannot author or publish quizzes.</p>
          <Button onClick={() => setView("list")} variant="primary" size="sm">Back to Quizzes</Button>
        </div>
      );
    }

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <button onClick={() => setView("list")} className="hover:text-accent">Quizzes</button>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-foreground font-medium">Create Assessment</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-foreground">Create Coding Quiz</h2>
          </div>
          <Button onClick={() => setView("list")} variant="outline" size="sm">Cancel</Button>
        </div>

        {formError && (
          <div className="p-3.5 rounded-[10px] bg-danger-soft border border-danger/30 text-danger text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /><span>{formError}</span>
          </div>
        )}

        {/* Step 1: Core Details */}
        <div className="bg-card p-6 rounded-[16px] border border-border space-y-4">
          <h3 className="font-bold text-sm text-foreground flex items-center gap-2"><FileQuestion className="w-4 h-4 text-accent" />1. Quiz Specification</h3>
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-semibold text-foreground">Topic / Title *</label>
              <input type="text" value={formTopic} onChange={(e) => setFormTopic(e.target.value)}
                placeholder="e.g. C Pointers & Memory Management"
                className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground focus:outline-none focus:border-accent" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">1. Select Department *</label>
                <select value={formDepartmentId} onChange={(e) => { setFormDepartmentId(e.target.value); setFormCourse(""); }}
                  className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground focus:outline-none focus:border-accent">
                  <option value="">Select Department...</option>
                  {departments.map((d) => (<option key={d.id} value={d.id}>{d.name}</option>))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground flex items-center justify-between">
                  <span>2. Select Batch *</span>
                  <span className="text-[10px] text-accent font-mono uppercase">Strict Access</span>
                </label>
                <select value={formBatch} onChange={(e) => { setFormBatch(e.target.value); setFormCourse(""); }}
                  className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground font-mono focus:outline-none focus:border-accent">
                  <option value="">Select Batch...</option>
                  {BATCHES.map((b) => (<option key={b} value={b}>Batch {b} (Year {b.split(".")[0]}, Sem {b.split(".")[1]})</option>))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">3. Select Course *</label>
                <select value={formCourse} onChange={(e) => setFormCourse(e.target.value)}
                  disabled={!formDepartmentId || !formBatch || availableCreateCourses.length === 0}
                  className="w-full px-3.5 py-2.5 bg-muted border border-border rounded-[10px] text-foreground focus:outline-none focus:border-accent disabled:opacity-50">
                  {!formDepartmentId ? <option value="">Select Department first...</option>
                    : !formBatch ? <option value="">Select Batch first...</option>
                    : availableCreateCourses.length === 0 ? <option value="">No courses for this batch</option>
                    : availableCreateCourses.map((c) => (<option key={c.id} value={c.code}>{c.code} — {c.name}</option>))}
                </select>
              </div>
            </div>
            {formDepartmentId && formBatch && availableCreateCourses.length === 0 && (
              <div className="p-3 rounded-lg border border-warning/40 bg-warning/10 text-warning text-xs">
                <p className="font-semibold">No courses found for the selected department in Batch {formBatch}.</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-semibold text-foreground">Duration (Minutes)</label>
              <div className="relative">
                <input type="number" min="1" max="180" value={formDuration} onChange={(e) => setFormDuration(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 pl-9 bg-muted border border-border rounded-[10px] text-foreground font-mono focus:outline-none focus:border-accent" />
                <Clock className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="font-semibold text-foreground">Programming Language</label>
              <div className="grid grid-cols-3 gap-2">
                {(["c", "java", "python"] as const).map((lang) => (
                  <button key={lang} type="button" onClick={() => handleLanguageChange(lang)}
                    className={`py-2 px-3 rounded-[10px] border text-xs font-semibold font-mono flex items-center justify-center gap-1.5 transition-all cursor-pointer ${formLanguage === lang ? "bg-accent text-background border-accent shadow-xs" : "bg-muted text-muted-foreground border-border hover:bg-neutral-800 hover:text-foreground"}`}>
                    <Code2 className="w-3.5 h-3.5" /><span>{lang === "c" ? "C" : lang === "java" ? "Java" : "Python"}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Step 2: Evaluation Requirements */}
        <div className="bg-card p-6 rounded-[16px] border border-border space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="font-bold text-sm text-foreground">2. Lecturer Evaluation Requirements (AI Grading Rules)</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Tell AI how to grade each student code. AI evaluates every student according to your exact rules.</p>
            </div>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border">Adaptive AI Evaluation</span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="text-muted-foreground font-medium py-1">Quick presets:</span>
            {PRESET_EVALUATION_GUIDELINES.map((preset, pIdx) => (
              <button key={pIdx} type="button" onClick={() => setFormEvaluationReqs(preset)}
                className="px-2.5 py-1 bg-muted hover:bg-muted/80 text-foreground border border-border rounded-full text-[11px] transition-colors">
                &ldquo;{preset.slice(0, 35)}...&rdquo;
              </button>
            ))}
          </div>
          <textarea rows={3} value={formEvaluationReqs} onChange={(e) => setFormEvaluationReqs(e.target.value)}
            placeholder="e.g. Don't need to produce accurate output. If algorithmic patterns, loops, and logic are correct, put marks."
            className="w-full p-3.5 bg-[#0d0d0f] border border-border rounded-[10px] text-xs text-foreground font-medium leading-relaxed focus:outline-none focus:border-accent" />
          <div className="p-3 bg-muted rounded-[10px] border border-border text-[11px] text-muted-foreground flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-accent shrink-0" />
            <span><strong>How it works:</strong> AI reads this criteria, evaluates each student&apos;s code per question, and awards marks + error summaries automatically on the student&apos;s device after submission.</span>
          </div>
        </div>

        {/* Step 3: PDF Upload */}
        <div className="bg-card p-6 rounded-[16px] border border-border space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="font-bold text-sm text-foreground flex items-center gap-2"><UploadCloud className="w-4 h-4 text-accent" />3. Upload Questions PDF &amp; AI Alignment</h3>
              <p className="text-xs text-muted-foreground mt-0.5">AI scans the document and automatically aligns all coding questions in sequential order.</p>
            </div>
            {formQuestions.length > 0 && (
              <span className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />{formQuestions.length} Questions Scanned
              </span>
            )}
          </div>

          <div className="space-y-3">
            <div className="relative border-2 border-dashed border-border hover:border-accent/50 rounded-[14px] p-6 text-center bg-muted/40 transition-all cursor-pointer group">
              <input type="file" accept=".pdf,application/pdf" onChange={handlePdfFileSelect} disabled={isScanningPdf}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10" />
              <div className="flex flex-col items-center justify-center space-y-2 pointer-events-none">
                <div className="w-12 h-12 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center group-hover:scale-110 transition-transform">
                  <UploadCloud className={`w-6 h-6 ${isScanningPdf ? "animate-bounce" : ""}`} />
                </div>
                {isScanningPdf ? (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-accent flex items-center justify-center gap-1.5">AI is scanning PDF &amp; aligning questions...</p>
                    <p className="text-[11px] text-muted-foreground">Extracting problem statements and formatting starter code in {formLanguage.toUpperCase()}</p>
                  </div>
                ) : uploadedPdfName ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-center gap-2"><FileText className="w-4 h-4 text-accent" /><span className="text-xs font-bold text-foreground font-mono">{uploadedPdfName}</span></div>
                    <p className="text-[11px] text-accent">Click or drop another PDF to replace and re-scan</p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-foreground">Drop examination question sheet (PDF) here, or <span className="text-accent underline">browse files</span></p>
                    <p className="text-[11px] text-muted-foreground">AI will read all questions and generate {formLanguage.toUpperCase()} starter templates.</p>
                  </div>
                )}
              </div>
            </div>

            {uploadedPdfFile && !isScanningPdf && (
              <div className="space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2 text-xs p-3.5 bg-muted rounded-[12px] border border-border">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-lg bg-accent/10 border border-accent/20 text-accent shrink-0"><FileText className="w-4 h-4 text-accent" /></div>
                    <div className="min-w-0">
                      <p className="font-bold text-foreground truncate">{uploadedPdfName}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">{(uploadedPdfFile.size / 1024).toFixed(1)} KB · Document Loaded</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {pdfPreviewUrl && (
                      <button type="button" onClick={() => setShowPdfPreview(!showPdfPreview)}
                        className="px-3 py-1.5 rounded-[8px] border border-border bg-card hover:bg-muted text-foreground font-medium flex items-center gap-1.5 transition-colors cursor-pointer text-xs">
                        <Eye className="w-3.5 h-3.5 text-accent" /><span>{showPdfPreview ? "Hide" : "View"} Document</span>
                      </button>
                    )}
                    {pdfPreviewUrl && (
                      <a href={pdfPreviewUrl} target="_blank" rel="noopener noreferrer"
                        className="p-1.5 rounded-[8px] border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="Open PDF in new tab">
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button type="button" onClick={() => handleScanQuestionsPdf(uploadedPdfFile, formLanguage)}
                      className="px-3 py-1.5 rounded-[8px] bg-accent text-background font-semibold flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer text-xs">
                      Re-scan with AI
                    </button>
                  </div>
                </div>
                {showPdfPreview && pdfPreviewUrl && (
                  <div className="rounded-[14px] border border-border overflow-hidden bg-[#0d0d0f] shadow-inner">
                    <div className="px-4 py-2.5 bg-muted/80 border-b border-border flex items-center justify-between text-xs">
                      <span className="font-bold text-foreground flex items-center gap-2"><FileText className="w-3.5 h-3.5 text-accent" />Uploaded PDF Question Paper</span>
                    </div>
                    <div className="p-2">
                      <iframe src={`${pdfPreviewUrl}#toolbar=1&navpanes=0`} title="Uploaded Questions PDF"
                        className="w-full h-96 sm:h-[450px] rounded-[10px] border border-border bg-neutral-900" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {formQuestions.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground uppercase tracking-wider font-mono">Scanned Questions ({formQuestions.length})</span>
                <span className="text-[11px] text-muted-foreground font-mono">Language: <strong className="text-accent uppercase">{formLanguage}</strong></span>
              </div>
              <div className="space-y-3">
                {formQuestions.map((q, idx) => (
                  <div key={q.id || idx} className="p-4 bg-muted/60 border border-border rounded-[12px] space-y-3">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-accent text-background flex items-center justify-center font-mono font-bold text-[11px]">{idx + 1}</span>
                        <span className="text-foreground font-bold">Question {idx + 1}</span>
                        <span className="font-mono text-[10px] uppercase font-bold text-accent bg-accent-soft px-2 py-0.5 rounded border border-accent-border">{formLanguage}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground font-mono text-xs">{q.maxMarks} Marks</span>
                        <button type="button" onClick={() => handleRemoveQuestion(idx)} className="text-danger hover:text-danger/80 p-1 rounded" title="Remove question">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <textarea rows={2} value={q.prompt} onChange={(e) => { const updated = [...formQuestions]; updated[idx].prompt = e.target.value; setFormQuestions(updated); }}
                      placeholder="Question prompt..."
                      className="w-full p-2.5 bg-[#0d0d0f] border border-border rounded-[8px] text-xs text-foreground focus:outline-none focus:border-accent" />
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono uppercase font-semibold text-muted-foreground block">Starter Code ({formLanguage.toUpperCase()}):</label>
                      <pre className="p-3 bg-[#0d0d0f] border border-border rounded-[8px] font-mono text-[11px] text-accent/90 overflow-auto max-h-32">{q.starterCode || DEFAULT_STARTER_CODES[formLanguage]}</pre>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2">
          <Button onClick={() => setView("list")} variant="outline" size="md">Back</Button>
          <Button onClick={handlePublishQuiz} variant="primary" size="lg" iconRight={<Check className="w-4 h-4" />}>
            Publish Quiz Now
          </Button>
        </div>
      </div>
    );
  };

  // ─── RENDER 3: Student Quiz Workspace ────────────────────────────────────

  const renderStudentView = () => {
    if (!activeQuiz) return null;

    const currentQuestion = activeQuiz.questions[activeQuestionIdx] || activeQuiz.questions[0];
    const totalQuestions = activeQuiz.questions.length;
    const isLastQuestion = activeQuestionIdx === totalQuestions - 1;

    // ── Evaluating loader ────────────────────────────────────────────────────
    if (studentSubmitted && isEvaluatingLoader) {
      return (
        <div className="min-h-[70vh] flex flex-col items-center justify-center space-y-8 text-center p-8 animate-in fade-in-50">
          <div className="relative">
            <div className="w-24 h-24 rounded-full border-4 border-accent/20 border-t-accent animate-spin" />
            <div className="absolute inset-0 flex items-center justify-center">
              <Sparkles className="w-8 h-8 text-accent animate-pulse" />
            </div>
          </div>
          <div className="space-y-3 max-w-md">
            <h2 className="text-2xl font-bold text-foreground">Evaluating Your Answers</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              AI is checking your code submissions against the lecturer&apos;s requirements. This takes a moment&hellip;
            </p>
            <div className="flex items-center justify-center gap-1.5 pt-2">
              {[0, 1, 2].map((i) => (
                <span key={i} className="w-2 h-2 rounded-full bg-accent animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </div>
          </div>
        </div>
      );
    }

    // ── After submission: show results ───────────────────────────────────────
    if (studentSubmitted && submittedQuizResult) {
      const evaluation = submittedQuizResult.evaluation;
      return (
        <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in-50">
          <div className="bg-card p-6 rounded-[16px] border border-border text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-foreground">Quiz Submitted!</h2>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
              {autoSubmittedNotice ? "Time expired — your answers were automatically submitted." : "Your code solutions have been recorded and graded by AI."}
            </p>
          </div>

          {evaluation ? (
            <div className="space-y-6">
              {/* Score tiles */}
              <div className="bg-card p-6 rounded-[16px] border border-border grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
                <div className="p-4 rounded-xl bg-muted border border-border">
                  <span className="text-xs text-muted-foreground block font-medium">Your Score</span>
                  <span className="text-3xl font-extrabold text-accent font-mono mt-1 block">{evaluation.totalScore} / {evaluation.maxScore}</span>
                </div>
                <div className="p-4 rounded-xl bg-muted border border-border">
                  <span className="text-xs text-muted-foreground block font-medium">Percentage</span>
                  <span className="text-3xl font-extrabold text-foreground font-mono mt-1 block">{Math.round((evaluation.totalScore / (evaluation.maxScore || 1)) * 100)}%</span>
                </div>
                <div className="p-4 rounded-xl bg-muted border border-border">
                  <span className="text-xs text-muted-foreground block font-medium">Graded by</span>
                  <span className="text-base font-bold text-accent mt-2 flex items-center justify-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> AI Engine
                  </span>
                </div>
              </div>

              {/* Per-question breakdown */}
              <div className="bg-card p-6 rounded-[16px] border border-border space-y-5">
                <h3 className="font-bold text-sm text-foreground flex items-center gap-2"><Award className="w-4 h-4 text-accent" />Question-by-Question Breakdown</h3>
                <div className="space-y-4">
                  {evaluation.questionEvaluations.map((qe) => (
                    <div key={qe.questionNumber} className="p-4 rounded-xl bg-muted/60 border border-border space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-foreground">Question {qe.questionNumber}</span>
                        <span className={`font-mono font-bold px-2.5 py-0.5 rounded-full border ${qe.awardedMarks >= qe.maxMarks ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/30" : qe.awardedMarks > qe.maxMarks * 0.5 ? "text-accent bg-accent-soft border-accent-border" : "text-amber-400 bg-amber-500/10 border-amber-500/30"}`}>
                          {qe.awardedMarks} / {qe.maxMarks} Marks
                        </span>
                      </div>

                      {/* AI Feedback */}
                      <div className="text-xs text-muted-foreground bg-card p-3 rounded-[8px] border border-border">
                        <strong className="text-foreground">AI Feedback:</strong> {qe.remarks}
                      </div>

                      {/* Error Summary */}
                      {qe.errorSummary && (
                        <div className={`text-xs p-3 rounded-[8px] border flex items-start gap-2 ${qe.errorSummary.toLowerCase().includes("no error") || qe.errorSummary.toLowerCase().includes("no major") ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400" : "bg-amber-500/10 border-amber-500/30 text-amber-400"}`}>
                          {qe.errorSummary.toLowerCase().includes("no error") || qe.errorSummary.toLowerCase().includes("no major")
                            ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            : <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
                          <span><strong>Error / Wrong Answer Summary:</strong> {qe.errorSummary}</span>
                        </div>
                      )}

                      {/* Model Answer */}
                      {qe.modelAnswer && (
                        <div className="space-y-1 text-xs">
                          <span className="font-semibold text-accent flex items-center gap-1.5"><Lightbulb className="w-3.5 h-3.5" />AI Reference / Model Answer:</span>
                          <pre className="p-3 bg-[#0d0d0f] border border-border rounded-[8px] font-mono text-[11.5px] text-foreground overflow-auto">{qe.modelAnswer}</pre>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* General feedback */}
              {evaluation.generalFeedback && (
                <div className="bg-card p-5 rounded-[16px] border border-border space-y-2">
                  <h4 className="font-bold text-sm text-foreground flex items-center gap-2"><BookOpen className="w-4 h-4 text-accent" />Overall AI Feedback</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">{evaluation.generalFeedback}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-card p-6 rounded-[16px] border border-border text-center space-y-3">
              <h3 className="text-base font-bold text-foreground">Results will appear shortly</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">AI evaluation is processing. Please wait a moment and refresh the page.</p>
            </div>
          )}
        </div>
      );
    }

    // ── Active Quiz Workspace ────────────────────────────────────────────────
    const isUrgent = timerSecondsLeft < 300;
    const isCritical = timerSecondsLeft < 60;

    return (
      <div className="w-full space-y-5 animate-in fade-in-50">
        {/* Top bar: title + timer + submit */}
        <div className="bg-card p-4 rounded-[16px] border border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sticky top-2 z-20 shadow-md">
          <div className="min-w-0">
            <span className="text-[11px] font-mono text-accent block">Student Examination Workspace</span>
            <h2 className="text-base sm:text-lg font-bold text-foreground tracking-tight truncate">{activeQuiz.title}</h2>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-[10px] font-mono text-sm font-bold border transition-colors ${isCritical ? "bg-danger-soft text-danger border-danger/40 animate-pulse" : isUrgent ? "bg-warning-soft text-warning border-warning/40" : "bg-muted text-foreground border-border"}`}>
              <Timer className={`w-4 h-4 ${isCritical ? "text-danger" : isUrgent ? "text-warning" : "text-accent"}`} />
              <span>{formatTimer(timerSecondsLeft)}</span>
              <span className="text-[10px] font-sans font-normal opacity-80 uppercase tracking-wider">{isCritical ? "Time Out Soon!" : "Remaining"}</span>
            </div>
            <Button onClick={handleManualSubmitQuiz} variant="primary" size="sm" iconRight={<Send className="w-3.5 h-3.5" />}>Submit Quiz</Button>
          </div>
        </div>

        {/* Question tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {activeQuiz.questions.map((q, idx) => {
            const hasAnswer = (studentAnswers[q.questionNumber]?.trim().length || 0) > 10;
            const isCurrent = activeQuestionIdx === idx;
            return (
              <button key={q.id} onClick={() => setActiveQuestionIdx(idx)}
                className={`px-3 py-1.5 rounded-[10px] text-xs font-mono font-semibold flex items-center gap-1.5 border transition-all ${isCurrent ? "bg-foreground text-background border-foreground shadow-xs" : hasAnswer ? "bg-muted text-accent border-accent-border" : "bg-card text-muted-foreground border-border hover:text-foreground"}`}>
                <span>Q{q.questionNumber}</span>
                {hasAnswer && <Check className="w-3 h-3 text-accent stroke-[3]" />}
              </button>
            );
          })}
        </div>

        {/* Coding workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Question prompt */}
          <div className="lg:col-span-5 bg-card p-5 rounded-[16px] border border-border flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <span className="text-xs font-bold text-accent uppercase tracking-wider font-mono">Question {currentQuestion.questionNumber} of {totalQuestions}</span>
                <span className="text-xs font-mono font-bold text-foreground bg-muted px-2 py-0.5 rounded-[6px]">Max: {currentQuestion.maxMarks} Marks</span>
              </div>
              <div className="text-xs sm:text-sm text-foreground leading-relaxed">{currentQuestion.prompt}</div>
              <div className="p-3 bg-muted rounded-[10px] border border-border text-[11px] text-muted-foreground space-y-1">
                <span className="font-semibold text-foreground block">Evaluation Note from Lecturer:</span>
                <p className="italic leading-normal">&ldquo;{activeQuiz.evaluationRequirements}&rdquo;</p>
              </div>
            </div>
            <div className="pt-3 border-t border-border flex items-center justify-between">
              <Button onClick={() => setActiveQuestionIdx((prev) => Math.max(0, prev - 1))} disabled={activeQuestionIdx === 0}
                variant="outline" size="sm" icon={<ArrowLeft className="w-3.5 h-3.5" />}>Previous</Button>
              {isLastQuestion ? (
                <Button onClick={handleManualSubmitQuiz} variant="primary" size="sm" iconRight={<Send className="w-3.5 h-3.5" />}>Finish &amp; Submit</Button>
              ) : (
                <Button onClick={() => setActiveQuestionIdx((prev) => Math.min(totalQuestions - 1, prev + 1))} variant="primary" size="sm" iconRight={<ArrowRight className="w-3.5 h-3.5" />}>Next Question</Button>
              )}
            </div>
          </div>

          {/* Code editor */}
          <div className="lg:col-span-7 bg-card rounded-[16px] border border-border flex flex-col overflow-hidden h-[580px] lg:h-[640px]">
            <div className="px-4 py-2.5 bg-muted border-b border-border flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-danger/80" /><span className="w-2.5 h-2.5 rounded-full bg-warning/80" /><span className="w-2.5 h-2.5 rounded-full bg-accent/80" />
                </div>
                <span className="font-mono text-foreground font-semibold ml-1.5">solution_q{currentQuestion.questionNumber}.{currentQuestion.language === "python" ? "py" : currentQuestion.language === "java" ? "java" : "c"}</span>
              </div>
              <span className="text-[11px] font-mono text-muted-foreground">{(studentAnswers[currentQuestion.questionNumber] || "").split("\n").length} lines</span>
            </div>
            <div className="flex-1 bg-[#0d0d0f] relative flex">
              <textarea
                value={studentAnswers[currentQuestion.questionNumber] || ""}
                onChange={(e) => setStudentAnswers({ ...studentAnswers, [currentQuestion.questionNumber]: e.target.value })}
                spellCheck={false}
                placeholder="// Write your code solution here..."
                className="flex-1 p-4 bg-transparent font-mono text-xs sm:text-[13.5px] leading-relaxed text-foreground resize-none focus:outline-none focus:ring-0 selection:bg-accent/30 overflow-auto"
                style={{ tabSize: 4 }}
              />
            </div>
            <div className="px-4 py-2 bg-muted border-t border-border flex items-center justify-between text-[11px] text-muted-foreground font-mono">
              <span>Auto-save active</span>
              <span>Submit before {formatTimer(timerSecondsLeft)}</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ─── RENDER 4: Lecturer Detail View ───────────────────────────────────────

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
            <p className="text-xs text-muted-foreground leading-relaxed">Faculty evaluation terminals are reserved for lecturers.</p>
            <Button onClick={() => setView("list")} variant="primary" size="sm">Back to Quizzes</Button>
          </div>
        );
      }
    }

    const totalSubmissions = activeQuiz.submissions.length;
    const evaluatedCount = activeQuiz.submissions.filter((s) => s.evaluation).length;

    // ── WAITING LOBBY ── minimal view: code + joined count + start button ───
    if (activeQuiz.status === "waiting") {
      const joinedCount = activeQuiz.joinedStudents?.length || 0;
      return (
        <div className="min-h-[70vh] flex flex-col items-center justify-center animate-in fade-in-50 p-6">
          <div className="bg-card border-2 border-accent/40 rounded-[24px] w-full max-w-lg p-10 space-y-8 shadow-2xl text-center relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-accent/5 rounded-full blur-3xl pointer-events-none" />

            {/* Live indicator */}
            <div className="flex items-center justify-center gap-2">
              <span className="flex h-2.5 w-2.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-accent" />
              </span>
              <span className="text-xs font-mono font-bold text-accent uppercase tracking-wider">Lobby Active · Batch {activeQuiz.batch}</span>
            </div>

            <div>
              <h1 className="text-2xl font-extrabold text-foreground">{activeQuiz.title}</h1>
              <p className="text-xs text-muted-foreground mt-1">Share the code below with students to let them join</p>
            </div>

            {/* 4-digit code */}
            <div className="p-6 rounded-[16px] bg-[#0d0d0f] border border-accent/30 space-y-3">
              <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider flex items-center justify-center gap-1.5">
                <KeyRound className="w-4 h-4 text-accent" /> 4-Digit Access Code
              </p>
              <div className="flex items-center justify-center gap-3">
                {(activeQuiz.joinCode || "0000").split("").map((digit, i) => (
                  <div key={i} className="w-14 h-16 rounded-[12px] bg-accent/10 border-2 border-accent text-accent font-mono font-black text-3xl flex items-center justify-center shadow-inner">
                    {digit}
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => { navigator.clipboard.writeText(activeQuiz.joinCode || ""); setToastMessage(`Copied: ${activeQuiz.joinCode}`); }}
                className="text-xs text-accent hover:underline flex items-center justify-center gap-1 font-mono pt-1 cursor-pointer mx-auto">
                <Copy className="w-3.5 h-3.5" /> Copy Code
              </button>
            </div>

            {/* Joined count */}
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">Students in Lobby</p>
              <span className="text-6xl font-extrabold text-foreground font-mono">{joinedCount}</span>
              <p className="text-xs text-muted-foreground">
                {joinedCount === 0 ? "Waiting for students to join…" : joinedCount === 1 ? "1 student is ready" : `${joinedCount} students are ready`}
              </p>
            </div>

            {/* Start button — only action here */}
            <Button
              onClick={handleStartQuizByLecturer}
              variant="primary"
              size="lg"
              className="w-full bg-emerald-500 hover:bg-emerald-600 text-black font-bold shadow-lg shadow-emerald-500/20"
              icon={<Play className="w-5 h-5 fill-current" />}
            >
              Start Quiz ({joinedCount} Joined)
            </Button>

            <button type="button" onClick={() => setView("list")} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
              ← Back to quiz list
            </button>
          </div>
        </div>
      );
    }

    // ── LIVE QUIZ VIEW ── timer + questions only ────────────────────────────
    if (activeQuiz.status === "live") {
      const startMs = activeQuiz.startTime ? new Date(activeQuiz.startTime).getTime() : lecturerNow;
      const elapsedSeconds = Math.max(0, Math.floor((lecturerNow - startMs) / 1000));
      const totalDurationSeconds = (activeQuiz.durationMinutes || 1) * 60;
      const remainingSeconds = Math.max(0, totalDurationSeconds - elapsedSeconds);
      const postQuizWaitRemaining = Math.max(0, totalDurationSeconds + 20 - elapsedSeconds);

      if (remainingSeconds > 0) {
        return (
          <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in-50">
            <div className="bg-card border border-border rounded-[20px] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
              <div>
                <h1 className="text-2xl font-bold text-foreground">{activeQuiz.title}</h1>
                <p className="text-xs text-muted-foreground mt-1">Batch {activeQuiz.batch} · {activeQuiz.questions.length} Question(s)</p>
              </div>
              <div className={`px-5 py-3 rounded-[14px] border-2 font-mono text-2xl font-extrabold flex items-center gap-2.5 ${remainingSeconds < 60 ? "bg-red-500/10 border-red-500/40 text-red-400 animate-pulse" : "bg-accent/10 border-accent/40 text-accent"}`}>
                <Timer className="w-5 h-5" />
                <span>{formatTimer(remainingSeconds)}</span>
              </div>
            </div>

            <div className="space-y-4">
              {activeQuiz.questions.map((q) => (
                <div key={q.id} className="bg-card border border-border rounded-[16px] p-5 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-foreground">Question {q.questionNumber}</span>
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="px-2.5 py-0.5 rounded-full bg-muted border border-border uppercase text-muted-foreground">{q.language}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-accent-soft border border-accent-border text-accent font-bold">{q.maxMarks} Marks</span>
                    </div>
                  </div>
                  <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{q.prompt}</p>
                  {q.starterCode && (
                    <pre className="p-3 bg-[#0d0d0f] border border-border rounded-[10px] font-mono text-xs text-muted-foreground overflow-x-auto">{q.starterCode}</pre>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      }

      if (postQuizWaitRemaining > 0) {
        return (
          <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-6 text-center p-8 animate-in fade-in-50">
            <div className="relative">
              <div className="w-20 h-20 rounded-full border-4 border-accent/20 border-t-accent animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center">
                <Sparkles className="w-7 h-7 text-accent animate-pulse" />
              </div>
            </div>
            <div className="space-y-2 max-w-md">
              <h2 className="text-xl font-bold text-foreground">Finalizing AI Evaluations</h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Time is up. Student marks will appear in {postQuizWaitRemaining}s…
              </p>
            </div>
          </div>
        );
      }
    }

    // ── FINISHED (or post-20s): student marks only + Download PDF ────────────
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">{activeQuiz.title}</h1>
            <p className="text-xs text-muted-foreground mt-0.5">{activeQuiz.topic} · Batch {activeQuiz.batch}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => setView("list")} variant="outline" size="sm">← Back</Button>
            <Button onClick={() => handleExportPdf(activeQuiz)} variant="primary" size="sm" icon={<Download className="w-3.5 h-3.5" />}>
              Download PDF
            </Button>
          </div>
        </div>

        {/* Marks table */}
        <div className="bg-card rounded-[16px] border border-border overflow-hidden shadow-2xs">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-foreground">Student Marks</h3>
              <p className="text-xs text-muted-foreground mt-0.5">{totalSubmissions} submission(s) · {evaluatedCount} evaluated</p>
            </div>
          </div>

          {activeQuiz.submissions.length === 0 ? (
            <div className="p-10 text-center text-muted-foreground space-y-2">
              <FileQuestion className="w-8 h-8 text-muted-foreground/40 mx-auto" />
              <p className="text-xs font-medium text-foreground">No submissions yet</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground bg-muted/30">
                    <th className="py-3 px-4 font-semibold">Student ID</th>
                    <th className="py-3 px-4 font-semibold">Full Name</th>
                    {activeQuiz.questions.map((q) => (
                      <th key={q.id} className="py-3 px-3 font-mono font-semibold text-center">Q{q.questionNumber} ({q.maxMarks}m)</th>
                    ))}
                    <th className="py-3 px-4 font-semibold text-center font-mono">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeQuiz.submissions.map((sub) => {
                    const evalData = sub.evaluation;
                    const maxPossible = activeQuiz.questions.reduce((a, q) => a + q.maxMarks, 0);
                    return (
                      <tr key={sub.studentId} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-foreground">
                          {sub.studentId}
                        </td>
                        <td className="py-3 px-4 text-foreground font-medium">{sub.studentName}</td>
                        {activeQuiz.questions.map((q, qIdx) => {
                          const mark = evalData?.marks ? evalData.marks[qIdx] : "—";
                          return (
                            <td key={q.id} className="py-3 px-3 text-center font-mono">
                              <span className="font-bold text-accent bg-accent-soft px-2 py-0.5 rounded-[6px] border border-accent-border">{mark}</span>
                            </td>
                          );
                        })}
                        <td className="py-3 px-4 text-center font-mono font-bold whitespace-nowrap">
                          {evalData ? <span className="text-accent text-sm">{evalData.totalScore} / {maxPossible}</span> : <span className="text-muted-foreground">Pending</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ─── RENDER 5: Student Waiting Room ───────────────────────────────────────

  const renderWaitingRoomView = () => {
    if (!activeQuiz) return null;
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 animate-in fade-in-50">
        <div className="bg-card border-2 border-accent/40 rounded-[24px] w-full max-w-md p-10 space-y-8 shadow-2xl text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-accent/5 rounded-full blur-3xl pointer-events-none" />

          {/* Animated radio indicator */}
          <div className="w-20 h-20 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center mx-auto relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-25" />
            <Radio className="w-10 h-10 text-accent animate-pulse" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-soft border border-accent-border text-accent font-mono text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-accent animate-ping" />
              Lobby Active · Batch {activeQuiz.batch}
            </div>
            <h2 className="text-2xl font-extrabold text-foreground">{activeQuiz.title}</h2>
          </div>

          <div className="p-5 rounded-[14px] bg-muted/60 border border-border space-y-2">
            <p className="text-sm font-bold text-foreground flex items-center justify-center gap-2">
              <Clock className="w-4 h-4 text-accent" />Waiting for Lecturer to Start
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              You have joined the lobby. The moment your lecturer starts the quiz, your coding environment will open automatically. Please stay on this screen.
            </p>
          </div>

          <div className="flex items-center justify-center gap-2 pt-2">
            {[0, 1, 2].map((i) => (
              <span key={i} className="w-2 h-2 rounded-full bg-accent/60 animate-bounce" style={{ animationDelay: `${i * 0.2}s` }} />
            ))}
          </div>
        </div>
      </div>
    );
  };

  // ─── Loading skeleton ──────────────────────────────────────────────────────

  if (!isMounted) {
    return (
      <div className="w-full space-y-6 animate-pulse p-4">
        <div className="h-8 bg-muted rounded w-1/3 mb-4" />
        <div className="h-4 bg-muted rounded w-1/2 mb-8" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-48 bg-muted rounded-[16px]" />
          <div className="h-48 bg-muted rounded-[16px]" />
          <div className="h-48 bg-muted rounded-[16px]" />
        </div>
      </div>
    );
  }

  // ─── Root render ──────────────────────────────────────────────────────────

  return (
    <div className="w-full space-y-6">
      {/* Toast */}
      {toastMessage && (
        <div className="p-3.5 rounded-[12px] bg-accent-soft border border-accent-border text-accent flex items-center justify-between text-xs font-semibold animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" /><span>{toastMessage}</span></div>
          <button onClick={() => setToastMessage("")} className="hover:opacity-80 p-1">✕</button>
        </div>
      )}

      {/* Published code modal */}
      {renderPublishedCodeModal()}

      {/* Join confirm modal */}
      {renderJoinConfirmModal()}

      {/* Join PIN modal */}
      {showJoinModal && targetJoinQuiz && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-[20px] max-w-md w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2"><KeyRound className="w-5 h-5 text-accent" /><h3 className="font-bold text-base text-foreground">Enter Access Code</h3></div>
              <button onClick={() => { setShowJoinModal(false); setTargetJoinQuiz(null); setJoinPinInput(""); setJoinPinError(""); }} className="text-muted-foreground hover:text-foreground text-sm p-1">✕</button>
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-foreground text-sm">{targetJoinQuiz.title}</p>
              <div className="flex items-center gap-2 text-muted-foreground pt-1">
                <span className="font-mono text-accent bg-accent-soft px-2 py-0.5 rounded border border-accent-border font-bold">Batch {targetJoinQuiz.batch}</span>
                <span>Course: {targetJoinQuiz.courseCode}</span>
                <span>Duration: {targetJoinQuiz.durationMinutes}m</span>
              </div>
            </div>
            <div className="space-y-3">
              <label className="text-xs font-semibold text-foreground block">Enter 4-Digit Access PIN:</label>
              <input type="text" maxLength={4} value={joinPinInput}
                onChange={(e) => { const val = e.target.value.replace(/\D/g, ""); setJoinPinInput(val); setJoinPinError(""); }}
                placeholder="••••"
                className="w-full text-center text-3xl font-mono font-black tracking-[0.5em] py-3 bg-[#0d0d0f] border-2 border-border focus:border-accent rounded-[12px] text-accent focus:outline-none"
                autoFocus />
              <p className="text-[11px] text-muted-foreground text-center">Enter the 4-digit PIN provided by your course lecturer.</p>
              {joinPinError && (
                <div className="p-2.5 rounded-[8px] bg-danger-soft border border-danger/30 text-danger text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" /><span>{joinPinError}</span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button onClick={() => { setShowJoinModal(false); setTargetJoinQuiz(null); setJoinPinInput(""); setJoinPinError(""); }} variant="outline" size="sm">Cancel</Button>
              <Button onClick={handleConfirmJoinPin} variant="primary" size="sm" disabled={joinPinInput.length !== 4}>Join Lobby</Button>
            </div>
          </div>
        </div>
      )}

      {/* Screen routing */}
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
      <div className="h-8 bg-muted rounded w-1/3 mb-4" />
      <div className="h-4 bg-muted rounded w-1/2 mb-8" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-48 bg-muted rounded-[16px]" />
        <div className="h-48 bg-muted rounded-[16px]" />
        <div className="h-48 bg-muted rounded-[16px]" />
      </div>
    </div>
  ),
});
