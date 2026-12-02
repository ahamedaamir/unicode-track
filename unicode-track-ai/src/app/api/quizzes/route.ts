import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { saveStudentNotification } from "@/lib/notifications";

interface JoinedStudentPayload {
  studentId: string;
  studentName: string;
  studentEmail: string;
  joinedAt: string;
}

interface QuizQuestionPayload {
  id: string;
  questionNumber: number;
  prompt: string;
  language: "c" | "python" | "java";
  maxMarks: number;
  starterCode?: string;
}

interface QuizSubmissionPayload {
  studentId: string;
  studentName: string;
  studentEmail: string;
  submittedAt: string;
  autoSubmitted?: boolean;
  timeSpentSeconds?: number;
  answers: { questionNumber: number; code: string }[];
  evaluation?: any;
}

interface QuizPayload {
  id: string;
  title: string;
  topic: string;
  courseCode: string;
  batch: string;
  departmentId?: string;
  joinCode: string;
  evaluationRequirements: string;
  questions: QuizQuestionPayload[];
  durationMinutes: number;
  mode: "total" | "each";
  startTime: string;
  finishedAt?: string;
  status: "waiting" | "live" | "finished";
  joinedStudents: JoinedStudentPayload[];
  submissions: QuizSubmissionPayload[];
  createdAt: string;
  adminEmail?: string;
}

const META_FLAG = "__unicodetrack_quiz_meta";

function getSupabaseClient() {
  const admin = createAdminClient();
  if (admin) return admin;
  if (isSupabaseConfigured()) return createClient();
  return null;
}

function packEvalRequirements(quiz: Partial<QuizPayload>): string {
  return JSON.stringify({
    [META_FLAG]: true,
    requirements: quiz.evaluationRequirements || "",
    batch: quiz.batch || "1.1",
    departmentId: quiz.departmentId || "",
    joinCode: quiz.joinCode || "0000",
    joinedStudents: Array.isArray(quiz.joinedStudents) ? quiz.joinedStudents : [],
    status: quiz.status || "waiting",
    finishedAt: quiz.finishedAt || "",
    createdAt: quiz.createdAt || new Date().toISOString().split("T")[0],
  });
}

function unpackQuizRow(
  row: any,
  questions: any[] = [],
  submissions: any[] = []
): QuizPayload {
  let meta: any = null;
  let requirements = row.evaluation_requirements || "";

  if (typeof requirements === "string" && requirements.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(requirements);
      if (parsed && parsed[META_FLAG]) {
        meta = parsed;
        requirements = parsed.requirements || "";
      }
    } catch {
      // Plain text requirements
    }
  }

  const rawStatus = row.status === "upcoming" ? "waiting" : row.status;
  const durationMinutes = Number(row.duration_minutes || 15);
  const startTime = row.start_time || "";
  let status: "waiting" | "live" | "finished" =
    rawStatus === "live" || rawStatus === "finished"
      ? rawStatus
      : meta?.status === "live" || meta?.status === "finished"
      ? meta.status
      : "waiting";

  let finishedAt: string = meta?.finishedAt || "";
  if (status === "live" && startTime) {
    const startMs = new Date(startTime).getTime();
    if (!Number.isNaN(startMs)) {
      const endMs = startMs + durationMinutes * 60_000;
      if (Date.now() >= endMs) {
        status = "finished";
        finishedAt = finishedAt || new Date(endMs).toISOString();
      }
    }
  } else if (status === "finished" && !finishedAt) {
    if (startTime) {
      const startMs = new Date(startTime).getTime();
      if (!Number.isNaN(startMs)) {
        const scheduledEndMs = startMs + durationMinutes * 60_000;
        const updatedMs = row.updated_at ? new Date(row.updated_at).getTime() : NaN;
        const resolvedEndMs =
          !Number.isNaN(updatedMs) && updatedMs < scheduledEndMs ? updatedMs : scheduledEndMs;
        finishedAt = new Date(resolvedEndMs).toISOString();
      }
    }
    if (!finishedAt && row.updated_at) {
      finishedAt = String(row.updated_at);
    }
  }

  const batch = row.batch || meta?.batch || "1.1";
  const departmentId = row.department_id || meta?.departmentId || undefined;
  const joinCode = row.join_code || meta?.joinCode || "0000";
  const joinedStudents: JoinedStudentPayload[] = Array.isArray(row.joined_students)
    ? row.joined_students
    : Array.isArray(meta?.joinedStudents)
    ? meta.joinedStudents
    : [];

  const formattedQuestions: QuizQuestionPayload[] = questions
    .sort((a, b) => Number(a.question_number) - Number(b.question_number))
    .map((q) => ({
      id: q.id,
      questionNumber: Number(q.question_number),
      prompt: q.prompt || "",
      language: (q.language || "c") as "c" | "python" | "java",
      maxMarks: Number(q.max_marks || 10),
      starterCode: q.starter_code || "",
    }));

  const formattedSubmissions: QuizSubmissionPayload[] = submissions.map((s) => ({
    studentId: s.student_id,
    studentName: s.student_name,
    studentEmail: s.student_email,
    submittedAt: s.submitted_at
      ? new Date(s.submitted_at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      : "",
    autoSubmitted: Boolean(s.auto_submitted),
    timeSpentSeconds: Number(s.time_spent_seconds || 0),
    answers: Array.isArray(s.answers) ? s.answers : [],
    evaluation: s.evaluation || undefined,
  }));

  return {
    id: row.id,
    title: row.title,
    topic: row.topic || row.title,
    courseCode: row.course_code || "",
    batch,
    departmentId,
    joinCode,
    evaluationRequirements: requirements,
    questions: formattedQuestions,
    durationMinutes,
    mode: (row.mode || "total") as "total" | "each",
    startTime,
    finishedAt: finishedAt || undefined,
    status,
    joinedStudents,
    submissions: formattedSubmissions,
    createdAt:
      meta?.createdAt ||
      (row.created_at ? String(row.created_at).split("T")[0] : new Date().toISOString().split("T")[0]),
    adminEmail: row.admin_email || undefined,
  };
}

function isSchemaFallbackError(error: any): boolean {
  if (!error) return false;
  const msg = String(error.message || "").toLowerCase();
  const code = String(error.code || "");
  return (
    code === "42703" ||
    code === "PGRST204" ||
    code === "23514" ||
    msg.includes("column") ||
    msg.includes("schema cache") ||
    msg.includes("check constraint") ||
    msg.includes("quizzes_status_check")
  );
}

async function upsertQuizRow(supabase: any, quiz: QuizPayload) {
  const fullPayload = {
    id: quiz.id,
    title: quiz.title,
    topic: quiz.topic || quiz.title,
    course_code: quiz.courseCode || "",
    batch: quiz.batch || "1.1",
    department_id: quiz.departmentId || null,
    join_code: quiz.joinCode || "0000",
    joined_students: Array.isArray(quiz.joinedStudents) ? quiz.joinedStudents : [],
    evaluation_requirements: quiz.evaluationRequirements || "",
    duration_minutes: Number(quiz.durationMinutes || 15),
    mode: quiz.mode || "total",
    start_time: quiz.startTime ? new Date(quiz.startTime).toISOString() : null,
    status: quiz.status || "waiting",
    admin_email: quiz.adminEmail ? quiz.adminEmail.trim().toLowerCase() : null,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase.from("quizzes").upsert(fullPayload, { onConflict: "id" });

  if (error && isSchemaFallbackError(error)) {
    const corePayload = {
      id: quiz.id,
      title: quiz.title,
      topic: quiz.topic || quiz.title,
      course_code: quiz.courseCode || "",
      evaluation_requirements: packEvalRequirements(quiz),
      duration_minutes: Number(quiz.durationMinutes || 15),
      mode: quiz.mode || "total",
      start_time: quiz.startTime ? new Date(quiz.startTime).toISOString() : null,
      status: quiz.status === "waiting" ? "upcoming" : quiz.status || "upcoming",
      admin_email: quiz.adminEmail ? quiz.adminEmail.trim().toLowerCase() : null,
      updated_at: new Date().toISOString(),
    };
    const fallbackRes = await supabase.from("quizzes").upsert(corePayload, { onConflict: "id" });
    return fallbackRes.error;
  }

  return error;
}

async function fetchHydratedQuizById(supabase: any, quizId: string): Promise<QuizPayload | null> {
  const [{ data: quizRow, error }, { data: qRows }, { data: sRows }] = await Promise.all([
    supabase.from("quizzes").select("*").eq("id", quizId).maybeSingle(),
    supabase.from("quiz_questions").select("*").eq("quiz_id", quizId),
    supabase.from("quiz_submissions").select("*").eq("quiz_id", quizId).order("created_at", { ascending: false }),
  ]);

  if (error || !quizRow) return null;
  return unpackQuizRow(quizRow, qRows || [], sRows || []);
}

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: false,
        quizzes: [],
      });
    }

    const { searchParams } = new URL(req.url);
    const adminEmail = searchParams.get("adminEmail")?.trim().toLowerCase();

    const { data: quizRows, error } = await supabase
      .from("quizzes")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message || "Failed to load quizzes." },
        { status: 500 }
      );
    }

    const filteredRows = (quizRows || []).filter((row: any) => {
      if (!adminEmail) return true;
      const rowAdmin = (row.admin_email || "").trim().toLowerCase();
      return !rowAdmin || rowAdmin === adminEmail;
    });

    const quizIds = filteredRows.map((r: any) => r.id);
    if (quizIds.length === 0) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: true,
        quizzes: [],
      });
    }

    const [{ data: questionRows }, { data: submissionRows }] = await Promise.all([
      supabase.from("quiz_questions").select("*").in("quiz_id", quizIds),
      supabase.from("quiz_submissions").select("*").in("quiz_id", quizIds).order("created_at", { ascending: false }),
    ]);

    const questionsByQuiz = new Map<string, any[]>();
    for (const q of questionRows || []) {
      const list = questionsByQuiz.get(q.quiz_id) || [];
      list.push(q);
      questionsByQuiz.set(q.quiz_id, list);
    }

    const submissionsByQuiz = new Map<string, any[]>();
    for (const s of submissionRows || []) {
      const list = submissionsByQuiz.get(s.quiz_id) || [];
      list.push(s);
      submissionsByQuiz.set(s.quiz_id, list);
    }

    const quizzes = filteredRows.map((row: any) =>
      unpackQuizRow(
        row,
        questionsByQuiz.get(row.id) || [],
        submissionsByQuiz.get(row.id) || []
      )
    );

    return NextResponse.json({
      success: true,
      supabaseConfigured: true,
      quizzes,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Server error loading quizzes." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const quiz: QuizPayload = body?.quiz;

    if (!quiz || !quiz.id || !quiz.title) {
      return NextResponse.json(
        { success: false, error: "Quiz ID and title are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: false,
        quiz,
      });
    }

    const quizError = await upsertQuizRow(supabase, quiz);
    if (quizError) {
      return NextResponse.json(
        { success: false, error: quizError.message || "Failed to save quiz." },
        { status: 500 }
      );
    }

    if (Array.isArray(quiz.questions) && quiz.questions.length > 0) {
      await supabase.from("quiz_questions").delete().eq("quiz_id", quiz.id);
      const qRows = quiz.questions.map((q, idx) => ({
        id: q.id || `${quiz.id}-q-${idx + 1}`,
        quiz_id: quiz.id,
        question_number: Number(q.questionNumber || idx + 1),
        prompt: q.prompt || "",
        language: (q.language || "c") as "c" | "python" | "java",
        max_marks: Number(q.maxMarks || 10),
        starter_code: q.starterCode || "",
      }));

      const { error: qErr } = await supabase.from("quiz_questions").insert(qRows);
      if (qErr) {
        return NextResponse.json(
          { success: false, error: qErr.message || "Failed to save quiz questions." },
          { status: 500 }
        );
      }
    }

    const hydrated = await fetchHydratedQuizById(supabase, quiz.id);

    await saveStudentNotification(supabase, {
      category: "quiz",
      itemId: quiz.id,
      title: `New Quiz: ${quiz.title}`,
      message: `${quiz.courseCode || "Course"} quiz for Batch ${quiz.batch || "1.1"} is now open to join (${quiz.durationMinutes} mins).`,
      courseCode: quiz.courseCode,
      departmentId: quiz.departmentId,
      batch: quiz.batch || "1.1",
      targetUrl: "/dashboard/quizzes",
      createdBy: "Lecturer",
      adminEmail: quiz.adminEmail,
    });

    return NextResponse.json({
      success: true,
      supabaseConfigured: true,
      quiz: hydrated || quiz,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Server error creating quiz." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, quizId } = body || {};

    if (!action || !quizId) {
      return NextResponse.json(
        { success: false, error: "Action and quizId are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({
        success: true,
        supabaseConfigured: false,
      });
    }

    const existing = await fetchHydratedQuizById(supabase, quizId);
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Quiz not found." },
        { status: 404 }
      );
    }

    if (action === "join_lobby") {
      const { student, pin, studentBatch, studentDepartmentId } = body;

      if (existing.batch && studentBatch && existing.batch !== studentBatch) {
        return NextResponse.json(
          {
            success: false,
            error: `Access restricted. This quiz is exclusively scheduled for Batch ${existing.batch}. Your enrolled batch is Batch ${studentBatch}.`,
          },
          { status: 403 }
        );
      }

      if (
        existing.departmentId &&
        studentDepartmentId &&
        existing.departmentId !== studentDepartmentId
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Access restricted. This quiz is scheduled for another academic department.",
          },
          { status: 403 }
        );
      }

      if (existing.status === "live") {
        return NextResponse.json(
          {
            success: false,
            error: "Can't join — this quiz has already started.",
          },
          { status: 400 }
        );
      }

      if (existing.status === "finished") {
        return NextResponse.json(
          { success: false, error: "This quiz has already finished." },
          { status: 400 }
        );
      }

      const alreadySubmitted = (existing.submissions || []).some(
        (s) =>
          (student?.studentEmail &&
            s.studentEmail?.toLowerCase() === String(student.studentEmail).trim().toLowerCase()) ||
          (student?.studentId && s.studentId === student.studentId)
      );
      if (alreadySubmitted) {
        return NextResponse.json(
          {
            success: false,
            error: "You have already submitted this quiz and cannot join again.",
          },
          { status: 400 }
        );
      }

      if (String(pin || "").trim() !== String(existing.joinCode || "").trim()) {
        return NextResponse.json(
          {
            success: false,
            error: "Incorrect 4-digit code. Please verify the PIN with your lecturer.",
          },
          { status: 400 }
        );
      }

      const joined = existing.joinedStudents || [];
      const alreadyIn = joined.some(
        (s) =>
          s.studentId === student?.studentId ||
          s.studentEmail?.toLowerCase() === student?.studentEmail?.toLowerCase()
      );
      const updatedJoined = alreadyIn ? joined : [...joined, student];

      const updatedQuiz: QuizPayload = {
        ...existing,
        joinedStudents: updatedJoined,
      };
      const err = await upsertQuizRow(supabase, updatedQuiz);
      if (err) {
        return NextResponse.json(
          { success: false, error: err.message || "Failed to join lobby." },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        supabaseConfigured: true,
        quiz: updatedQuiz,
      });
    }

    if (action === "start_quiz") {
      const updatedQuiz: QuizPayload = {
        ...existing,
        status: "live",
        startTime: new Date().toISOString(),
      };
      const err = await upsertQuizRow(supabase, updatedQuiz);
      if (err) {
        return NextResponse.json(
          { success: false, error: err.message || "Failed to start quiz." },
          { status: 500 }
        );
      }
      return NextResponse.json({
        success: true,
        supabaseConfigured: true,
        quiz: updatedQuiz,
      });
    }

    if (action === "finish_quiz") {
      const updatedQuiz: QuizPayload = {
        ...existing,
        status: "finished",
        finishedAt: existing.finishedAt || new Date().toISOString(),
      };
      const err = await upsertQuizRow(supabase, updatedQuiz);
      if (err) {
        return NextResponse.json(
          { success: false, error: err.message || "Failed to finish quiz." },
          { status: 500 }
        );
      }
      return NextResponse.json({
        success: true,
        supabaseConfigured: true,
        quiz: updatedQuiz,
      });
    }

    if (action === "submit_answers") {
      const sub: QuizSubmissionPayload = body.submission;
      if (!sub || !sub.studentEmail) {
        return NextResponse.json(
          { success: false, error: "Submission details are required." },
          { status: 400 }
        );
      }

      const normalizedEmail = sub.studentEmail.trim().toLowerCase();
      const alreadySubmitted = (existing.submissions || []).some(
        (s) => s.studentEmail?.trim().toLowerCase() === normalizedEmail
      );
      if (alreadySubmitted) {
        return NextResponse.json(
          { success: false, error: "Quiz already submitted. Re-submission is not allowed." },
          { status: 400 }
        );
      }
      const subRow = {
        id: `sub-${quizId}-${normalizedEmail.replace(/[^a-z0-9]/g, "_")}`,
        quiz_id: quizId,
        student_id: sub.studentId,
        student_name: sub.studentName,
        student_email: normalizedEmail,
        submitted_at: new Date().toISOString(),
        auto_submitted: Boolean(sub.autoSubmitted),
        time_spent_seconds: Number(sub.timeSpentSeconds || 0),
        answers: sub.answers || [],
        evaluation: sub.evaluation || null,
        total_score: sub.evaluation?.totalScore ?? null,
        max_score: sub.evaluation?.maxScore ?? null,
        evaluated_at: sub.evaluation ? new Date().toISOString() : null,
      };

      const { error: subErr } = await supabase
        .from("quiz_submissions")
        .upsert(subRow, { onConflict: "quiz_id,student_email" });

      if (subErr) {
        return NextResponse.json(
          { success: false, error: subErr.message || "Failed to save submission." },
          { status: 500 }
        );
      }

      const hydrated = await fetchHydratedQuizById(supabase, quizId);
      return NextResponse.json({
        success: true,
        supabaseConfigured: true,
        quiz: hydrated,
      });
    }

    if (action === "save_evaluations") {
      const submissions: QuizSubmissionPayload[] = Array.isArray(body.submissions)
        ? body.submissions
        : [];
      const nextStatus: "waiting" | "live" | "finished" = body.status || "finished";

      for (const sub of submissions) {
        const normalizedEmail = (sub.studentEmail || sub.studentId || "student")
          .trim()
          .toLowerCase();
        await supabase.from("quiz_submissions").upsert(
          {
            id: `sub-${quizId}-${normalizedEmail.replace(/[^a-z0-9]/g, "_")}`,
            quiz_id: quizId,
            student_id: sub.studentId,
            student_name: sub.studentName,
            student_email: normalizedEmail,
            submitted_at: new Date().toISOString(),
            auto_submitted: Boolean(sub.autoSubmitted),
            time_spent_seconds: Number(sub.timeSpentSeconds || 0),
            answers: sub.answers || [],
            evaluation: sub.evaluation || null,
            total_score: sub.evaluation?.totalScore ?? null,
            max_score: sub.evaluation?.maxScore ?? null,
            evaluated_at: sub.evaluation ? new Date().toISOString() : null,
          },
          { onConflict: "quiz_id,student_email" }
        );
      }

      const updatedQuiz: QuizPayload = {
        ...existing,
        status: nextStatus,
      };
      await upsertQuizRow(supabase, updatedQuiz);
      const hydrated = await fetchHydratedQuizById(supabase, quizId);

      return NextResponse.json({
        success: true,
        supabaseConfigured: true,
        quiz: hydrated || updatedQuiz,
      });
    }

    return NextResponse.json(
      { success: false, error: `Unsupported action: ${action}` },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Server error updating quiz." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const quizId = searchParams.get("id");

    if (!quizId) {
      return NextResponse.json(
        { success: false, error: "Quiz id is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ success: true, supabaseConfigured: false });
    }

    const { error } = await supabase.from("quizzes").delete().eq("id", quizId);
    if (error) {
      return NextResponse.json(
        { success: false, error: error.message || "Failed to delete quiz." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, supabaseConfigured: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Server error deleting quiz." },
      { status: 500 }
    );
  }
}
