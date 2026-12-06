import { callLiveGemini, getGeminiApiKey } from "./gemini-client";

export interface MarksPdfCriterionInput {
  title: string;
  maxMarks: number;
  awardedMarks: number;
  evidence?: string;
}

export interface MarksPdfMemberInput {
  name: string;
  commitsCount: number;
}

export interface MarksPdfDeliverableInput {
  title: string;
  kind: string;
  submitted: boolean;
}

export interface MarksPdfTargetInput {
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

/**
 * Uses Gemini AI to enrich and structure academic evaluation marks reports for groups or individual students,
 * while strictly preserving lecturer-approved numeric marks and falling back gracefully if unavailable.
 */
export async function generateStructuredMarksReport(
  input: MarksPdfProjectInput
): Promise<StructuredMarksReport> {
  const fallback = buildDeterministicMarksReport(input);
  const apiKey = getGeminiApiKey();
  if (!apiKey || input.targets.length === 0) {
    return fallback;
  }

  // Keep payload compact when cohorts are large so Gemini completes reliably and fast
  const targetsForPrompt = input.targets.slice(0, 20).map((t) => ({
    targetName: t.targetName,
    score: `${t.totalScore}/${t.maxScore} (${t.percentage}%)`,
    grade: fallback.targets[t.targetName]?.grade || "N/A",
    evaluated: t.evaluated,
    summary: (t.summary || "").slice(0, 350),
    criteria: t.criteria.map((c) => ({
      title: c.title,
      awarded: c.awardedMarks,
      max: c.maxMarks,
      evidence: (c.evidence || "").slice(0, 160),
    })),
    members: t.members.map((m) => `${m.name} (${m.commitsCount} commits)`),
    deliverables: t.deliverables.map((d) => `${d.title}:${d.submitted ? "Yes" : "No"}`),
    similarityPct: t.similarityMaxPercent,
    integrityRisk: t.integrityRiskLevel,
  }));

  const prompt = `You are an academic quality-assurance assistant preparing an official university marks report PDF for "${input.projectTitle}" (${input.courseCode}${input.courseName ? ` - ${input.courseName}` : ""}, Batch ${input.batch}).
Project Type: ${input.projectType === "group" ? "Group Project" : "Individual Student Project"}
Report Scope: ${input.scope === "single" ? "Individual Group/Person Sheet" : "Full Cohort Marks Report"}
Finalization Status: ${input.isFinalized ? "Finalized" : "In Review"}

EVALUATED DATA (DO NOT ALTER ANY NUMERIC MARKS OR GRADES):
${JSON.stringify(targetsForPrompt)}

TASK:
Produce concise, formal, well-structured university academic commentary for the PDF marks report:
1. "executiveOverview": 2-3 clear formal sentences summarizing overall performance and assessment outcomes.
2. "cohortInsights": 3 concise bullet takeaways (no bullet symbols) covering strengths, common technical gaps, and deliverable/integrity trends.
3. "moderationNote": 1 concise academic sign-off / moderation statement.
4. "targets": An array with one entry per target in the EXACT order given above, each containing:
   - "targetName": exact matching targetName
   - "academicNarrative": 2-3 polished formal sentences synthesizing the target's technical performance and grading rationale
   - "strengths": 2 concise specific strengths
   - "improvements": 2 concise actionable recommendations
   - "memberContributionNote": 1 concise observation on individual/team commit distribution (or individual effort)
   - "criterionRemarks": array of concise polished 1-sentence remarks matching the EXACT order and length of that target's criteria array.

RULES:
- Output ONLY strict valid JSON. No markdown, no code fences, no extra prose.
- Use plain ASCII punctuation only (no emojis, no bullet characters).
- Never invent code features or scores not supported by the input.

JSON SCHEMA:
{
  "executiveOverview": "string",
  "cohortInsights": ["string", "string", "string"],
  "moderationNote": "string",
  "targets": [
    {
      "targetName": "string",
      "academicNarrative": "string",
      "strengths": ["string", "string"],
      "improvements": ["string", "string"],
      "memberContributionNote": "string",
      "criterionRemarks": ["string"]
    }
  ]
}`;

  try {
    const result = await callLiveGemini({
      contents: prompt,
      models: ["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash"],
      config: {
        temperature: 0.2,
        responseMimeType: "application/json",
        maxOutputTokens: 2400,
      },
      timeoutMs: 14_000,
    });

    const raw = (result?.text || "").trim();
    const clean = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = JSON.parse(clean);
    const mergedTargets: Record<string, StructuredTargetReport> = { ...fallback.targets };

    if (Array.isArray(parsed?.targets)) {
      for (const aiT of parsed.targets) {
        const key = typeof aiT?.targetName === "string" ? aiT.targetName.trim() : "";
        const base = mergedTargets[key];
        const origInput = input.targets.find((t) => t.targetName === key);
        if (!base || !origInput) continue;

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
              ? aiT.strengths
                  .filter((s: unknown) => typeof s === "string" && s.trim())
                  .slice(0, 3)
              : base.strengths,
          improvements:
            Array.isArray(aiT.improvements) && aiT.improvements.length > 0
              ? aiT.improvements
                  .filter((s: unknown) => typeof s === "string" && s.trim())
                  .slice(0, 3)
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
        typeof parsed?.executiveOverview === "string" && parsed.executiveOverview.trim()
          ? parsed.executiveOverview.trim()
          : fallback.executiveOverview,
      cohortInsights:
        Array.isArray(parsed?.cohortInsights) && parsed.cohortInsights.length > 0
          ? parsed.cohortInsights
              .filter((s: unknown) => typeof s === "string" && s.trim())
              .slice(0, 4)
          : fallback.cohortInsights,
      moderationNote:
        typeof parsed?.moderationNote === "string" && parsed.moderationNote.trim()
          ? parsed.moderationNote.trim()
          : fallback.moderationNote,
      targets: mergedTargets,
      generatedBy: "gemini",
      modelUsed: result.model,
    };
  } catch (err) {
    console.warn("[Marks Report AI] Falling back to deterministic report:", err);
    return fallback;
  }
}
