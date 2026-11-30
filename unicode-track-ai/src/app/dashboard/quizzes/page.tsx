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
  FileText,
  UploadCloud,
  Check,
  Eye,
  ExternalLink,
  Terminal,
  Code2,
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
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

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
  const { students, courses, departments, activeRole, activeStudentEmail } = useAdminData();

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

  // Student Join PIN Modal State
  const [showJoinModal, setShowJoinModal] = useState<boolean>(false);
  const [targetJoinQuiz, setTargetJoinQuiz] = useState<QuizItem | null>(null);
  const [joinPinInput, setJoinPinInput] = useState<string>("");
  const [joinPinError, setJoinPinError] = useState<string>("");

  // Resolve current logged-in student & their exact batch
  const currentStudent = useMemo(() => {
    return students.find((s) => s.email?.toLowerCase() === activeStudentEmail?.toLowerCase()) || null;
  }, [students, activeStudentEmail]);

  const currentStudentBatch = useMemo(() => {
    if (!currentStudent) return "1.1";
    return `${Number(currentStudent.academicYear || 1)}.${Number(currentStudent.semester || 1)}`;
  }, [currentStudent]);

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
  const [timerSecondsLeft, setTimerSecondsLeft] = useState<number>(0);
  const [quizTimerActive, setQuizTimerActive] = useState<boolean>(false);
  const [studentSubmitted, setStudentSubmitted] = useState<boolean>(false);
  const [submittedQuizResult, setSubmittedQuizResult] = useState<StudentSubmission | null>(null);
  const [autoSubmittedNotice, setAutoSubmittedNotice] = useState<boolean>(false);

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
  const [isAutoEvaluating, setIsAutoEvaluating] = useState<boolean>(false);
  const terminalBottomRef = useRef<HTMLDivElement | null>(null);

  // Load quizzes from persistent localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          // Remove any legacy hardcoded demo quiz and normalize fields
          const realQuizzes: QuizItem[] = parsed
            .filter((q: QuizItem) => q.id !== "quiz-demo-1")
            .map((q: any) => ({
              ...q,
              batch: q.batch || "1.1",
              joinCode: q.joinCode || Math.floor(1000 + Math.random() * 9000).toString(),
              status: q.status || "live",
              joinedStudents: Array.isArray(q.joinedStudents) ? q.joinedStudents : [],
            }));
          setQuizzes(realQuizzes);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(realQuizzes));
          return;
        }
      }
    } catch {}

    setQuizzes([]);
  }, [courses]);

  // Multi-tab storage sync
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setQuizzes(parsed);
          }
        } catch {}
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  // Real-time polling for waiting room & lecturer lobby updates
  useEffect(() => {
    if (view !== "waiting_room" && view !== "detail") return;

    const interval = setInterval(() => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed: QuizItem[] = JSON.parse(stored);
          const current = parsed.find((q) => q.id === activeQuizId);
          if (current) {
            // For student in waiting room: automatically transition to active quiz if lecturer started it
            if (view === "waiting_room" && current.status === "live") {
              setQuizzes(parsed);
              clearInterval(interval);
              handleStartTakingQuiz(current);
              setToastMessage("The lecturer has started the quiz! Good luck!");
              return;
            }
            // Sync live joined roster in state if changed
            setQuizzes(parsed);
          }
        }
      } catch {}
    }, 1500);

    return () => clearInterval(interval);
  }, [view, activeQuizId]);

  // Save quizzes whenever updated
  const persistQuizzes = (updated: QuizItem[]) => {
    setQuizzes(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {}
  };

  const handleDeleteQuiz = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (confirm("Are you sure you want to delete this quiz? This action cannot be undone.")) {
      const updated = quizzes.filter((q) => q.id !== id);
      persistQuizzes(updated);
      if (activeQuizId === id) {
        setActiveQuizId(null);
        setView("list");
      }
      setToastMessage("Quiz deleted successfully.");
    }
  };

  const activeQuiz = useMemo(() => {
    return quizzes.find((q) => q.id === activeQuizId) || null;
  }, [quizzes, activeQuizId]);

  // Filter quizzes strictly for students by their academic batch and department
  const visibleQuizzes = useMemo(() => {
    if (isLecturerOrAdmin) {
      if (selectedBatchFilter === "all") return quizzes;
      return quizzes.filter((q) => (q.batch || "1.1") === selectedBatchFilter);
    }
    // Students strictly only see quizzes matching their exact active batch and department
    return quizzes.filter((q) => {
      const matchBatch = (q.batch || "1.1") === currentStudentBatch;
      if (!matchBatch) return false;

      // Department check if course has a department assignment
      if (currentStudent?.departmentId && q.courseCode) {
        const targetCourse = courses.find((c) => c.code.toLowerCase().trim() === q.courseCode.toLowerCase().trim());
        if (targetCourse?.departmentId && targetCourse.departmentId !== currentStudent.departmentId) {
          return false;
        }
      }

      return true;
    });
  }, [quizzes, isLecturerOrAdmin, selectedBatchFilter, currentStudentBatch, currentStudent, courses]);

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
    if (!quizTimerActive || studentSubmitted) return;

    if (timerSecondsLeft <= 0) {
      // Time is up! Automatically finalize and submit
      handleAutoFinishQuizRef.current();
      return;
    }

    const interval = setInterval(() => {
      setTimerSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleAutoFinishQuizRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [quizTimerActive, timerSecondsLeft, studentSubmitted]);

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
    // If student, check if they joined before quiz became live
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

    // Initialize answer buffers from starter codes
    const initialAnswers: Record<number, string> = {};
    quiz.questions.forEach((q) => {
      initialAnswers[q.questionNumber] = q.starterCode || DEFAULT_STARTER_CODES[q.language] || "";
    });
    setStudentAnswers(initialAnswers);

    // Initialize live countdown timer
    const totalSeconds = quiz.durationMinutes * 60;
    setTimerSecondsLeft(totalSeconds);
    setQuizTimerActive(true);
    setView("student");
  };

  // Lecturer starts quiz now - locks out further students and triggers countdown
  const handleStartQuizByLecturer = () => {
    if (!activeQuiz) return;
    const count = activeQuiz.joinedStudents?.length || 0;
    if (
      !confirm(
        `Start quiz "${activeQuiz.title}" now for ${count} student(s) currently in the lobby?\n\nNOTE: The countdown timer will begin immediately for students, and student joining is permanently locked.`
      )
    ) {
      return;
    }

    const updatedQuizzes = quizzes.map((q) => {
      if (q.id === activeQuiz.id) {
        return {
          ...q,
          status: "live" as const,
          startTime: new Date().toISOString(),
        };
      }
      return q;
    });

    persistQuizzes(updatedQuizzes);
    setToastMessage(`Quiz is now LIVE! Timer started. Student entry is permanently closed.`);
  };

  // Student enters 4-digit PIN to join lobby
  const handleConfirmJoinPin = () => {
    if (!targetJoinQuiz) return;

    let currentQuiz = targetJoinQuiz;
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

    const existing = currentQuiz.joinedStudents || [];
    const alreadyIn = existing.some(
      (s) => s.studentId === sId || s.studentEmail?.toLowerCase() === sEmail.toLowerCase()
    );
    const updatedJoined = alreadyIn ? existing : [...existing, newJoined];

    const updatedQuizzes = quizzes.map((q) => {
      if (q.id === currentQuiz.id) {
        return {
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
  // AUTO AI EVALUATION AFTER STUDENT SUBMITS (10-20 second evaluation loader)
  // --------------------------------------------------------------------------
  const triggerAutoAiEvaluation = async (submission: StudentSubmission, quiz: QuizItem) => {
    setIsAutoEvaluating(true);
    await new Promise((r) => setTimeout(r, 12000 + Math.random() * 8000));
    try {
      const response = await fetch("/api/ai/evaluate-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quizTitle: quiz.title,
          topic: quiz.topic,
          evaluationRequirements: quiz.evaluationRequirements,
          questions: quiz.questions.map((q) => ({
            questionNumber: q.questionNumber,
            prompt: q.prompt,
            language: q.language,
            maxMarks: q.maxMarks,
          })),
          studentSubmissions: [{
            studentId: submission.studentId,
            studentName: submission.studentName,
            answers: submission.answers,
          }],
        }),
      });
      const data = await response.json();
      if (data.success && Array.isArray(data.evaluations) && data.evaluations.length > 0) {
        const evalItem = data.evaluations[0];
        const marks: number[] = evalItem?.questionEvaluations?.map((qe: any) => Number(qe.awardedMarks) || 0) || [];
        const totalScore: number = evalItem?.totalScore ?? marks.reduce((a: number, b: number) => a + b, 0);
        const maxScore: number = evalItem?.maxScore ?? quiz.questions.reduce((a, q) => a + q.maxMarks, 0);
        const evaluatedSubmission: StudentSubmission = {
          ...submission,
          evaluation: {
            marks,
            totalScore,
            maxScore,
            generalFeedback: evalItem?.generalFeedback || "Evaluated by AI engine.",
            questionEvaluations: evalItem?.questionEvaluations || [],
            evaluatedAt: new Date().toLocaleTimeString(),
            source: (data.source || "ai") as "ai" | "fallback",
          },
        };
        setSubmittedQuizResult(evaluatedSubmission);
        setQuizzes((prevQuizzes) => {
          const updatedQuizzes = prevQuizzes.map((q) => {
            if (q.id === quiz.id) {
              const filtered = q.submissions.filter((s) => s.studentId !== submission.studentId);
              return { ...q, submissions: [evaluatedSubmission, ...filtered] };
            }
            return q;
          });
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedQuizzes)); } catch {}
          return updatedQuizzes;
        });
      }
    } catch (err) {
      console.warn("Auto AI evaluation failed:", err);
    } finally {
      setIsAutoEvaluating(false);
    }
  };

  // --------------------------------------------------------------------------
  // AUTO FINISH WHEN TIME EXPIRES OR MANUAL SUBMIT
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

  const processQuizSubmission = (isAuto: boolean) => {
    setQuizTimerActive(false);
    setStudentSubmitted(true);

    if (!activeQuiz) return;

    const formattedAnswers: StudentQuizAnswer[] = activeQuiz.questions.map((q) => ({
      questionNumber: q.questionNumber,
      code: studentAnswers[q.questionNumber] || "// No code submitted",
    }));

    const newSubmission: StudentSubmission = {
      studentId: customStudentId || "TG/2004/2004",
      studentName: customStudentName || "Enrolled Student",
      studentEmail: `${(customStudentId || "student").replace(/[^a-zA-Z0-9]/g, "").toLowerCase()}@university.edu`,
      submittedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      autoSubmitted: isAuto,
      timeSpentSeconds: activeQuiz.durationMinutes * 60 - timerSecondsLeft,
      answers: formattedAnswers,
    };

    // Update submissions inside quiz
    const updatedQuizzes = quizzes.map((q) => {
      if (q.id === activeQuiz.id) {
        const filtered = q.submissions.filter((s) => s.studentId !== newSubmission.studentId);
        return {
          ...q,
          submissions: [newSubmission, ...filtered],
        };
      }
      return q;
    });

    persistQuizzes(updatedQuizzes);
    setSubmittedQuizResult(newSubmission);
    // Auto-trigger AI evaluation immediately after student submits
    triggerAutoAiEvaluation(newSubmission, activeQuiz);

    if (isAuto) {
      setToastMessage("Time is finished! Your quiz code answers were automatically submitted.");
    } else {
      setToastMessage("Quiz successfully submitted before deadline!");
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
  const handlePublishQuiz = () => {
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
    };

    const updated = [newQuiz, ...quizzes];
    persistQuizzes(updated);
    setActiveQuizId(newQuiz.id);
    setView("detail");
    setToastMessage(`Quiz "${newQuiz.title}" published! 4-Digit Code: ${randomCode}. Waiting for Batch ${formBatch} students to join.`);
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
      doc.text(`Evaluation Guidelines: ${quiz.evaluationRequirements.slice(0, 95)}...`, 14, y);
      y += 6;
      doc.text(`Duration: ${quiz.durationMinutes} mins | Total Questions: ${quiz.questions.length}`, 14, y);
      y += 12;

      doc.setTextColor(0);
      doc.setFontSize(10);
      quiz.submissions.forEach((sub, sIdx) => {
        if (y > 270) {
          doc.addPage();
          y = 20;
        }

        const marksStr = sub.evaluation?.marks.map((m, i) => `Q${i + 1}: ${m}/5`).join("  ") || "Pending";
        const total = sub.evaluation?.totalScore ?? 0;
        const maxScore = sub.evaluation?.maxScore ?? quiz.questions.length * 5;

        doc.setFont("courier", "bold");
        doc.text(`${sub.studentId.padEnd(16)} ${sub.studentName.padEnd(20)} [${marksStr}] Total: ${total}/${maxScore}`, 14, y);
        y += 5;

        if (sub.evaluation?.generalFeedback) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8.5);
          doc.text(`Feedback: ${sub.evaluation.generalFeedback}`, 14, y);
          y += 8;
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
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              Publish coding quizzes, take timed assessments, and grade submissions automatically with AI.
            </p>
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

        {/* Batch Status Bar: Lecturer Filter vs Student Active Batch Notice */}
        {isLecturerOrAdmin ? (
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
                                setTargetJoinQuiz(quiz);
                                setJoinPinInput("");
                                setJoinPinError("");
                                setShowJoinModal(true);
                              }}
                              variant="primary"
                              size="sm"
                              className="w-full justify-center text-xs"
                              icon={<KeyRound className="w-3.5 h-3.5" />}
                            >
                              Join Quiz (Enter 4-Digit PIN)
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
                            <div className="w-full py-2 px-3 rounded-[10px] bg-red-500/10 border border-red-500/30 text-red-400 text-xs text-center flex items-center justify-center gap-1.5 font-medium">
                              <Lock className="w-3.5 h-3.5" />
                              <span>Joining Closed (Quiz Live)</span>
                            </div>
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
                2. Lecturer Evaluation Requirements (AI Grading Rules)
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Tell AI how to grade each student code submission. AI evaluates every student according to your exact rules.
              </p>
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
          <div className="p-3 bg-muted rounded-[10px] border border-border text-[11px] text-muted-foreground flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-accent shrink-0" />
            <span>
              <strong>How it works:</strong> AI reads this criteria, evaluates each student&apos;s code per question, awards marks according to your rules, and automatically generates reference model answers.
            </span>
          </div>
        </div>

        {/* Step 3: Upload Questions PDF & AI Alignment */}
        <div className="bg-card p-6 rounded-[16px] border border-border space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-accent" />
                3. Upload Questions PDF & AI Alignment
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Upload your exam paper or quiz PDF. AI scans the document and automatically aligns all coding questions in sequential order for students.
              </p>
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
                    <p className="text-[11px] text-muted-foreground">
                      AI will read all questions, sort them in order, and generate {formLanguage.toUpperCase()} starter templates.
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

    const currentQuestion = activeQuiz.questions[activeQuestionIdx] || activeQuiz.questions[0];
    const totalQuestions = activeQuiz.questions.length;
    const isLastQuestion = activeQuestionIdx === totalQuestions - 1;

    // After submission view
    if (studentSubmitted && submittedQuizResult) {
      const evaluation = submittedQuizResult.evaluation;

      // ── AI EVALUATING LOADER (10-20 seconds while Gemini grades the code) ──
      if (isAutoEvaluating) {
        return (
          <div className="max-w-lg mx-auto space-y-8 my-16 text-center animate-in fade-in-50">
            <div className="relative w-24 h-24 mx-auto">
              <div className="absolute inset-0 rounded-full border-4 border-accent/20 animate-spin border-t-accent" />
              <div className="absolute inset-4 rounded-full bg-accent-soft border border-accent-border flex items-center justify-center">
                <span className="text-accent text-sm font-bold font-mono">AI</span>
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-extrabold text-foreground">Evaluating Your Code...</h2>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                Gemini AI is reading your submission against the lecturer&apos;s evaluation criteria and calculating your marks. Please wait.
              </p>
            </div>
            <div className="space-y-3 text-left max-w-xs mx-auto">
              {["Reading submitted code...", "Matching against lecturer criteria...", "Calculating marks per question...", "Generating feedback summary..."].map((step, i) => (
                <div key={i} className="flex items-center gap-3 text-xs">
                  <div className="w-4 h-4 rounded-full border-2 border-accent/30 border-t-accent animate-spin shrink-0" style={{ animationDelay: `${i * 0.4}s` }} />
                  <span className="text-muted-foreground">{step}</span>
                </div>
              ))}
            </div>
          </div>
        );
      }

      return (
        <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in-50">
          {/* Header Banner */}
          <div className="bg-card p-6 rounded-[16px] border border-border text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-accent-soft border border-accent-border text-accent flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-foreground">
              {autoSubmittedNotice ? "Time Finished — Auto Submitted!" : "Quiz Submitted Successfully!"}
            </h2>
            <p className="text-xs text-muted-foreground">Your AI evaluation results are ready below.</p>
          </div>

          {evaluation ? (
            <div className="space-y-5">
              {/* Score tiles */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-card p-5 rounded-[16px] border border-border text-center">
                  <span className="text-xs text-muted-foreground block font-medium mb-1">Your Score</span>
                  <span className="text-4xl font-extrabold text-accent font-mono">{evaluation.totalScore} / {evaluation.maxScore}</span>
                </div>
                <div className="bg-card p-5 rounded-[16px] border border-border text-center">
                  <span className="text-xs text-muted-foreground block font-medium mb-1">Percentage</span>
                  <span className="text-4xl font-extrabold text-foreground font-mono">{Math.round((evaluation.totalScore / (evaluation.maxScore || 1)) * 100)}%</span>
                </div>
              </div>

              {/* Per-question breakdown */}
              <div className="bg-card p-6 rounded-[16px] border border-border space-y-4">
                <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                  <Award className="w-4 h-4 text-accent" /> Question Breakdown &amp; AI Feedback
                </h3>
                <div className="space-y-3">
                  {evaluation.questionEvaluations.map((qe) => (
                    <div key={qe.questionNumber} className="p-4 rounded-xl bg-muted/60 border border-border space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-foreground">Question {qe.questionNumber}</span>
                        <span className={`font-mono font-bold px-2.5 py-0.5 rounded-full border text-xs ${qe.awardedMarks >= qe.maxMarks * 0.7 ? "bg-accent-soft text-accent border-accent-border" : "bg-danger-soft text-danger border-danger/30"}`}>
                          {qe.awardedMarks} / {qe.maxMarks} Marks
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground bg-card p-3 rounded-[8px] border border-border">
                        <strong className="text-foreground">AI Feedback: </strong>{qe.remarks}
                      </div>
                      {qe.modelAnswer && (
                        <div className="space-y-1 text-xs">
                          <span className="font-semibold text-accent flex items-center gap-1.5">
                            <Lightbulb className="w-3.5 h-3.5" /> Reference Answer:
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
              <h3 className="text-base font-bold text-foreground">Evaluation Pending</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">Your submission has been recorded. AI evaluation will appear here shortly.</p>
            </div>
          )}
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
    const evaluatedCount = activeQuiz.submissions.filter((s) => s.evaluation).length;
    const isEvaluated = evaluatedCount > 0;
    const maxPossible = activeQuiz.questions.reduce((a, q) => a + q.maxMarks, 0);

    // ── WAITING LOBBY: show ONLY 4-digit code + joined count + Start button ─
    if (activeQuiz.status === "waiting") {
      return (
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <button onClick={() => setView("list")} className="hover:text-accent">Quizzes</button>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-foreground font-medium">{activeQuiz.title}</span>
          </div>

          <div className="bg-card border-2 border-accent/40 rounded-[20px] p-8 space-y-10 shadow-xl relative overflow-hidden max-w-2xl mx-auto text-center">
            <div className="absolute top-0 right-0 w-64 h-64 bg-accent/5 rounded-full blur-3xl pointer-events-none" />

            <div className="space-y-2">
              <div className="flex items-center justify-center gap-2 mb-3">
                <span className="flex h-2.5 w-2.5 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-accent"></span>
                </span>
                <span className="text-xs font-mono font-bold text-accent uppercase tracking-wider">Lobby Active</span>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border">Batch {activeQuiz.batch}</span>
              </div>
              <h1 className="text-2xl font-extrabold text-foreground">{activeQuiz.title}</h1>
              <p className="text-xs text-muted-foreground">Share the 4-digit code with Batch {activeQuiz.batch} students to let them join.</p>
            </div>

            {/* 4-digit code display */}
            <div className="flex flex-col items-center space-y-4">
              <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-accent" /> 4-Digit Access Code
              </span>
              <div className="flex items-center gap-3">
                {(activeQuiz.joinCode || "0000").split("").map((digit, i) => (
                  <div
                    key={i}
                    className="w-16 h-20 rounded-[14px] bg-accent/10 border-2 border-accent text-accent font-mono font-black text-4xl flex items-center justify-center shadow-inner"
                  >
                    {digit}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => { navigator.clipboard.writeText(activeQuiz.joinCode || ""); setToastMessage(`Copied: ${activeQuiz.joinCode}`); }}
                className="text-xs text-accent hover:underline flex items-center gap-1 font-mono cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Copy PIN
              </button>
            </div>

            {/* Joined student count — live updates via polling */}
            <div className="flex flex-col items-center space-y-1">
              <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider flex items-center gap-1.5">
                <Users className="w-4 h-4 text-accent" /> Students Joined
              </span>
              <span className="text-7xl font-extrabold text-foreground font-mono leading-none">
                {activeQuiz.joinedStudents?.length || 0}
              </span>
              <span className="text-xs text-muted-foreground">waiting in the lobby</span>
            </div>

            {/* Start button — only action available */}
            <Button
              onClick={handleStartQuizByLecturer}
              variant="primary"
              size="lg"
              className="bg-emerald-500 hover:bg-emerald-600 text-black font-bold shadow-md shadow-emerald-500/20 px-10"
              icon={<Play className="w-5 h-5 fill-current" />}
            >
              Start Quiz ({activeQuiz.joinedStudents?.length || 0} Joined)
            </Button>
          </div>
        </div>
      );
    }

    // ── LIVE / FINISHED: show marks table + Download PDF ────────────────────
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
              <button onClick={() => setView("list")} className="hover:text-accent">Quizzes</button>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-foreground font-medium">{activeQuiz.title}</span>
            </div>
            <h1 className="text-2xl font-bold text-foreground">{activeQuiz.title}</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {activeQuiz.courseCode} · Batch {activeQuiz.batch} · {activeQuiz.durationMinutes} min · {totalSubmissions} submission{totalSubmissions !== 1 ? "s" : ""}
              {activeQuiz.status === "live" && <span className="ml-2 text-emerald-400 font-semibold">● Live</span>}
              {activeQuiz.status === "finished" && <span className="ml-2 text-accent font-semibold">● Concluded</span>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => setView("list")} variant="outline" size="sm">← Back</Button>
            {isEvaluated && (
              <Button onClick={() => handleExportPdf(activeQuiz)} variant="primary" size="sm" icon={<Download className="w-3.5 h-3.5" />}>
                Download PDF
              </Button>
            )}
          </div>
        </div>

        {/* Evaluation Requirements */}
        <div className="bg-card p-4 rounded-[14px] border border-border">
          <span className="text-xs font-bold text-accent uppercase tracking-wider block mb-1">Evaluation Criteria (Active in AI)</span>
          <p className="text-xs text-foreground italic">&ldquo;{activeQuiz.evaluationRequirements}&rdquo;</p>
        </div>

        {/* Evaluate button if not yet evaluated and there are submissions */}
        {!isEvaluated && totalSubmissions > 0 && (
          <div className="flex items-center justify-between p-4 bg-card rounded-[14px] border border-border">
            <div>
              <p className="text-sm font-bold text-foreground">{totalSubmissions} submission{totalSubmissions !== 1 ? "s" : ""} pending evaluation</p>
              <p className="text-xs text-muted-foreground mt-0.5">Click to run AI evaluation against the lecturer criteria above.</p>
            </div>
            <Button
              onClick={() => handleRunAIEvaluationInTerminal(activeQuiz.id)}
              disabled={isTerminalRunning || isLoading}
              variant="primary"
              size="md"
            >
              {isTerminalRunning || isLoading ? "Evaluating..." : "Run AI Evaluation"}
            </Button>
          </div>
        )}

        {/* Marks Table */}
        <div className="bg-card rounded-[16px] border border-border overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-foreground">Student Marks</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {totalSubmissions} submission{totalSubmissions !== 1 ? "s" : ""} · {evaluatedCount} graded by AI · Max: {maxPossible} marks
              </p>
            </div>
            {isEvaluated && (
              <Button onClick={() => handleExportPdf(activeQuiz)} variant="outline" size="sm" icon={<Download className="w-3.5 h-3.5" />}>
                Download PDF
              </Button>
            )}
          </div>

          {totalSubmissions === 0 ? (
            <div className="p-10 text-center text-muted-foreground space-y-2">
              <FileQuestion className="w-8 h-8 text-muted-foreground/40 mx-auto" />
              <p className="text-xs font-medium text-foreground">No student submissions yet.</p>
              <p className="text-[11px] text-muted-foreground">Waiting for students to complete the quiz.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground bg-muted/30">
                    <th className="py-3 px-4 font-semibold">Student ID</th>
                    <th className="py-3 px-4 font-semibold">Name</th>
                    {activeQuiz.questions.map((q) => (
                      <th key={q.id} className="py-3 px-3 font-mono font-semibold text-center">
                        Q{q.questionNumber} ({q.maxMarks}m)
                      </th>
                    ))}
                    <th className="py-3 px-4 font-semibold text-center font-mono">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeQuiz.submissions.map((sub) => {
                    const evalData = sub.evaluation;
                    return (
                      <tr key={sub.studentId} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-foreground">
                          {sub.studentId}
                          {sub.autoSubmitted && <span className="block text-[10px] text-warning font-sans font-normal">(Auto-submitted)</span>}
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
                        <td className="py-3 px-4 text-center font-mono font-bold">
                          {evalData ? (
                            <span className="text-accent text-sm">{evalData.totalScore} / {maxPossible}</span>
                          ) : (
                            <span className="text-muted-foreground">Pending</span>
                          )}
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
              onClick={() => handleStartTakingQuiz(activeQuiz)}
              variant="outline"
              size="sm"
              icon={<Play className="w-3.5 h-3.5" />}
            >
              Test as Student
            </Button>
            <Button
              onClick={() => handleExportPdf(activeQuiz)}
              variant="outline"
              size="sm"
              icon={<Download className="w-3.5 h-3.5" />}
            >
              Export PDF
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
        {activeQuiz.status === "waiting" && (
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
                <p className="text-xs text-muted-foreground mt-1 max-w-xl">
                  Students enrolled in <strong>Batch {activeQuiz.batch}</strong> must enter the 4-digit code below to join this assessment. The countdown timer is paused until you click <strong>Start Quiz Now</strong>. Once started, student joining is permanently locked.
                </p>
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
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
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

              {/* Lockout Rule Notice */}
              <div className="p-5 rounded-[16px] bg-muted/60 border border-border flex flex-col justify-center space-y-2 text-xs">
                <div className="flex items-center gap-2 text-amber-400 font-semibold">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Strict Access Control</span>
                </div>
                <ul className="text-[11px] text-muted-foreground space-y-1 list-disc list-inside">
                  <li>Only Batch {activeQuiz.batch} students can view and join.</li>
                  <li>Countdown timer begins when you click Start Quiz Now.</li>
                  <li>Once live, late students cannot join.</li>
                </ul>
              </div>
            </div>

            {/* Joined Students Roster Table */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-foreground uppercase tracking-wider font-mono flex items-center gap-2">
                  <Users className="w-4 h-4 text-accent" />
                  Joined Students Roster ({activeQuiz.joinedStudents?.length || 0})
                </span>
                <span className="text-[11px] text-muted-foreground font-mono">
                  Auto-updates in real time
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
        )}

        {/* QUIZ LIVE ACTIVE BANNER */}
        {activeQuiz.status === "live" && (
          <div className="bg-card border border-emerald-500/40 rounded-[16px] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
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
                <span className="text-xs font-mono text-muted-foreground">
                  PIN: {activeQuiz.joinCode}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Active assessment session. {activeQuiz.joinedStudents?.length || 0} student(s) participating. Student joining is permanently locked.
              </p>
            </div>

            <Button
              onClick={() => {
                if (confirm("Conclude this quiz session?")) {
                  const updated = quizzes.map((q) => (q.id === activeQuiz.id ? { ...q, status: "finished" as const } : q));
                  persistQuizzes(updated);
                  setToastMessage("Quiz has been concluded.");
                }
              }}
              variant="outline"
              size="sm"
              className="text-xs border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
            >
              Conclude Quiz
            </Button>
          </div>
        )}

        {/* Evaluation Requirements Highlight Banner */}
        <div className="bg-card p-5 rounded-[16px] border border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-accent uppercase tracking-wider">
                Lecturer Evaluation Guidelines (Active in AI Engine)
              </span>
            </div>
            <p className="text-xs text-foreground font-medium italic">
              &ldquo;{activeQuiz.evaluationRequirements}&rdquo;
            </p>
          </div>

          <Button
            onClick={() => handleRunAIEvaluationInTerminal(activeQuiz.id)}
            disabled={isTerminalRunning || isLoading}
            variant="primary"
            size="md"
          >
            {isTerminalRunning || isLoading ? "Evaluating in Terminal..." : "Evaluate with AI Engine"}
          </Button>
        </div>

        {/* ============================================================== */}
        {/* LECTURER EVALUATION TERMINAL (AI Engine)                       */}
        {/* ============================================================== */}
        <div className="bg-[#09090c] border border-border rounded-[16px] overflow-hidden shadow-2xl flex flex-col">
          {/* Terminal Window Header Bar */}
          <div className="bg-[#121216] px-4 py-3 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-red-500/80 inline-block shadow-xs" />
                <span className="w-3 h-3 rounded-full bg-yellow-500/80 inline-block shadow-xs" />
                <span className="w-3 h-3 rounded-full bg-green-500/80 inline-block shadow-xs" />
              </div>
              <div className="h-4 w-px bg-border" />
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-accent" />
                <span className="text-xs font-mono font-bold text-foreground">
                  Lecturer Evaluation Terminal
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  AI Engine Online
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleTerminalCommand("clear")}
                className="px-2.5 py-1 text-[11px] font-mono rounded-[8px] bg-muted hover:bg-neutral-800 text-muted-foreground hover:text-foreground transition-colors cursor-pointer border border-border flex items-center gap-1"
                title="Clear Terminal Output"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
              <Button
                onClick={() => handleRunAIEvaluationInTerminal(activeQuiz.id)}
                disabled={isTerminalRunning || isLoading}
                variant="primary"
                size="sm"
                className="text-xs font-mono font-bold"
              >
                {isTerminalRunning ? "AI Grading..." : "▶ Run Evaluation"}
              </Button>
            </div>
          </div>

          {/* Terminal Console Output Screen */}
          <div className="p-4 font-mono text-[12px] leading-relaxed min-h-[180px] max-h-[350px] overflow-y-auto space-y-0.5 text-neutral-300 selection:bg-accent/30 bg-[#09090c]">
            {terminalLines.map((line, idx) => {
              const isPrompt = line.startsWith("$");
              const isSuccess = line.startsWith("[SUCCESS]") || line.includes("100%") || line.includes("[COMPLETE]");
              const isInfo = line.startsWith("[") && (line.includes("STUDENT") || line.includes("INFO") || line.includes("EVAL") || line.includes("STATUS"));
              const isMarks = line.includes("TOTAL MARKS:") || line.includes("Marks Awarded:") || line.includes("Class Average:") || line.includes("Total:");
              const isWarn = line.includes("[WARN]") || line.includes("[ERROR]");
              const isDivider = line.startsWith("---") || line.startsWith("===");

              let lineClass = "text-neutral-300";
              if (isPrompt) lineClass = "text-emerald-400 font-semibold";
              else if (isSuccess) lineClass = "text-emerald-400 font-bold";
              else if (isMarks) lineClass = "text-accent font-bold";
              else if (isInfo) lineClass = "text-cyan-400 font-semibold";
              else if (isWarn) lineClass = "text-amber-400 font-semibold";
              else if (isDivider) lineClass = "text-neutral-600";

              return (
                <div key={idx} className={`whitespace-pre-wrap break-all ${lineClass}`}>
                  {line}
                </div>
              );
            })}
            <div ref={terminalBottomRef} />
          </div>

          {/* Interactive Command Prompt Line & Quick Actions */}
          <div className="bg-[#101014] border-t border-border p-3 space-y-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleTerminalCommand(terminalInput);
                setTerminalInput("");
              }}
              className="flex items-center gap-2 font-mono text-xs"
            >
              <span className="text-emerald-400 font-bold shrink-0 select-none">
                lecturer@unicodetrack:~$
              </span>
              <input
                type="text"
                value={terminalInput}
                onChange={(e) => setTerminalInput(e.target.value)}
                placeholder="Type 'eval' to grade, 'criteria' for guidelines, 'help' for CLI commands..."
                disabled={isTerminalRunning}
                className="flex-1 bg-transparent text-neutral-100 placeholder:text-neutral-600 focus:outline-none text-xs font-mono"
              />
              <button
                type="submit"
                disabled={isTerminalRunning || !terminalInput.trim()}
                className="px-2.5 py-1 bg-muted hover:bg-neutral-800 disabled:opacity-40 text-neutral-300 rounded-[6px] text-[11px] font-mono border border-border transition-colors cursor-pointer"
              >
                Enter ↵
              </button>
            </form>

            {/* Quick Command Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] font-mono text-neutral-500">
              <span className="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">Quick Commands:</span>
              <button
                type="button"
                onClick={() => handleTerminalCommand("eval")}
                disabled={isTerminalRunning}
                className="px-2 py-0.5 rounded-[6px] bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 transition-colors cursor-pointer"
              >
                ▶ eval
              </button>
              <button
                type="button"
                onClick={() => handleTerminalCommand("criteria")}
                className="px-2 py-0.5 rounded-[6px] bg-muted hover:bg-neutral-800 text-neutral-300 border border-border transition-colors cursor-pointer"
              >
                criteria
              </button>
              <button
                type="button"
                onClick={() => handleTerminalCommand("status")}
                className="px-2 py-0.5 rounded-[6px] bg-muted hover:bg-neutral-800 text-neutral-300 border border-border transition-colors cursor-pointer"
              >
                status
              </button>
              <button
                type="button"
                onClick={() => handleTerminalCommand("simulate")}
                className="px-2 py-0.5 rounded-[6px] bg-muted hover:bg-neutral-800 text-neutral-300 border border-border transition-colors cursor-pointer"
              >
                + simulate submission
              </button>
              <button
                type="button"
                onClick={() => handleTerminalCommand("clear")}
                className="px-2 py-0.5 rounded-[6px] bg-muted hover:bg-neutral-800 text-neutral-400 border border-border transition-colors cursor-pointer"
              >
                clear
              </button>
            </div>
          </div>
        </div>

        {/* Submissions & Marks Table */}
        <div className="bg-card rounded-[16px] border border-border overflow-hidden shadow-2xs">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-foreground">Student Submissions & AI Marks</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {totalSubmissions} Student submissions ({evaluatedCount} graded by AI Engine)
              </p>
            </div>

            {isEvaluated && (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-accent-soft text-accent border border-accent-border">
                AI Marks Active
              </span>
            )}
          </div>

          {activeQuiz.submissions.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground space-y-2">
              <FileQuestion className="w-8 h-8 text-muted-foreground/40 mx-auto" />
              <p className="text-xs font-medium text-foreground">No student submissions recorded yet.</p>
              <p className="text-[11px] text-muted-foreground">
                Students can take this quiz from their examination workspace, or you can preview it using &ldquo;Test as Student&rdquo; above.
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
                            AI Model Answer:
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
