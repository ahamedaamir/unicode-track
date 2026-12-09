import { NextRequest, NextResponse } from "next/server";
import {
  callLiveGeminiJson,
  FAST_GEMINI_MODELS,
  getGeminiApiKey,
} from "@/services/ai/gemini-client";

interface RequirementCriterion {
  title: string;
  maxMarks: number;
}

interface SourceFileSnippet {
  name: string;
  content: string;
}

interface EvaluateRequestPayload {
  projectId: string;
  groupId: string;
  projectTitle: string;
  courseCode?: string;
  projectType?: "group" | "individual";
  requirements?: RequirementCriterion[];
  repoUrl?: string;
  branches?: Array<{ name: string; commitsCount?: number }>;
  commits?: Array<{ sha?: string; message: string; author?: string; date?: string }>;
  memberContributions?: Array<{ name: string; commitsCount: number }>;
  deliverablesSummary?: Array<{ title: string; uploaded: boolean; fileName?: string }>;
  sourceFiles?: SourceFileSnippet[];
  executionOutput?: string;
  proposalText?: string;
  proposalFileName?: string;
  sourceCodeSnippet?: string;
  filesSummary?: string[];
  erDiagramDescription?: string;
  erDiagramEntities?: string[];
  finalReportText?: string;
  rubricMaxScore?: number;
}

const EVAL_SYSTEM_INSTRUCTION = `You are a strict, fair, evidence-driven university computer science evaluator grading an undergraduate academic project.
Rules:
1. Grade ONLY on concrete evidence present in the submitted source code, GitHub branches/commits, deliverables, and execution output.
2. Never invent file names, function names, commits, or features that do not appear in the submission data.
3. If a repository, source code, or deliverable is missing or incomplete, deduct marks proportionally and explain specifically what is missing.
4. Return ONLY valid JSON matching the requested schema.`;

function fileImportanceScore(fileName: string): number {
  const lower = fileName.toLowerCase();
  if (/node_modules\/|\.next\/|dist\/|build\/|package-lock\.json|yarn\.lock|\.min\./i.test(lower)) {
    return -100;
  }
  if (/\.sql$|schema\.prisma$/i.test(lower)) return 100;
  if (/^(main|app|index|server|program)\./i.test(lower) || /\/(main|app|index|server|routes?|controller|service)\b/i.test(lower)) {
    return 90;
  }
  if (/\.(java|py|c|cpp|cc|ts|tsx|js|jsx|go|rs|php|cs)$/i.test(lower)) return 75;
  if (/readme\.md|pom\.xml|package\.json|requirements\.txt/i.test(lower)) return 60;
  if (/\.(html|css|scss|json|yml|yaml|md)$/i.test(lower)) return 30;
  return 10;
}

function selectSourceFilesForPrompt(sourceFiles: SourceFileSnippet[]): SourceFileSnippet[] {
  const ranked = sourceFiles
    .filter((f) => f && f.name && typeof f.content === "string" && f.content.trim().length > 0)
    .map((f) => ({ file: f, score: fileImportanceScore(f.name) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const selected: SourceFileSnippet[] = [];
  let totalChars = 0;
  const MAX_TOTAL_CHARS = 55_000;

  for (const { file } of ranked.slice(0, 16)) {
    if (totalChars >= MAX_TOTAL_CHARS) break;
    const perFileLimit = Math.min(5000, MAX_TOTAL_CHARS - totalChars);
    const trimmed =
      file.content.length > perFileLimit
        ? file.content.slice(0, perFileLimit) + "\n... [TRUNCATED]"
        : file.content;
    selected.push({ name: file.name, content: trimmed });
    totalChars += trimmed.length;
  }

  return selected;
}

function buildNoSubmissionEvaluation(params: {
  requirements: RequirementCriterion[];
  deliverablesSummary?: Array<{ title: string; uploaded: boolean; fileName?: string }>;
}) {
  const missingDeliverables = (params.deliverablesSummary || [])
    .filter((d) => !d.uploaded)
    .map((d) => `${d.title} not uploaded`);

  const criteriaScores = params.requirements.map((reqItem) => ({
    criterion: reqItem.title,
    maxMarks: reqItem.maxMarks,
    awardedMarks: 0,
    feedback: `No GitHub repository, source code, or deliverables were submitted for "${reqItem.title}".`,
  }));

  return {
    finalMarks: 0,
    criteriaScores,
    summary:
      "No GitHub repository or deliverables were submitted by this group yet. Marks set to 0 across criteria pending submission.",
    strengths: [],
    discrepancies: ["GitHub repository not uploaded/linked", ...missingDeliverables],
    modelUsed: "evaluation-policy-no-submission",
    source: "deterministic" as const,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body: EvaluateRequestPayload = await req.json();

    const {
      projectId,
      groupId,
      projectTitle,
      courseCode = "CS492",
      projectType = "group",
      requirements,
      repoUrl,
      branches,
      commits,
      memberContributions,
      deliverablesSummary,
      sourceFiles,
      executionOutput,
      proposalText,
      proposalFileName,
      sourceCodeSnippet = "",
      filesSummary,
      erDiagramDescription,
      erDiagramEntities,
      finalReportText,
      rubricMaxScore = 100,
    } = body;

    const activeRequirements: RequirementCriterion[] =
      Array.isArray(requirements) && requirements.length > 0
        ? requirements.map((r) => ({
            title: String(r.title || "Requirement").trim(),
            maxMarks: Math.max(0, Number(r.maxMarks) || 0),
          }))
        : [
            { title: "Proposal Alignment & Architecture", maxMarks: 25 },
            { title: "Code Implementation & Quality", maxMarks: 30 },
            { title: "ER Diagram & Database Correctness", maxMarks: 25 },
            { title: "Final Report & System Documentation", maxMarks: 20 },
          ];

    const hasRepo = Boolean(repoUrl && repoUrl.trim());
    const hasCode =
      (Array.isArray(sourceFiles) && sourceFiles.length > 0) || Boolean(sourceCodeSnippet.trim());
    const hasExec = Boolean(executionOutput && executionOutput.trim());
    const hasUploadedDeliverables =
      Array.isArray(deliverablesSummary) && deliverablesSummary.some((d) => d.uploaded);

    // Deterministic policy: zero submission -> 0 marks without wasting an AI call
    if (!hasRepo && !hasCode && !hasExec && !hasUploadedDeliverables) {
      return NextResponse.json({
        success: true,
        projectId,
        groupId,
        evaluation: buildNoSubmissionEvaluation({
          requirements: activeRequirements,
          deliverablesSummary,
        }),
      });
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Gemini AI key is not configured on the server." },
        { status: 503 }
      );
    }

    const totalMax = activeRequirements.reduce((sum, r) => sum + r.maxMarks, 0) || rubricMaxScore;
    const selectedFiles = Array.isArray(sourceFiles) ? selectSourceFilesForPrompt(sourceFiles) : [];

    const codeSection =
      selectedFiles.length > 0
        ? selectedFiles.map((f) => `--- FILE: ${f.name} ---\n${f.content}`).join("\n\n")
        : sourceCodeSnippet.trim()
          ? sourceCodeSnippet.slice(0, 32_000)
          : "No source code files were loaded from the student repository.";

    const repoSection = [
      repoUrl ? `Repository URL: ${repoUrl}` : "Repository URL: Not linked",
      Array.isArray(branches) && branches.length > 0
        ? `Branches: ${branches
            .map((b) => `${b.name}${b.commitsCount !== undefined ? ` (${b.commitsCount} commits)` : ""}`)
            .join(", ")}`
        : "Branches: None recorded",
      Array.isArray(memberContributions) && memberContributions.length > 0
        ? `Member Commits: ${memberContributions.map((m) => `${m.name}: ${m.commitsCount} commits`).join(", ")}`
        : "",
      Array.isArray(commits) && commits.length > 0
        ? `Recent Commits (${commits.length} shown up to 20):\n${commits
            .slice(0, 20)
            .map((c) => `- [${c.sha || "commit"} | ${c.author || "author"}] ${c.message}`)
            .join("\n")}`
        : "",
      Array.isArray(filesSummary) && filesSummary.length > 0
        ? `Repository File Tree (${filesSummary.length} files, sample): ${filesSummary.slice(0, 60).join(", ")}`
        : "",
      Array.isArray(deliverablesSummary) && deliverablesSummary.length > 0
        ? `Deliverables Status: ${deliverablesSummary
            .map((d) => `${d.title}: ${d.uploaded ? `Uploaded${d.fileName ? ` (${d.fileName})` : ""}` : "Not uploaded"}`)
            .join("; ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const prompt = `PROJECT CONTEXT:
- Course: ${courseCode}
- Project Type: ${projectType}
- Project Title: ${projectTitle}
${proposalFileName ? `- Proposal File: ${proposalFileName}` : ""}
${proposalText ? `- Project Assignment Scope (Lecturer Specification):\n${proposalText.slice(0, 8000)}` : ""}
${erDiagramDescription ? `- ER / Database Design Context:\n${erDiagramDescription.slice(0, 3000)}` : ""}
${Array.isArray(erDiagramEntities) && erDiagramEntities.length > 0 ? `- Expected/Extracted ER Entities: ${erDiagramEntities.join(", ")}` : ""}
${finalReportText ? `- Final Report Context:\n${finalReportText.slice(0, 4000)}` : ""}

STUDENT SUBMISSION & GITHUB REPOSITORY TELEMETRY:
${repoSection}

${executionOutput ? `SANDBOX CODE EXECUTION OUTPUT:\n${executionOutput.slice(0, 3000)}\n` : ""}
STUDENT SOURCE CODE FILES:
${codeSection}

LECTURER GRADING REQUIREMENTS (Evaluate EVERY single requirement in exact order):
${activeRequirements.map((r, i) => `${i + 1}. "${r.title}" (Max Marks: ${r.maxMarks})`).join("\n")}

EVALUATION INSTRUCTIONS:
- For EVERY requirement listed above, return one entry in "criteriaScores" with the exact "criterion" title, exact "maxMarks", an integer "awardedMarks" between 0 and maxMarks, and specific "feedback" citing exact observed file paths, function/class names, commit patterns, execution output, or missing deliverables.
- Total maximum score across all requirements is ${totalMax}.
- Provide a concise 2-4 sentence academic evaluation "summary", concrete "strengths", and concrete "discrepancies".

Return STRICTLY valid JSON:
{
  "finalMarks": 0,
  "criteriaScores": [
    {
      "criterion": "Exact requirement title",
      "maxMarks": 30,
      "awardedMarks": 24,
      "feedback": "Specific evidence from the student's code/repo/deliverables."
    }
  ],
  "summary": "...",
  "strengths": ["...", "..."],
  "discrepancies": ["..."]
}`;

    const { data: parsed, model } = await callLiveGeminiJson<{
      criteriaScores?: Array<{
        criterion?: string;
        maxMarks?: number;
        awardedMarks?: number;
        score?: number;
        feedback?: string;
        evidence?: string;
      }>;
      summary?: string;
      strengths?: string[];
      discrepancies?: string[];
    }>({
      contents: prompt,
      systemInstruction: EVAL_SYSTEM_INSTRUCTION,
      models: FAST_GEMINI_MODELS,
      timeoutMs: 22_000,
      config: {
        temperature: 0.15,
        maxOutputTokens: 2048,
      },
    });

    const rawScores = Array.isArray(parsed?.criteriaScores) ? parsed.criteriaScores : [];
    const criteriaScores = activeRequirements.map((reqItem, idx) => {
      const targetNorm = reqItem.title.toLowerCase();
      const matched =
        rawScores.find((s) => String(s?.criterion || "").trim().toLowerCase() === targetNorm) ||
        rawScores.find((s) => {
          const c = String(s?.criterion || "").trim().toLowerCase();
          return c && (c.includes(targetNorm) || targetNorm.includes(c));
        }) ||
        rawScores[idx];

      const rawAwarded = Number(matched?.awardedMarks ?? matched?.score ?? 0);
      const awarded = Number.isFinite(rawAwarded)
        ? Math.max(0, Math.min(reqItem.maxMarks, Math.round(rawAwarded)))
        : 0;

      return {
        criterion: reqItem.title,
        maxMarks: reqItem.maxMarks,
        awardedMarks: awarded,
        feedback:
          String(matched?.feedback || matched?.evidence || "").trim() ||
          "Evaluated against submitted repository and project requirements.",
      };
    });

    const computedFinalMarks = criteriaScores.reduce((sum, c) => sum + c.awardedMarks, 0);

    return NextResponse.json({
      success: true,
      projectId,
      groupId,
      evaluation: {
        finalMarks: computedFinalMarks,
        criteriaScores,
        summary:
          String(parsed?.summary || "").trim() ||
          "Evaluation completed against lecturer requirements and submitted repository artifacts.",
        strengths: Array.isArray(parsed?.strengths) ? parsed.strengths.filter(Boolean) : [],
        discrepancies: Array.isArray(parsed?.discrepancies) ? parsed.discrepancies.filter(Boolean) : [],
        modelUsed: model,
        source: "gemini" as const,
      },
    });
  } catch (error: any) {
    console.error("Evaluation API error:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to evaluate project with AI engine." },
      { status: 500 }
    );
  }
}
