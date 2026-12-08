import { NextRequest, NextResponse } from "next/server";
import { callLiveGemini, getGeminiApiKey } from "@/services/ai/gemini-client";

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

function buildFallbackEvaluation(params: {
  requirements: RequirementCriterion[];
  repoUrl?: string;
  sourceFiles?: SourceFileSnippet[];
  commits?: Array<{ sha?: string; message: string; author?: string; date?: string }>;
  deliverablesSummary?: Array<{ title: string; uploaded: boolean; fileName?: string }>;
  executionOutput?: string;
  source: "deterministic" | "fallback";
}) {
  const {
    requirements,
    repoUrl,
    sourceFiles = [],
    commits = [],
    deliverablesSummary = [],
    executionOutput,
    source,
  } = params;

  const hasRepo = Boolean(repoUrl && repoUrl.trim());
  const hasCode = sourceFiles.length > 0;
  const hasCommits = commits.length > 0;
  const hasExec = Boolean(executionOutput && executionOutput.trim());
  const uploadedDeliverables = deliverablesSummary.filter((d) => d.uploaded);
  const missingDeliverables = deliverablesSummary
    .filter((d) => !d.uploaded)
    .map((d) => `${d.title} not uploaded`);

  const nothingSubmitted = !hasRepo && !hasCode && !hasExec && uploadedDeliverables.length === 0;

  const criteriaScores = requirements.map((reqItem) => {
    const titleLower = reqItem.title.toLowerCase();
    if (nothingSubmitted) {
      return {
        criterion: reqItem.title,
        maxMarks: reqItem.maxMarks,
        awardedMarks: 0,
        feedback: `No GitHub repository, source code, or deliverables were submitted for "${reqItem.title}".`,
      };
    }

    let ratio = 0;
    const reasons: string[] = [];

    if (/git|repo|commit|version|branch/i.test(titleLower)) {
      if (hasRepo) {
        ratio = hasCommits ? 0.8 : 0.5;
        reasons.push(`GitHub repository linked (${commits.length} commit(s) observed).`);
      } else {
        reasons.push("No GitHub repository link submitted.");
      }
    } else if (/er|database|sql|schema|table|normalization/i.test(titleLower)) {
      const hasEr = uploadedDeliverables.some((d) => /er|database|schema/i.test(d.title));
      const hasSql = sourceFiles.some((f) => /\.sql$/i.test(f.name));
      if (hasEr || hasSql) {
        ratio = hasEr && hasSql ? 0.8 : 0.55;
        reasons.push("Database/ER artifact observed.");
      } else {
        reasons.push("No ER diagram or SQL schema files submitted.");
      }
    } else if (/proposal|report|doc|readme/i.test(titleLower)) {
      const hasDoc = uploadedDeliverables.some((d) => /proposal|report|doc/i.test(d.title));
      if (hasDoc) {
        ratio = 0.75;
        reasons.push("Submitted documentation deliverable verified.");
      } else if (hasRepo && hasCode) {
        ratio = 0.35;
        reasons.push("Repository code exists, but formal document deliverable was not uploaded.");
      } else {
        reasons.push("Required documentation deliverable not submitted.");
      }
    } else if (hasCode || hasExec) {
      ratio = hasExec ? 0.75 : 0.6;
      reasons.push(`Evaluated ${sourceFiles.length} repository file(s)${hasExec ? " with sandbox execution output" : ""}.`);
    } else if (hasRepo) {
      ratio = 0.35;
      reasons.push("Repository linked, but readable source code could not be retrieved.");
    } else if (uploadedDeliverables.length > 0) {
      ratio = 0.4;
      reasons.push("Partial marks based on uploaded deliverables; GitHub code missing.");
    } else {
      reasons.push("No supporting submission artifacts provided.");
    }

    const awardedMarks = Math.max(0, Math.min(reqItem.maxMarks, Math.round(reqItem.maxMarks * ratio)));
    return {
      criterion: reqItem.title,
      maxMarks: reqItem.maxMarks,
      awardedMarks,
      feedback: reasons.join(" "),
    };
  });

  const finalMarks = criteriaScores.reduce((sum, c) => sum + c.awardedMarks, 0);
  const discrepancies = [
    ...(!hasRepo ? ["GitHub repository not uploaded/linked"] : []),
    ...missingDeliverables,
  ];

  const summary = nothingSubmitted
    ? "No GitHub repository or deliverables were submitted by this group yet. Marks set to 0 across criteria pending submission."
    : `Evaluated ${uploadedDeliverables.length} uploaded deliverable(s) and ${sourceFiles.length} source file(s)${hasRepo ? " with linked GitHub repository" : " (no GitHub repository uploaded)"}.`;

  return {
    finalMarks,
    criteriaScores,
    summary,
    strengths: nothingSubmitted
      ? []
      : [
          ...(hasRepo ? ["GitHub repository linked"] : []),
          ...(uploadedDeliverables.map((d) => `${d.title} submitted`)),
        ],
    discrepancies,
    modelUsed: source === "deterministic" ? "evaluation-policy-no-submission" : "evaluation-fallback",
    source,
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
      sourceCodeSnippet = "",
      filesSummary,
      erDiagramDescription,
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
    const hasCode = (Array.isArray(sourceFiles) && sourceFiles.length > 0) || Boolean(sourceCodeSnippet.trim());
    const hasExec = Boolean(executionOutput && executionOutput.trim());
    const hasUploadedDeliverables =
      Array.isArray(deliverablesSummary) && deliverablesSummary.some((d) => d.uploaded);

    // Fast-path when a group has uploaded neither a GitHub repo nor any deliverables
    if (!hasRepo && !hasCode && !hasExec && !hasUploadedDeliverables) {
      return NextResponse.json({
        success: true,
        projectId,
        groupId,
        evaluation: buildFallbackEvaluation({
          requirements: activeRequirements,
          repoUrl,
          sourceFiles,
          commits,
          deliverablesSummary,
          executionOutput,
          source: "deterministic",
        }),
      });
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json({
        success: true,
        projectId,
        groupId,
        evaluation: buildFallbackEvaluation({
          requirements: activeRequirements,
          repoUrl,
          sourceFiles,
          commits,
          deliverablesSummary,
          executionOutput,
          source: "fallback",
        }),
      });
    }

    const totalMax = activeRequirements.reduce((sum, r) => sum + r.maxMarks, 0) || rubricMaxScore;

    const codeSection =
      Array.isArray(sourceFiles) && sourceFiles.length > 0
        ? sourceFiles
            .slice(0, 12)
            .map(
              (f) =>
                `--- FILE: ${f.name} ---\n${(f.content || "").slice(0, 3500)}`
            )
            .join("\n\n")
        : sourceCodeSnippet || "No source code files were loaded from the student repository.";

    const repoSection = [
      repoUrl ? `Repository URL: ${repoUrl}` : "Repository URL: Not linked",
      Array.isArray(branches) && branches.length > 0
        ? `Branches: ${branches.map((b) => `${b.name}${b.commitsCount !== undefined ? ` (${b.commitsCount} commits)` : ""}`).join(", ")}`
        : "Branches: None recorded",
      Array.isArray(memberContributions) && memberContributions.length > 0
        ? `Member Commits: ${memberContributions.map((m) => `${m.name}: ${m.commitsCount} commits`).join(", ")}`
        : "",
      Array.isArray(commits) && commits.length > 0
        ? `Recent Commits:\n${commits.slice(0, 15).map((c) => `- [${c.author || "author"}] ${c.message}`).join("\n")}`
        : "",
      Array.isArray(filesSummary) && filesSummary.length > 0
        ? `File Tree: ${filesSummary.slice(0, 40).join(", ")}`
        : "",
      Array.isArray(deliverablesSummary) && deliverablesSummary.length > 0
        ? `Deliverables Status: ${deliverablesSummary.map((d) => `${d.title}: ${d.uploaded ? `Uploaded${d.fileName ? ` (${d.fileName})` : ""}` : "Not uploaded"}`).join("; ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const prompt = `You are a strict, fair university academic evaluator grading an undergraduate ${projectType} project.

PROJECT CONTEXT:
- Course: ${courseCode}
- Project Title: ${projectTitle}
${proposalText ? `- Project Assignment Scope (Lecturer Specification):\n${proposalText}` : ""}
${erDiagramDescription ? `- ER / Database Design Context:\n${erDiagramDescription}` : ""}
${finalReportText ? `- Final Report Context:\n${finalReportText}` : ""}

STUDENT SUBMISSION & GITHUB REPOSITORY TELEMETRY:
${repoSection}

${executionOutput ? `SANDBOX CODE EXECUTION OUTPUT:\n${executionOutput.slice(0, 2000)}\n` : ""}

STUDENT SOURCE CODE FILES:
${codeSection}

LECTURER GRADING REQUIREMENTS (Evaluate EVERY single requirement in exact order):
${activeRequirements.map((r, i) => `${i + 1}. "${r.title}" (Max Marks: ${r.maxMarks})`).join("\n")}

EVALUATION INSTRUCTIONS:
- Grade strictly based ONLY on the actual student code, GitHub branches/commits, deliverables, and execution output provided above.
- If a repository is missing, has no source code, or deliverables are not uploaded, deduct marks fairly and explicitly note what is missing in feedback/evidence.
- For EVERY requirement listed above, return one entry in "criteriaScores" with the exact "criterion" title, exact "maxMarks", an integer "awardedMarks" between 0 and maxMarks, and specific "feedback" citing observed files, functions, commits, or missing deliverables.
- Total maximum score across all requirements is ${totalMax}.
- Provide a concise 2-4 sentence academic evaluation "summary".

Return STRICTLY valid JSON (no markdown fences, no commentary):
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

    let aiResult;
    try {
      const result = await callLiveGemini({
        contents: prompt,
        models: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
        timeoutMs: 12_000,
        config: {
          responseMimeType: "application/json",
        },
      });

      if (!result?.text) {
        throw new Error("Empty response from AI engine during evaluation.");
      }

      const rawText = result.text.trim();
      const cleanJson = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();

      let parsed: any;
      try {
        parsed = JSON.parse(cleanJson);
      } catch {
        const startIdx = cleanJson.indexOf("{");
        const endIdx = cleanJson.lastIndexOf("}");
        if (startIdx !== -1 && endIdx > startIdx) {
          parsed = JSON.parse(cleanJson.substring(startIdx, endIdx + 1));
        } else {
          throw new Error("AI returned unparseable evaluation JSON.");
        }
      }

      const rawScores = Array.isArray(parsed.criteriaScores) ? parsed.criteriaScores : [];
      const criteriaScores = activeRequirements.map((reqItem, idx) => {
        const matched =
          rawScores.find(
            (s: any) =>
              String(s.criterion || "").trim().toLowerCase() === reqItem.title.toLowerCase()
          ) || rawScores[idx];
        const awarded = Math.max(
          0,
          Math.min(reqItem.maxMarks, Math.round(Number(matched?.awardedMarks ?? matched?.score ?? 0)))
        );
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

      aiResult = {
        finalMarks: computedFinalMarks,
        criteriaScores,
        summary:
          String(parsed.summary || "").trim() ||
          "Evaluation completed against lecturer requirements and submitted repository artifacts.",
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
        discrepancies: Array.isArray(parsed.discrepancies) ? parsed.discrepancies : [],
        modelUsed: result.model,
        source: "gemini" as const,
      };
    } catch (geminiErr) {
      console.warn("[/api/ai/evaluate] Gemini unavailable, using deterministic fallback:", geminiErr);
      aiResult = buildFallbackEvaluation({
        requirements: activeRequirements,
        repoUrl,
        sourceFiles,
        commits,
        deliverablesSummary,
        executionOutput,
        source: "fallback",
      });
    }

    return NextResponse.json({
      success: true,
      projectId,
      groupId,
      evaluation: aiResult,
    });
  } catch (error: any) {
    console.error("Evaluation API error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to evaluate project with AI engine." },
      { status: 500 }
    );
  }
}
