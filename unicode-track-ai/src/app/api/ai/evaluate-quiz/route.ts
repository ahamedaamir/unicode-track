import { NextRequest, NextResponse } from "next/server";
import {
  callLiveGeminiJson,
  FAST_GEMINI_MODELS,
  getGeminiApiKey,
} from "@/services/ai/gemini-client";

interface QuizQuestionItem {
  questionNumber: number;
  prompt: string;
  language?: string;
  maxMarks: number;
}

interface StudentAnswerItem {
  questionNumber: number;
  code: string;
}

interface StudentSubmissionItem {
  studentId: string;
  studentName: string;
  answers: StudentAnswerItem[];
}

interface EvaluateQuizPayload {
  quizTitle: string;
  topic: string;
  evaluationRequirements?: string;
  questions: QuizQuestionItem[];
  studentSubmissions: StudentSubmissionItem[];
}

const QUIZ_EVAL_SYSTEM_INSTRUCTION = `You are a university computer science professor and automated grading agent.
Strict rules:
1. Strictly follow the Lecturer Evaluation Requirements. If the lecturer asks for lenient pattern/logic grading without strict console output matching, award marks for correct algorithms and structure. If strict correctness is expected, deduct fairly for syntax bugs, logic flaws, or missing edge cases.
2. Grade ONLY the actual submitted code. Empty or boilerplate-only submissions with no solution logic receive 0 marks.
3. Award marks strictly between 0 and maxMarks for each question.
4. Respond ONLY with valid JSON matching the requested schema.`;

function stripFences(text: string): string {
  return text
    .trim()
    .replace(/^```[a-zA-Z0-9_+-]*\r?\n/, "")
    .replace(/\r?\n```$/, "")
    .trim();
}

function clampMarks(val: unknown, maxMarks: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(maxMarks, Math.round(num * 10) / 10));
}

async function generateReferenceModelAnswers(params: {
  quizTitle: string;
  topic: string;
  questions: QuizQuestionItem[];
}): Promise<{ answers: Map<number, string>; model: string }> {
  const prompt = `Generate a clean, complete, optimal reference solution ("modelAnswer") for each programming quiz question below.

Quiz Title: "${params.quizTitle}"
Topic: "${params.topic}"

QUESTIONS:
${params.questions
  .map(
    (q) =>
      `Q${q.questionNumber} (Language: ${q.language || "C"}):\n${q.prompt}`
  )
  .join("\n\n")}

Return STRICT JSON:
{
  "modelAnswers": [
    {
      "questionNumber": 1,
      "modelAnswer": "Complete runnable code solution without markdown fences"
    }
  ]
}`;

  const { data, model } = await callLiveGeminiJson<{
    modelAnswers?: Array<{ questionNumber?: number; modelAnswer?: string }>;
  }>({
    contents: prompt,
    systemInstruction:
      "You are a computer science professor writing clean, optimal reference code solutions. Return only valid JSON.",
    models: FAST_GEMINI_MODELS,
    config: {
      temperature: 0.1,
      maxOutputTokens: Math.min(4096, Math.max(1000, params.questions.length * 700)),
    },
    timeoutMs: 20_000,
  });

  const map = new Map<number, string>();
  if (Array.isArray(data?.modelAnswers)) {
    for (const item of data.modelAnswers) {
      const qNum = Number(item?.questionNumber);
      if (Number.isFinite(qNum) && typeof item?.modelAnswer === "string" && item.modelAnswer.trim()) {
        map.set(qNum, stripFences(item.modelAnswer));
      }
    }
  }
  return { answers: map, model };
}

async function gradeSubmissionBatch(params: {
  quizTitle: string;
  topic: string;
  evaluationRequirements: string;
  questions: QuizQuestionItem[];
  batch: StudentSubmissionItem[];
  includeModelAnswers: boolean;
}) {
  const { quizTitle, topic, evaluationRequirements, questions, batch, includeModelAnswers } = params;

  const questionSchemaLine = includeModelAnswers
    ? `"modelAnswer": "Clean, complete, optimal reference code solution for this question (no markdown fences)"`
    : `"errorsOrWrongAnswers": "Detailed summary of errors, syntax bugs, logic flaws, or wrong output issues (or 'None - code logic is sound')"`;

  const prompt = `Evaluate the student coding quiz submissions below.

Quiz Title: "${quizTitle}"
Topic: "${topic}"

==================================================
LECTURER EVALUATION REQUIREMENTS (MANDATORY):
"""
${evaluationRequirements || "Evaluate based on code logic, correct patterns, and clean programming structure."}
"""
==================================================

QUIZ QUESTIONS:
${questions
  .map(
    (q) =>
      `Q${q.questionNumber} (Max ${q.maxMarks} Marks, Language: ${q.language || "C"}):\n${q.prompt}`
  )
  .join("\n\n")}

STUDENT SUBMISSIONS TO GRADE (${batch.length} student(s)):
${batch
  .map(
    (s, sIdx) => `
[STUDENT ${sIdx + 1}] ID: "${s.studentId}", Name: "${s.studentName}"
${questions
  .map((q) => {
    const ans = s.answers.find((a) => a.questionNumber === q.questionNumber);
    const code = ans?.code?.trim() || "// No code submitted";
    return `Question ${q.questionNumber} Code:\n\`\`\`${(q.language || "c").toLowerCase()}\n${code.slice(0, 6000)}\n\`\`\``;
  })
  .join("\n")}`
  )
  .join("\n--------------------------------------------------\n")}

Respond ONLY with valid JSON:
{
  "evaluations": [
    {
      "studentId": "exact-student-id",
      "questionEvaluations": [
        {
          "questionNumber": 1,
          "awardedMarks": 5,
          "maxMarks": 5,
          "remarks": "Concise evaluation remark reflecting the lecturer's requirements",
          "errorsOrWrongAnswers": "Specific bugs, logic issues, or 'None - code logic is sound'",
          ${includeModelAnswers ? questionSchemaLine : `"remarksDetail": ""`}
        }
      ],
      "generalFeedback": "Concise 1-2 sentence performance summary for this student"
    }
  ]
}`;

  return callLiveGeminiJson<{
    evaluations?: Array<{
      studentId?: string;
      questionEvaluations?: Array<{
        questionNumber?: number;
        awardedMarks?: number;
        maxMarks?: number;
        remarks?: string;
        errorsOrWrongAnswers?: string;
        modelAnswer?: string;
      }>;
      generalFeedback?: string;
    }>;
  }>({
    contents: prompt,
    systemInstruction: QUIZ_EVAL_SYSTEM_INSTRUCTION,
    models: FAST_GEMINI_MODELS,
    config: {
      temperature: 0.1,
      maxOutputTokens: Math.min(4096, Math.max(1200, batch.length * questions.length * 420)),
    },
    timeoutMs: 22_000,
  });
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function POST(req: NextRequest) {
  try {
    const body: EvaluateQuizPayload = await req.json();
    const {
      quizTitle = "Coding Practical Quiz",
      topic = "General Programming",
      evaluationRequirements = "Assess code logic, syntax correctness, and algorithmic approach.",
      questions = [],
      studentSubmissions = [],
    } = body;

    if (!questions.length || !studentSubmissions.length) {
      return NextResponse.json(
        { success: false, error: "Questions and student submissions are required for evaluation." },
        { status: 400 }
      );
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Gemini AI key is not configured on the server." },
        { status: 503 }
      );
    }

    const maxScoreTotal = questions.reduce((sum, q) => sum + (Number(q.maxMarks) || 0), 0);

    // Single student submission: one fast combined Gemini call
    if (studentSubmissions.length === 1) {
      const sub = studentSubmissions[0];
      const { data: parsed, model } = await gradeSubmissionBatch({
        quizTitle,
        topic,
        evaluationRequirements,
        questions,
        batch: [sub],
        includeModelAnswers: true,
      });

      const rawEval = parsed?.evaluations?.[0];
      const qEvals = questions.map((q, idx) => {
        const rawQ =
          rawEval?.questionEvaluations?.find((qe) => Number(qe?.questionNumber) === q.questionNumber) ||
          rawEval?.questionEvaluations?.[idx];
        const studentAns = sub.answers.find((a) => a.questionNumber === q.questionNumber);
        const hasCode = Boolean(studentAns?.code?.trim());
        const awardedMarks = hasCode ? clampMarks(rawQ?.awardedMarks, q.maxMarks) : 0;

        return {
          questionNumber: q.questionNumber,
          awardedMarks,
          maxMarks: q.maxMarks,
          remarks: hasCode
            ? String(rawQ?.remarks || "Evaluated against lecturer criteria.").trim()
            : "No code submitted for this question.",
          errorsOrWrongAnswers: hasCode
            ? String(rawQ?.errorsOrWrongAnswers || "None").trim()
            : "Empty submission: no implementation provided.",
          modelAnswer: rawQ?.modelAnswer ? stripFences(String(rawQ.modelAnswer)) : "",
        };
      });

      const totalScore = Math.round(qEvals.reduce((s, q) => s + q.awardedMarks, 0) * 10) / 10;

      return NextResponse.json({
        success: true,
        source: "gemini",
        modelUsed: model,
        evaluations: [
          {
            studentId: sub.studentId,
            questionEvaluations: qEvals,
            generalFeedback:
              String(rawEval?.generalFeedback || "").trim() ||
              `Evaluated ${qEvals.length} question(s). Total score: ${totalScore}/${maxScoreTotal}.`,
            totalScore,
            maxScore: maxScoreTotal,
          },
        ],
        evaluationRequirements,
      });
    }

    // Multiple submissions: generate shared modelAnswers ONCE + grade students in parallel batches
    const BATCH_SIZE = 4;
    const batches: StudentSubmissionItem[][] = [];
    for (let i = 0; i < studentSubmissions.length; i += BATCH_SIZE) {
      batches.push(studentSubmissions.slice(i, i + BATCH_SIZE));
    }

    const [modelAnsResult, batchResults] = await Promise.all([
      generateReferenceModelAnswers({ quizTitle, topic, questions }),
      runWithConcurrency(batches, 3, (batch) =>
        gradeSubmissionBatch({
          quizTitle,
          topic,
          evaluationRequirements,
          questions,
          batch,
          includeModelAnswers: false,
        })
      ),
    ]);

    const evalByStudentId = new Map<string, any>();
    let modelUsed = modelAnsResult.model;

    for (const br of batchResults) {
      if (br.model) modelUsed = br.model;
      for (const ev of br.data?.evaluations || []) {
        if (ev?.studentId) {
          evalByStudentId.set(String(ev.studentId).trim(), ev);
        }
      }
    }

    const finalEvaluations = studentSubmissions.map((sub) => {
      const rawEval = evalByStudentId.get(String(sub.studentId).trim());
      const qEvals = questions.map((q, idx) => {
        const rawQ =
          rawEval?.questionEvaluations?.find((qe: any) => Number(qe?.questionNumber) === q.questionNumber) ||
          rawEval?.questionEvaluations?.[idx];
        const studentAns = sub.answers.find((a) => a.questionNumber === q.questionNumber);
        const hasCode = Boolean(studentAns?.code?.trim());
        const awardedMarks = hasCode ? clampMarks(rawQ?.awardedMarks, q.maxMarks) : 0;

        return {
          questionNumber: q.questionNumber,
          awardedMarks,
          maxMarks: q.maxMarks,
          remarks: hasCode
            ? String(rawQ?.remarks || "Evaluated against lecturer criteria.").trim()
            : "No code submitted for this question.",
          errorsOrWrongAnswers: hasCode
            ? String(rawQ?.errorsOrWrongAnswers || "None").trim()
            : "Empty submission: no implementation provided.",
          modelAnswer: modelAnsResult.answers.get(q.questionNumber) || "",
        };
      });

      const totalScore = Math.round(qEvals.reduce((s, q) => s + q.awardedMarks, 0) * 10) / 10;

      return {
        studentId: sub.studentId,
        questionEvaluations: qEvals,
        generalFeedback:
          String(rawEval?.generalFeedback || "").trim() ||
          `Evaluated ${qEvals.length} question(s). Total score: ${totalScore}/${maxScoreTotal}.`,
        totalScore,
        maxScore: maxScoreTotal,
      };
    });

    return NextResponse.json({
      success: true,
      source: "gemini",
      modelUsed,
      evaluations: finalEvaluations,
      evaluationRequirements,
    });
  } catch (err: any) {
    console.error("[evaluate-quiz] Gemini evaluation error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error during quiz evaluation with AI engine." },
      { status: 500 }
    );
  }
}
