import {
  callLiveGeminiJson,
  FAST_GEMINI_MODELS,
  getGeminiApiKey,
} from "./gemini-client";

export interface MarksPdfCriterionInput {
  title: string;
  maxMarks: number;
  awardedMarks: number;
  evidence?: string;
}

export interface MarksPdfMemberInput {
  name: string;
  studentId?: string;
  commitsCount: number;
}

export interface MarksPdfDeliverableInput {
  title: string;
  kind: string;
  submitted: boolean;
}

export interface MarksPdfTargetInput {
  groupNumber?: number | string;
  targetName: string;
  repoUrl?: string;
  totalScore: number;
  maxScore: number;
  percentage: number;
  evaluated: boolean;
  summary: string;
  criteria: MarksPdfCriterionInput[];
  members: MarksPdfMemberInput[];
  deliverables: MarksPdfDeliverableInput[];
  similarityMaxPercent?: number;
  integrityRiskLevel?: "low" | "medium" | "high";
}

export interface MarksPdfProjectInput {
  projectTitle: string;
  courseCode: string;
  courseName?: string;
  batch: string;
  projectType: "group" | "individual";
  scope: "project" | "single";
  isFinalized: boolean;
  lecturerName?: string;
  targets: MarksPdfTargetInput[];
}

export interface StructuredTargetReport {
  targetName: string;
  grade: string;
  standing: string;
  academicNarrative: string;
  strengths: string[];
  improvements: string[];
  memberContributionNote: string;
  criterionRemarks: string[];
}

export interface StructuredMarksReport {
  executiveOverview: string;
  cohortInsights: string[];
  moderationNote: string;
  targets: Record<string, StructuredTargetReport>;
  generatedBy: "gemini" | "deterministic";
  modelUsed?: string;
}

export function computeGradeAndStanding(percentage: number): { grade: string; standing: string } {
  if (percentage >= 85) return { grade: "A+", standing: "First Class Distinction" };
  if (percentage >= 75) return { grade: "A", standing: "Distinction" };
  if (percentage >= 70) return { grade: "A-", standing: "High Merit" };
  if (percentage >= 65) return { grade: "B+", standing: "Merit" };
  if (percentage >= 60) return { grade: "B", standing: "Upper Second" };
  if (percentage >= 55) return { grade: "B-", standing: "Lower Second" };
  if (percentage >= 50) return { grade: "C+", standing: "Pass" };
  if (percentage >= 45) return { grade: "C", standing: "Conditional Pass" };
  if (percentage >= 40) return { grade: "D", standing: "Marginal Fail" };
  return { grade: "F", standing: "Fail" };
}

function buildMemberNoteFallback(
  target: MarksPdfTargetInput,
  projectType: "group" | "individual"
): string {
  if (projectType === "individual") {
    const commits = target.members[0]?.commitsCount ?? 0;
    return commits > 0
      ? `Individual submission recorded ${commits} commit(s) in the linked repository.`
      : "No repository commit telemetry was recorded for this individual submission.";
  }

  if (target.members.length === 0) {
    return "No member contribution telemetry recorded for this group.";
  }

  const totalCommits = target.members.reduce((sum, m) => sum + Math.max(0, m.commitsCount), 0);
  if (totalCommits === 0) {
    return `Group has ${target.members.length} registered member(s), with no tracked Git commits recorded.`;
  }

  const sorted = [...target.members].sort((a, b) => b.commitsCount - a.commitsCount);
  const top = sorted[0];
  const zeroCommitMembers = sorted.filter((m) => m.commitsCount === 0);
  const topShare = Math.round((top.commitsCount / totalCommits) * 100);

  if (zeroCommitMembers.length > 0) {
    return `Total ${totalCommits} commits across ${target.members.length} members. ${top.name} led with ${topShare}% of commits, while ${zeroCommitMembers.length} member(s) had 0 tracked commits.`;
  }
  if (topShare >= 65 && target.members.length > 1) {
    return `Total ${totalCommits} commits recorded; contribution was concentrated around ${top.name} (${topShare}% of commits).`;
  }
  return `Total ${totalCommits} commits distributed across all ${target.members.length} group members (lead contributor: ${top.name} at ${topShare}%).`;
}

export function buildDeterministicMarksReport(input: MarksPdfProjectInput): StructuredMarksReport {
  const evaluatedTargets = input.targets.filter((t) => t.evaluated);
  const count = evaluatedTargets.length;
  const avgPct =
    count > 0
      ? Math.round(evaluatedTargets.reduce((sum, t) => sum + t.percentage, 0) / count)
      : 0;
  const passCount = evaluatedTargets.filter((t) => t.percentage >= 50).length;
  const entityLabel = input.projectType === "group" ? "groups" : "students";

  const targetsMap: Record<string, StructuredTargetReport> = {};

  for (const t of input.targets) {
    const { grade, standing } = t.evaluated
      ? computeGradeAndStanding(t.percentage)
      : { grade: "N/A", standing: "Pending Evaluation" };

    const sortedCriteria = [...t.criteria].sort((a, b) => {
      const aRatio = a.maxMarks > 0 ? a.awardedMarks / a.maxMarks : 0;
      const bRatio = b.maxMarks > 0 ? b.awardedMarks / b.maxMarks : 0;
      return bRatio - aRatio;
    });

    const topCrit = sortedCriteria[0];
    const weakCrit = sortedCriteria[sortedCriteria.length - 1];

    const strengths: string[] = [];
    if (topCrit && topCrit.maxMarks > 0 && topCrit.awardedMarks / topCrit.maxMarks >= 0.7) {
      strengths.push(
        `Strong performance in ${topCrit.title} (${topCrit.awardedMarks}/${topCrit.maxMarks}).`
      );
    }
    const submittedDeliverables = t.deliverables.filter((d) => d.submitted).map((d) => d.title);
    if (submittedDeliverables.length > 0) {
      strengths.push(`Submitted key artifacts: ${submittedDeliverables.join(", ")}.`);
    }
    if (strengths.length === 0) {
      strengths.push("Submission structure and rubric requirements were assessed.");
    }

    const improvements: string[] = [];
    if (weakCrit && weakCrit.maxMarks > 0 && weakCrit.awardedMarks / weakCrit.maxMarks < 0.7) {
      improvements.push(
        `Strengthen ${weakCrit.title} (${weakCrit.awardedMarks}/${weakCrit.maxMarks}) with deeper implementation and evidence.`
      );
    }
    const missingDeliverables = t.deliverables.filter((d) => !d.submitted).map((d) => d.title);
    if (missingDeliverables.length > 0) {
      improvements.push(`Complete missing deliverables: ${missingDeliverables.join(", ")}.`);
    }
    if (improvements.length === 0) {
      improvements.push("Maintain consistent test coverage, inline documentation, and commit hygiene.");
    }

    targetsMap[t.targetName] = {
      targetName: t.targetName,
      grade,
      standing,
      academicNarrative:
        t.summary?.trim() ||
        (t.evaluated
          ? `${t.targetName} achieved ${t.totalScore}/${t.maxScore} (${t.percentage}%, Grade ${grade} - ${standing}) for ${input.projectTitle}.`
          : `${t.targetName} is currently pending final evaluation.`),
      strengths,
      improvements,
      memberContributionNote: buildMemberNoteFallback(t, input.projectType),
      criterionRemarks: t.criteria.map(
        (c) => c.evidence?.trim() || `Scored ${c.awardedMarks} out of ${c.maxMarks} marks.`
      ),
    };
  }

  const executiveOverview =
    input.scope === "single" && input.targets[0]
      ? `Formal academic evaluation report for ${input.targets[0].targetName} on "${input.projectTitle}" (${input.courseCode}, Batch ${input.batch}). Overall score: ${input.targets[0].totalScore}/${input.targets[0].maxScore} (${input.targets[0].percentage}%).`
      : `Comprehensive academic marks report for "${input.projectTitle}" (${input.courseCode}, Batch ${input.batch}). ${count} of ${input.targets.length} ${entityLabel} have been evaluated with an average score of ${avgPct}% and ${passCount} passing submission(s).`;

  const cohortInsights =
    input.scope === "single"
      ? [
          `Project type: ${input.projectType === "group" ? "Group Project" : "Individual Project"}.`,
          `Evaluation status: ${input.isFinalized ? "Finalized & Moderated" : "In Lecturer Review"}.`,
        ]
      : [
          `${count}/${input.targets.length} ${entityLabel} evaluated; cohort mean is ${avgPct}%.`,
          `${passCount}/${count || input.targets.length} evaluated ${entityLabel} achieved passing standing (>=50%).`,
          `Status: ${input.isFinalized ? "Finalized Official Marks Sheet" : "Draft / Pre-Finalization Marks Sheet"}.`,
        ];

  return {
    executiveOverview,
    cohortInsights,
    moderationNote: input.isFinalized
      ? "Marks verified and finalized by the course lecturer for official academic records."
      : "Provisional evaluation summary pending final lecturer sign-off.",
    targets: targetsMap,
    generatedBy: "deterministic",
  };
}

const MARKS_REPORT_SYSTEM_INSTRUCTION = `You are a university academic evaluator preparing formal, crisp official evaluation marks reports.
Rules:
1. NEVER alter, recalculate, or invent numeric marks, percentages, commit counts, or deliverable statuses.
2. Base every remark strictly on the provided marks, criterion evidence, member commits, and deliverable statuses.
3. Use plain ASCII punctuation only (no emojis, no markdown, no bullet symbols).
4. Return ONLY strict valid JSON matching the requested schema.`;

/**
 * Uses Gemini AI to enrich and structure academic evaluation marks reports for groups or individual students,
 * processing large cohorts in parallel chunks while strictly preserving lecturer-approved numeric marks.
 */
export async function generateStructuredMarksReport(
  input: MarksPdfProjectInput
): Promise<StructuredMarksReport> {
  const fallback = buildDeterministicMarksReport(input);
  const apiKey = getGeminiApiKey();
  if (!apiKey || input.targets.length === 0) {
    return fallback;
  }

  const CHUNK_SIZE = 10;
  const chunks: MarksPdfTargetInput[][] = [];
  for (let i = 0; i < input.targets.length; i += CHUNK_SIZE) {
    chunks.push(input.targets.slice(i, i + CHUNK_SIZE));
  }

  try {
    const chunkResults = await Promise.all(
      chunks.map(async (chunk, chunkIdx) => {
        const targetsForPrompt = chunk.map((t) => ({
          targetName: t.targetName,
          score: `${t.totalScore}/${t.maxScore} (${t.percentage}%)`,
          grade: fallback.targets[t.targetName]?.grade || "N/A",
          evaluated: t.evaluated,
          summary: (t.summary || "").slice(0, 350),
          criteria: t.criteria.map((c) => ({
            title: c.title,
            awarded: c.awardedMarks,
            max: c.maxMarks,
            evidence: (c.evidence || "").slice(0, 180),
          })),
          members: t.members.map((m) => `${m.name} (${m.commitsCount} commits)`),
          deliverables: t.deliverables.map((d) => `${d.title}:${d.submitted ? "Yes" : "No"}`),
          similarityPct: t.similarityMaxPercent,
          integrityRisk: t.integrityRiskLevel,
        }));

        const includeOverview = chunkIdx === 0;
        const prompt = `Prepare formal academic marks report entries for "${input.projectTitle}" (${input.courseCode}${input.courseName ? ` - ${input.courseName}` : ""}, Batch ${input.batch}).
Project Type: ${input.projectType === "group" ? "Group Project" : "Individual Student Project"}
Report Scope: ${input.scope === "single" ? "Single Group/Person Marks Sheet" : `Cohort Marks Sheet (Batch ${chunkIdx + 1}/${chunks.length})`}
Finalized: ${input.isFinalized ? "Yes" : "No"}

EVALUATED DATA (DO NOT ALTER ANY NUMERIC MARKS):
${JSON.stringify(targetsForPrompt)}

TASK:
For each target in the exact order provided:
- "targetName": exact matching targetName
- "academicNarrative": 1-2 crisp formal sentences summarizing overall evaluation performance based strictly on their marks and summary
- "strengths": 1-2 concise plain-text strengths grounded in high-scoring criteria or deliverables
- "improvements": 1-2 concise plain-text actionable improvements grounded in lower-scoring criteria or missing deliverables
- "memberContributionNote": 1 concise sentence summarizing commit distribution across members (or individual commits)
- "criterionRemarks": array of concise 1-sentence remarks matching the EXACT order and length of that target's criteria array
${
  includeOverview
    ? `Also provide:
- "executiveOverview": 1-2 formal sentences summarizing this report
- "cohortInsights": 2-3 concise insight strings about overall performance/status
- "moderationNote": 1 formal verification sentence`
    : ""
}

JSON SCHEMA:
{
  ${
    includeOverview
      ? `"executiveOverview": "string",
  "cohortInsights": ["string"],
  "moderationNote": "string",`
      : ""
  }
  "targets": [
    {
      "targetName": "string",
      "academicNarrative": "string",
      "strengths": ["string"],
      "improvements": ["string"],
      "memberContributionNote": "string",
      "criterionRemarks": ["string"]
    }
  ]
}`;

        return callLiveGeminiJson<{
          executiveOverview?: string;
          cohortInsights?: string[];
          moderationNote?: string;
          targets?: any[];
        }>({
          contents: prompt,
          systemInstruction: MARKS_REPORT_SYSTEM_INSTRUCTION,
          models: FAST_GEMINI_MODELS,
          config: {
            temperature: 0.2,
            maxOutputTokens: 3200,
          },
          timeoutMs: 16_000,
        });
      })
    );

    const mergedTargets: Record<string, StructuredTargetReport> = { ...fallback.targets };
    const origByNorm = new Map<string, MarksPdfTargetInput>(
      input.targets.map((t) => [t.targetName.trim().toLowerCase(), t])
    );

    let modelUsed = chunkResults[0]?.model;
    let firstChunkData = chunkResults[0]?.data;

    for (const cr of chunkResults) {
      if (cr.model) modelUsed = cr.model;
      const aiTargets = cr.data?.targets;
      if (!Array.isArray(aiTargets)) continue;

      for (const aiT of aiTargets) {
        const rawKey = typeof aiT?.targetName === "string" ? aiT.targetName.trim() : "";
        const origInput =
          input.targets.find((t) => t.targetName === rawKey) ||
          origByNorm.get(rawKey.toLowerCase());
        if (!origInput) continue;

        const key = origInput.targetName;
        const base = mergedTargets[key];
        if (!base) continue;

        const remarks = Array.isArray(aiT.criterionRemarks)
          ? origInput.criteria.map((_, idx) => {
              const r = aiT.criterionRemarks[idx];
              return typeof r === "string" && r.trim() ? r.trim() : base.criterionRemarks[idx];
            })
          : base.criterionRemarks;

        mergedTargets[key] = {
          ...base,
          academicNarrative:
            typeof aiT.academicNarrative === "string" && aiT.academicNarrative.trim()
              ? aiT.academicNarrative.trim()
              : base.academicNarrative,
          strengths:
            Array.isArray(aiT.strengths) && aiT.strengths.length > 0
              ? aiT.strengths.filter((s: unknown) => typeof s === "string" && s.trim()).slice(0, 3)
              : base.strengths,
          improvements:
            Array.isArray(aiT.improvements) && aiT.improvements.length > 0
              ? aiT.improvements.filter((s: unknown) => typeof s === "string" && s.trim()).slice(0, 3)
              : base.improvements,
          memberContributionNote:
            typeof aiT.memberContributionNote === "string" && aiT.memberContributionNote.trim()
              ? aiT.memberContributionNote.trim()
              : base.memberContributionNote,
          criterionRemarks: remarks,
        };
      }
    }

    return {
      executiveOverview:
        typeof firstChunkData?.executiveOverview === "string" &&
        firstChunkData.executiveOverview.trim()
          ? firstChunkData.executiveOverview.trim()
          : fallback.executiveOverview,
      cohortInsights:
        Array.isArray(firstChunkData?.cohortInsights) && firstChunkData.cohortInsights.length > 0
          ? firstChunkData.cohortInsights
              .filter((s: unknown) => typeof s === "string" && s.trim())
              .slice(0, 4)
          : fallback.cohortInsights,
      moderationNote:
        typeof firstChunkData?.moderationNote === "string" && firstChunkData.moderationNote.trim()
          ? firstChunkData.moderationNote.trim()
          : fallback.moderationNote,
      targets: mergedTargets,
      generatedBy: "gemini",
      modelUsed,
    };
  } catch (err) {
    console.warn("[Marks Report AI] Falling back to deterministic report:", err);
    return fallback;
  }
}
