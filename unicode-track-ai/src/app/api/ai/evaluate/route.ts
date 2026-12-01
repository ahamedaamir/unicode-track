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

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "AI Evaluation API key is not configured in environment variables." },
        { status: 500 }
      );
    }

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
${proposalText ? `- Project Proposal / Scope:\n${proposalText}` : ""}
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

    const result = await callLiveGemini({
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    if (!result?.text) {
      return NextResponse.json(
        { success: false, error: "Empty response from AI engine during evaluation." },
        { status: 500 }
      );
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
        throw new Error("Gemini returned unparseable evaluation JSON.");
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

    const aiResult = {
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
