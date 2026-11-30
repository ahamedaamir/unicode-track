import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import os from "os";
import path from "path";

export interface QuizQuestionRecord {
  id: string;
  questionNumber: number;
  prompt: string;
  language: "c" | "python" | "java";
  maxMarks: number;
  starterCode?: string;
}

export interface JoinedStudentRecord {
  studentId: string;
  studentName: string;
  studentEmail: string;
  joinedAt: string;
}

export interface StudentQuizAnswerRecord {
  questionNumber: number;
  code: string;
}

export interface QuestionEvaluationRecord {
  questionNumber: number;
  awardedMarks: number;
  maxMarks: number;
  remarks: string;
  errorSummary?: string;
  modelAnswer?: string;
}

export interface StudentSubmissionRecord {
  studentId: string;
  studentName: string;
  studentEmail: string;
  submittedAt: string;
  autoSubmitted?: boolean;
  timeSpentSeconds?: number;
  answers: StudentQuizAnswerRecord[];
  evaluation?: {
    marks: number[];
    totalScore: number;
    maxScore: number;
    generalFeedback: string;
    questionEvaluations: QuestionEvaluationRecord[];
    evaluatedAt: string;
    source: "ai" | "fallback";
  };
}

export interface QuizRecord {
  id: string;
  title: string;
  topic: string;
  courseCode: string;
  batch: string;
  departmentId?: string;
  joinCode: string;
  evaluationRequirements: string;
  questions: QuizQuestionRecord[];
  durationMinutes: number;
  mode: "total" | "each";
  startTime: string;
  finishedAt?: string;
  status: "waiting" | "live" | "finished";
  joinedStudents: JoinedStudentRecord[];
  submissions: StudentSubmissionRecord[];
  createdAt: string;
}

const STORE_FILE = path.join(os.tmpdir(), "unicodetrack-quizzes-live-v1.json");

const globalForQuizzes = globalThis as unknown as {
  __unicodetrackQuizzes?: QuizRecord[];
};

function readQuizzesStore(): QuizRecord[] {
  if (Array.isArray(globalForQuizzes.__unicodetrackQuizzes)) {
    return globalForQuizzes.__unicodetrackQuizzes;
  }
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        globalForQuizzes.__unicodetrackQuizzes = parsed;
        return parsed;
      }
    }
  } catch {
    // Ignore disk read errors and initialize empty
  }
  globalForQuizzes.__unicodetrackQuizzes = [];
  return [];
}

function writeQuizzesStore(quizzes: QuizRecord[]): void {
  globalForQuizzes.__unicodetrackQuizzes = quizzes;
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify(quizzes, null, 2), "utf8");
  } catch {
    // Ignore disk write errors if running on read-only fs
  }
}

export async function GET() {
  const quizzes = readQuizzesStore();
  return NextResponse.json({
    success: true,
    quizzes,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action } = body;
    const quizzes = readQuizzesStore();

    if (action === "create") {
      const quiz: QuizRecord = body.quiz;
      if (!quiz || !quiz.id || !quiz.title) {
        return NextResponse.json({ success: false, error: "Invalid quiz payload." }, { status: 400 });
      }
      const normalized: QuizRecord = {
        ...quiz,
        status: quiz.status || "waiting",
        joinedStudents: Array.isArray(quiz.joinedStudents) ? quiz.joinedStudents : [],
        submissions: Array.isArray(quiz.submissions) ? quiz.submissions : [],
      };
      const updated = [normalized, ...quizzes.filter((q) => q.id !== normalized.id)];
      writeQuizzesStore(updated);
      return NextResponse.json({ success: true, quiz: normalized, quizzes: updated });
    }

    if (action === "join") {
      const { quizId, joinCode, student } = body as {
        quizId: string;
        joinCode: string;
        student: JoinedStudentRecord;
      };
      const idx = quizzes.findIndex((q) => q.id === quizId);
      if (idx === -1) {
        return NextResponse.json({ success: false, error: "Quiz not found." }, { status: 404 });
      }
      const target = quizzes[idx];
      if (target.status === "live") {
        return NextResponse.json(
          { success: false, error: "The lecturer has already started this quiz! Late joining is locked." },
          { status: 403 }
        );
      }
      if (target.status === "finished") {
        return NextResponse.json({ success: false, error: "This quiz has already finished." }, { status: 403 });
      }
      if (String(joinCode || "").trim() !== String(target.joinCode || "").trim()) {
        return NextResponse.json(
          { success: false, error: "Incorrect 4-digit code. Please verify the PIN with your lecturer." },
          { status: 400 }
        );
      }

      const existing = target.joinedStudents || [];
      const alreadyIn = existing.some(
        (s) =>
          (student.studentId && s.studentId === student.studentId) ||
          (student.studentEmail && s.studentEmail?.toLowerCase() === student.studentEmail.toLowerCase())
      );

      const updatedQuiz: QuizRecord = {
        ...target,
        joinedStudents: alreadyIn ? existing : [...existing, student],
      };
      const updated = quizzes.map((q, i) => (i === idx ? updatedQuiz : q));
      writeQuizzesStore(updated);
      return NextResponse.json({ success: true, quiz: updatedQuiz, quizzes: updated });
    }

    if (action === "start") {
      const { quizId } = body;
      const idx = quizzes.findIndex((q) => q.id === quizId);
      if (idx === -1) {
        return NextResponse.json({ success: false, error: "Quiz not found." }, { status: 404 });
      }
      const updatedQuiz: QuizRecord = {
        ...quizzes[idx],
        status: "live",
        startTime: new Date().toISOString(),
      };
      const updated = quizzes.map((q, i) => (i === idx ? updatedQuiz : q));
      writeQuizzesStore(updated);
      return NextResponse.json({ success: true, quiz: updatedQuiz, quizzes: updated });
    }

    if (action === "submit") {
      const { quizId, submission } = body as {
        quizId: string;
        submission: StudentSubmissionRecord;
      };
      const idx = quizzes.findIndex((q) => q.id === quizId);
      if (idx === -1) {
        return NextResponse.json({ success: false, error: "Quiz not found." }, { status: 404 });
      }
      const target = quizzes[idx];
      const filtered = (target.submissions || []).filter(
        (s) =>
          s.studentId !== submission.studentId &&
          s.studentEmail?.toLowerCase() !== submission.studentEmail?.toLowerCase()
      );
      const updatedQuiz: QuizRecord = {
        ...target,
        submissions: [submission, ...filtered],
      };
      const updated = quizzes.map((q, i) => (i === idx ? updatedQuiz : q));
      writeQuizzesStore(updated);
      return NextResponse.json({ success: true, quiz: updatedQuiz, quizzes: updated });
    }

    if (action === "save_evaluation") {
      const { quizId, studentId, studentEmail, evaluation } = body;
      const idx = quizzes.findIndex((q) => q.id === quizId);
      if (idx === -1) {
        return NextResponse.json({ success: false, error: "Quiz not found." }, { status: 404 });
      }
      const target = quizzes[idx];
      const updatedSubs = (target.submissions || []).map((s) => {
        if (
          s.studentId === studentId ||
          (studentEmail && s.studentEmail?.toLowerCase() === String(studentEmail).toLowerCase())
        ) {
          return { ...s, evaluation };
        }
        return s;
      });
      const updatedQuiz: QuizRecord = {
        ...target,
        submissions: updatedSubs,
      };
      const updated = quizzes.map((q, i) => (i === idx ? updatedQuiz : q));
      writeQuizzesStore(updated);
      return NextResponse.json({ success: true, quiz: updatedQuiz, quizzes: updated });
    }

    if (action === "finish") {
      const { quizId } = body;
      const idx = quizzes.findIndex((q) => q.id === quizId);
      if (idx === -1) {
        return NextResponse.json({ success: false, error: "Quiz not found." }, { status: 404 });
      }
      const target = quizzes[idx];
      const updatedQuiz: QuizRecord = {
        ...target,
        status: "finished",
        finishedAt: target.finishedAt || new Date().toISOString(),
      };
      const updated = quizzes.map((q, i) => (i === idx ? updatedQuiz : q));
      writeQuizzesStore(updated);
      return NextResponse.json({ success: true, quiz: updatedQuiz, quizzes: updated });
    }

    if (action === "delete") {
      const { quizId } = body;
      const updated = quizzes.filter((q) => q.id !== quizId);
      writeQuizzesStore(updated);
      return NextResponse.json({ success: true, quizzes: updated });
    }

    return NextResponse.json({ success: false, error: "Unsupported quiz action." }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to process quiz request.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
