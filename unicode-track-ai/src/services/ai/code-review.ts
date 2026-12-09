import {
  BALANCED_GEMINI_MODELS,
  callLiveGeminiJson,
  getGeminiApiKey,
} from "./gemini-client";
import {
  EvaluationRubric,
  ProjectEvaluation,
  CriterionEvaluationScore,
} from "@/types/evaluation";
import { GitHubCommit, GitHubBranch } from "@/types/project";
import { RepositoryFileNode } from "@/services/github/repositories";

export interface CodeReviewInput {
  projectId: string;
  groupId: string;
  groupNumber?: number;
  groupName?: string;
  lecturerId?: string;
  lecturerName?: string;
  rubric: EvaluationRubric;
  repoUrl: string;
  commitSha?: string;
  requirementsText?: string;
  files?: RepositoryFileNode[];
  commits?: GitHubCommit[];
  branches?: GitHubBranch[];
}

const CODE_REVIEW_SYSTEM_INSTRUCTION = `You are a distinguished University Computer Science Professor and Principal Software Architect conducting an academic project code review.
Strict grading principles:
1. Evaluate strictly against the provided rubric criteria and project requirements specification.
2. Cite only real file paths, functions, patterns, and commits that actually exist in the provided repository files and telemetry. Never fabricate code or files.
3. Do NOT sum or compute the final total score; the platform computes totals from your criterion scores.
4. Respond ONLY with valid JSON matching the exact schema.`;

function fileRelevanceRank(filePath: string): number {
  const lower = filePath.toLowerCase();
  if (/\.sql$|schema\.prisma$/i.test(lower)) return 100;
  if (/\/?(?:main|app|index|server|program)\./i.test(lower)) return 90;
  if (/\.(?:java|py|c|cpp|cc|ts|tsx|js|jsx|go|rs|php|rb|cs)$/i.test(lower)) return 75;
  if (/readme\.md|pom\.xml|package\.json|requirements\.txt/i.test(lower)) return 55;
  return 25;
}

/**
 * Filter out binaries, environment files, build outputs, node_modules, and secrets.
 * Extract clean, prioritized text-based project source files within a balanced token budget.
 */
function extractRelevantSourceFiles(nodes: RepositoryFileNode[]): { path: string; content: string }[] {
  const collected: { path: string; content: string; rank: number }[] = [];
  const excludedPatterns = [
    /(?:^|\/)node_modules(?:\/|$)/i,
    /(?:^|\/)\.git(?:\/|$)/i,
    /(?:^|\/)\.next(?:\/|$)/i,
    /(?:^|\/)(?:dist|build|out|target|coverage|__pycache__)(?:\/|$)/i,
    /(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i,
    /\.env/i,
    /\.pem$/i,
    /\.key$/i,
    /\.exe$/i,
    /\.o$/i,
    /\.out$/i,
    /\.so$/i,
    /\.dll$/i,
    /\.png$/i,
    /\.jpg$/i,
    /\.jpeg$/i,
    /\.svg$/i,
    /\.pdf$/i,
    /\.zip$/i,
    /\.tar/i,
    /\.min\./i,
  ];

  function traverse(node: RepositoryFileNode) {
    if (excludedPatterns.some((pattern) => pattern.test(node.path))) {
      return;
    }
    if (node.type === "file" && node.content) {
      collected.push({
        path: node.path,
        content: node.content,
        rank: fileRelevanceRank(node.path),
      });
    }
    if (node.children) {
      for (const child of node.children) {
        traverse(child);
      }
    }
  }

  for (const node of nodes) {
    traverse(node);
  }

  collected.sort((a, b) => b.rank - a.rank);

  const result: { path: string; content: string }[] = [];
  let totalChars = 0;
  const MAX_TOTAL_CHARS = 95_000;

  for (const item of collected) {
    if (totalChars >= MAX_TOTAL_CHARS) break;
    const perFileMax = Math.min(12_000, MAX_TOTAL_CHARS - totalChars);
    const truncatedContent =
      item.content.length > perFileMax
        ? item.content.slice(0, perFileMax) + "\n... [TRUNCATED FOR EVALUATION] ..."
        : item.content;
    result.push({ path: item.path, content: truncatedContent });
    totalChars += truncatedContent.length;
  }

  return result;
}

/**
 * Constructs the structured prompt for Gemini AI Code Review.
 */
function buildCodeReviewPrompt(
  input: CodeReviewInput,
  sourceFiles: { path: string; content: string }[]
): string {
  const { rubric, requirementsText, commits = [], branches = [], repoUrl, commitSha } = input;

  const filesPayload = sourceFiles
    .map((f) => `FILE PATH: ${f.path}\n\`\`\`\n${f.content}\n\`\`\``)
    .join("\n\n");

  const rubricDescription = rubric.criteria
    .map(
      (c, idx) =>
        `${idx + 1}. [ID: "${c.id}"] ${c.name} (Max Marks: ${c.maxMarks})\n   Description: ${c.description}\n   Instructions: ${c.evaluationInstructions}`
    )
    .join("\n\n");

  const authorCounts = new Map<string, number>();
  for (const c of commits) {
    const author = c.author || "Unknown";
    authorCounts.set(author, (authorCounts.get(author) || 0) + 1);
  }
  const authorSummary = Array.from(authorCounts.entries())
    .map(([author, count]) => `${author}: ${count} commit(s)`)
    .join(", ");

  const gitTelemetryDescription = `Repository: ${repoUrl}
Current Commit SHA: ${commitSha || "HEAD"}
Branches: ${branches.map((b) => `${b.name} (latest: ${b.latestCommitHash.slice(0, 7)})`).join(", ") || "main"}
Total Commits Fetched: ${commits.length}${authorSummary ? `\nAuthor Breakdown: ${authorSummary}` : ""}
Recent Commits (up to 16):
${commits
  .slice(0, 16)
  .map((c) => `- [${c.shortHash}] ${c.message} (by ${c.author} on ${new Date(c.date).toLocaleDateString()})`)
  .join("\n")}`;

  if (!requirementsText?.trim()) {
    throw new Error(
      "The lecturer has not provided project requirements. Add requirements to the project before running an AI evaluation."
    );
  }

  return `Evaluate the student group's capstone repository below.

### PROJECT REQUIREMENTS SPECIFICATION:
${requirementsText.slice(0, 12_000)}

### LECTURER EVALUATION RUBRIC (TOTAL MAX MARKS: ${rubric.totalMarks}):
${rubricDescription}

### GITHUB REPOSITORY TELEMETRY:
${gitTelemetryDescription}

### RETRIEVED PROJECT SOURCE CODE FILES (${sourceFiles.length} files):
${filesPayload}

---
### EVALUATION INSTRUCTIONS:
1. Evaluate the project against EACH rubric criterion independently, returning one entry per criterion with its exact "criterionId" and "criterionName".
2. For each criterion:
   - Assign "aiScore" between 0 and the criterion's exact Max Marks.
   - Provide a clear, professional academic explanation justifying the mark.
   - Cite concrete evidence from the code: file path, function/class name, line range or code pattern, and commit reference.
   - Provide 1 to 3 constructive, actionable suggestions for improvement.
3. Compare the source code against the Project Requirements Specification:
   - Identify core features and classify each into: "Implemented", "Partial", "Missing", or "Unable to verify", with an explanatory note.
   - Do NOT assume a feature is missing if it may live in an unretrieved module; use "Unable to verify" if unsure.
4. Review GitHub Activity:
   - Provide an analytical paragraph evaluating commit regularity, branching hygiene, and collaboration patterns.
   - Note that GitHub commit counts are collaboration indicators, not sole proof of student mastery.
5. Provide a concise 2-3 sentence executive summary of the project's quality.

### OUTPUT JSON SCHEMA:
{
  "summary": "Executive summary of the student codebase...",
  "gitTelemetryAnalysis": "Analysis of commit consistency, branching workflow, and collaboration...",
  "criterionScores": [
    {
      "criterionId": "string matching the criterion ID",
      "criterionName": "name of the criterion",
      "maxMarks": 25,
      "aiScore": 20,
      "explanation": "Detailed pedagogical explanation...",
      "evidence": [
        {
          "file": "src/main.c",
          "functionName": "enqueue",
          "lineRange": "60-68",
          "commitRef": "HEAD",
          "snippet": "short code snippet or description"
        }
      ],
      "suggestions": ["Suggestion 1", "Suggestion 2"]
    }
  ],
  "requirementsCoverage": [
    {
      "requirement": "Requirement name",
      "status": "Implemented",
      "explanation": "Explanation of implementation status..."
    }
  ],
  "generalSuggestions": ["Overall architectural suggestion 1", "Suggestion 2"]
}`;
}

/**
 * Main AI Evaluation Executor
 */
export async function evaluateProjectCodeWithGemini(
  input: CodeReviewInput
): Promise<ProjectEvaluation> {
  const {
    projectId,
    groupId,
    groupNumber = 1,
    groupName = "Group",
    lecturerId,
    lecturerName = "Faculty Evaluator",
    rubric,
    repoUrl,
    commitSha = "HEAD",
  } = input;

  // 1. Extract source files
  const filesToAnalyze = input.files || [];
  const sourceFiles = extractRelevantSourceFiles(filesToAnalyze);

  if (sourceFiles.length === 0) {
    throw new Error(
      "No readable source files were retrieved from the linked GitHub repository. Connect a repository with source code before running an AI evaluation."
    );
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("Gemini API key is not configured in environment variables.");
  }

  const prompt = buildCodeReviewPrompt(input, sourceFiles);

  const { data: rawResult, model: activeModelUsed } = await callLiveGeminiJson<{
    summary?: string;
    gitTelemetryAnalysis?: string;
    criterionScores?: any[];
    requirementsCoverage?: any[];
    generalSuggestions?: string[];
  }>({
    contents: prompt,
    systemInstruction: CODE_REVIEW_SYSTEM_INSTRUCTION,
    models: BALANCED_GEMINI_MODELS,
    config: {
      temperature: 0.15,
      maxOutputTokens: 3600,
    },
    timeoutMs: 28_000,
  });

  // 2. Validate and enforce application-level scores calculation
  const validatedScores: CriterionEvaluationScore[] = rubric.criteria.map((criterion, idx) => {
    const normName = criterion.name.trim().toLowerCase();
    const found =
      rawResult.criterionScores?.find(
        (s: any) =>
          s?.criterionId === criterion.id ||
          String(s?.criterionName || "").trim().toLowerCase() === normName
      ) ||
      rawResult.criterionScores?.find((s: any) => {
        const sn = String(s?.criterionName || "").trim().toLowerCase();
        return sn && (sn.includes(normName) || normName.includes(sn));
      }) ||
      (rawResult.criterionScores?.length === rubric.criteria.length
        ? rawResult.criterionScores[idx]
        : undefined);

    if (!found || typeof found.aiScore !== "number" || !Number.isFinite(found.aiScore)) {
      throw new Error(
        `Gemini returned no valid score for rubric criterion: ${criterion.name}. No marks were saved.`
      );
    }

    // Bound score strictly between 0 and maxMarks
    const rawScore = Math.max(0, Math.min(criterion.maxMarks, Math.round(found.aiScore * 10) / 10));
    const percentage = criterion.maxMarks > 0 ? Math.round((rawScore / criterion.maxMarks) * 100) : 0;

    return {
      id: `score-${criterion.id}-${Date.now()}`,
      criterionId: criterion.id,
      criterionName: criterion.name,
      maxMarks: criterion.maxMarks,
      aiScore: rawScore,
      lecturerScore: rawScore,
      finalScore: rawScore,
      percentage,
      explanation:
        found?.explanation || "Gemini did not return a verifiable explanation for this criterion.",
      evidence: Array.isArray(found?.evidence) ? found.evidence : [],
      suggestions:
        Array.isArray(found?.suggestions) && found.suggestions.length > 0
          ? found.suggestions
          : [],
    };
  });

  // Calculate total application-side (DO NOT let AI calculate independent sum)
  const totalScore =
    Math.round(validatedScores.reduce((acc, curr) => acc + curr.finalScore, 0) * 10) / 10;
  const maxScore = rubric.totalMarks || 100;
  const overallPercentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;

  const evaluationId = `eval-${groupId}-${Date.now()}`;
  const now = new Date().toISOString();

  return {
    id: evaluationId,
    projectId,
    groupId,
    groupNumber,
    groupName,
    lecturerId,
    lecturerName,
    rubricId: rubric.id,
    rubricTitle: rubric.title,
    version: 1,
    commitSha,
    repoUrl,
    status: "ai_completed",
    totalScore,
    maxScore,
    percentage: overallPercentage,
    aiModel: activeModelUsed,
    summary: rawResult.summary || "Gemini returned no summary for this review.",
    gitTelemetryAnalysis:
      rawResult.gitTelemetryAnalysis || "GitHub telemetry could not be summarized by Gemini.",
    criterionScores: validatedScores,
    requirementsCoverage: Array.isArray(rawResult.requirementsCoverage)
      ? rawResult.requirementsCoverage
      : [],
    generalSuggestions: Array.isArray(rawResult.generalSuggestions)
      ? rawResult.generalSuggestions
      : [],
    evaluatedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}
