import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { verifySessionToken, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { saveStudentNotification } from "@/lib/notifications";
import { ProjectEvaluation, CriterionEvaluationScore } from "@/types/evaluation";

interface FinalizeCriterionInput {
  id?: string;
  criterionId?: string;
  criterionName: string;
  maxMarks: number;
  aiScore?: number;
  lecturerScore?: number;
  finalScore: number;
  explanation?: string;
  evidence?: unknown[];
  suggestions?: string[];
}

interface FinalizeEvaluationInput {
  id?: string;
  groupId: string;
  groupNumber?: number;
  groupName?: string;
  targetName?: string;
  rubricId?: string;
  rubricTitle?: string;
  version?: number;
  commitSha?: string;
  repoUrl?: string;
  aiModel?: string;
  summary?: string;
  lecturerComments?: string;
  requirementsCoverage?: Array<{
    requirement: string;
    status: "Implemented" | "Partial" | "Missing" | "Unable to verify";
    explanation: string;
  }>;
  generalSuggestions?: string[];
  evaluatedAt?: string;
  criterionScores: FinalizeCriterionInput[];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function ensureUuid(value?: string | null): string {
  if (value && UUID_REGEX.test(value.trim())) {
    return value.trim();
  }
  return randomUUID();
}

/**
 * POST /api/projects/[projectId]/finalize
 * Persists all evaluated group/student marks into Supabase (`project_evaluations`,
 * `evaluation_criterion_scores`, `project_groups`, `project_student_assignments`)
 * and marks the project as Archived / Past (`status = 'Archived'`, `is_past = true`)
 * so it moves into Evaluations & Marks -> Past projects.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId: rawProjectId } = await context.params;
    const projectId = decodeURIComponent(rawProjectId || "").trim();

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: "Project ID is required to finalize." },
        { status: 400 }
      );
    }

    const sessionToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = sessionToken ? await verifySessionToken(sessionToken) : null;
    if (session?.role === "student") {
      return NextResponse.json(
        { success: false, error: "Only lecturers or administrators can finalize project marks." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const rawEvaluations: FinalizeEvaluationInput[] = Array.isArray(body?.evaluations)
      ? body.evaluations
      : [];
    const lecturerName =
      typeof body?.lecturerName === "string" && body.lecturerName.trim()
        ? body.lecturerName.trim()
        : session?.name || "Lecturer";

    if (rawEvaluations.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "At least one evaluated group or student submission is required to finalize.",
        },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();

    // Normalize & bound every criterion score and compute deterministic totals server-side
    const normalizedEvaluations: ProjectEvaluation[] = rawEvaluations.map((ev, evIdx) => {
      const groupId = String(ev.groupId || "").trim();
      const groupName = String(ev.groupName || ev.targetName || `Group ${evIdx + 1}`).trim();
      const rawCriteria = Array.isArray(ev.criterionScores) ? ev.criterionScores : [];

      const criterionScores: CriterionEvaluationScore[] = rawCriteria.map((c, cIdx) => {
        const maxMarks = Math.max(0, Number(c.maxMarks) || 0);
        const rawFinal = Number(c.finalScore ?? c.lecturerScore ?? c.aiScore ?? 0);
        const finalScore = Math.max(
          0,
          Math.min(maxMarks, Math.round((Number.isFinite(rawFinal) ? rawFinal : 0) * 10) / 10)
        );
        const rawAi = Number(c.aiScore ?? finalScore);
        const aiScore = Math.max(
          0,
          Math.min(maxMarks, Math.round((Number.isFinite(rawAi) ? rawAi : finalScore) * 10) / 10)
        );
        const pct = maxMarks > 0 ? Math.round((finalScore / maxMarks) * 100) : 0;

        return {
          id: ensureUuid(c.id),
          criterionId: c.criterionId || `req-${cIdx}`,
          criterionName: String(c.criterionName || `Criterion ${cIdx + 1}`).trim(),
          maxMarks,
          aiScore,
          lecturerScore: finalScore,
          finalScore,
          percentage: pct,
          explanation: String(c.explanation || "").trim(),
          evidence: Array.isArray(c.evidence) ? (c.evidence as CriterionEvaluationScore["evidence"]) : [],
          suggestions: Array.isArray(c.suggestions) ? c.suggestions.map(String) : [],
        };
      });

      const totalScore =
        Math.round(criterionScores.reduce((sum, c) => sum + c.finalScore, 0) * 10) / 10;
      const maxScore =
        Math.round(criterionScores.reduce((sum, c) => sum + c.maxMarks, 0) * 10) / 10 || 100;
      const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;
      const summaryText = String(ev.lecturerComments || ev.summary || "").trim();

      return {
        id: ensureUuid(ev.id),
        projectId,
        groupId,
        groupNumber: ev.groupNumber,
        groupName,
        lecturerId: session?.id,
        lecturerName,
        rubricId: ev.rubricId || `rubric-${projectId}`,
        rubricTitle: ev.rubricTitle || "Project Evaluation Rubric",
        version: ev.version || 1,
        commitSha: ev.commitSha || "HEAD",
        repoUrl: ev.repoUrl || "",
        status: "published",
        totalScore,
        maxScore,
        percentage,
        aiModel: ev.aiModel || "gemini-3.5-flash-lite",
        summary: summaryText,
        lecturerComments: summaryText,
        criterionScores,
        requirementsCoverage: Array.isArray(ev.requirementsCoverage)
          ? ev.requirementsCoverage
          : [],
        generalSuggestions: Array.isArray(ev.generalSuggestions) ? ev.generalSuggestions : [],
        evaluatedAt: ev.evaluatedAt || now,
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      };
    });

    if (normalizedEvaluations.some((e) => !e.groupId)) {
      return NextResponse.json(
        { success: false, error: "Every evaluation entry must include a valid groupId." },
        { status: 400 }
      );
    }

    let savedToSupabase = false;
    const warnings: string[] = [];

    if (isSupabaseConfigured()) {
      const supabase = createAdminClient() || createClient();

      // 1. Fetch existing project metadata for notifications & verification
      const { data: projectRow, error: projFetchErr } = await supabase
        .from("projects")
        .select(
          "id, title, course_code, department_id, academic_year, semester, lecturer_name, admin_email"
        )
        .eq("id", projectId)
        .maybeSingle();

      if (projFetchErr) {
        warnings.push(`Project lookup warning: ${projFetchErr.message}`);
      }

      // 2. Persist every group/student evaluation & criterion breakdown
      for (const evaluation of normalizedEvaluations) {
        const aiScoreTotal =
          Math.round(evaluation.criterionScores.reduce((sum, c) => sum + c.aiScore, 0) * 10) / 10;

        // Reuse existing evaluation row ID if one already exists for (project_id, group_id, version)
        const { data: existingEval } = await supabase
          .from("project_evaluations")
          .select("id")
          .eq("project_id", projectId)
          .eq("group_id", evaluation.groupId)
          .eq("version", evaluation.version)
          .maybeSingle();

        const evalRowId = existingEval?.id || evaluation.id;
        evaluation.id = evalRowId;

        const fullEvalPayload: Record<string, unknown> = {
          id: evalRowId,
          project_id: projectId,
          group_id: evaluation.groupId,
          group_number: evaluation.groupNumber ?? null,
          group_name: evaluation.groupName || null,
          lecturer_name: evaluation.lecturerName || lecturerName,
          rubric_id: null,
          rubric_title: evaluation.rubricTitle || "Project Evaluation Rubric",
          version: evaluation.version,
          commit_sha: evaluation.commitSha || "HEAD",
          repo_url: evaluation.repoUrl || "",
          status: "published",
          total_score: evaluation.totalScore,
          ai_score: aiScoreTotal,
          max_score: evaluation.maxScore,
          percentage: evaluation.percentage,
          ai_model: evaluation.aiModel || "gemini-3.5-flash-lite",
          summary: evaluation.summary,
          requirements_coverage: evaluation.requirementsCoverage,
          general_suggestions: evaluation.generalSuggestions,
          lecturer_comments: evaluation.lecturerComments || evaluation.summary,
          evaluated_at: evaluation.evaluatedAt,
          published_at: now,
          updated_at: now,
        };

        let { error: evalUpsertErr } = await supabase
          .from("project_evaluations")
          .upsert(fullEvalPayload, { onConflict: "project_id,group_id,version" });

        // Fallback if optional migration columns (ai_score, group_number, etc.) are absent
        if (
          evalUpsertErr &&
          (evalUpsertErr.message?.includes("column") || evalUpsertErr.message?.includes("does not exist"))
        ) {
          const coreEvalPayload: Record<string, unknown> = {
            id: evalRowId,
            project_id: projectId,
            group_id: evaluation.groupId,
            lecturer_name: evaluation.lecturerName || lecturerName,
            rubric_id: null,
            version: evaluation.version,
            commit_sha: evaluation.commitSha || "HEAD",
            repo_url: evaluation.repoUrl || "",
            status: "published",
            total_score: evaluation.totalScore,
            max_score: evaluation.maxScore,
            percentage: evaluation.percentage,
            ai_model: evaluation.aiModel || "gemini-3.5-flash-lite",
            summary: evaluation.summary,
            lecturer_comments: evaluation.lecturerComments || evaluation.summary,
            evaluated_at: evaluation.evaluatedAt,
            published_at: now,
            updated_at: now,
          };
          const retryRes = await supabase
            .from("project_evaluations")
            .upsert(coreEvalPayload, { onConflict: "project_id,group_id,version" });
          evalUpsertErr = retryRes.error;
        }

        if (evalUpsertErr) {
          warnings.push(`project_evaluations (${evaluation.groupName}): ${evalUpsertErr.message}`);
        } else {
          savedToSupabase = true;

          // Replace criterion breakdown rows for this evaluation
          await supabase
            .from("evaluation_criterion_scores")
            .delete()
            .eq("evaluation_id", evalRowId);

          if (evaluation.criterionScores.length > 0) {
            const criteriaRows = evaluation.criterionScores.map((c) => ({
              id: ensureUuid(c.id),
              evaluation_id: evalRowId,
              criterion_id: null,
              criterion_name: c.criterionName,
              max_marks: c.maxMarks,
              ai_score: c.aiScore,
              lecturer_score: c.lecturerScore ?? c.finalScore,
              final_score: c.finalScore,
              percentage: c.percentage,
              explanation: c.explanation,
              suggestions: c.suggestions || [],
              evidence: c.evidence || [],
            }));
            const { error: critErr } = await supabase
              .from("evaluation_criterion_scores")
              .insert(criteriaRows);
            if (critErr) {
              warnings.push(
                `evaluation_criterion_scores (${evaluation.groupName}): ${critErr.message}`
              );
            }
          }
        }

        // Update project_groups evaluation_score & status (works for group projects & mirrored individual workspaces)
        const roundedScore = Math.round(evaluation.totalScore);
        const { data: updatedGroupRows, error: grpErr } = await supabase
          .from("project_groups")
          .update({
            evaluation_score: roundedScore,
            lecturer_evaluation_status: "published",
            status: "completed",
            progress: 100,
            updated_at: now,
          })
          .eq("id", evaluation.groupId)
          .select("id, workspace_id");

        let mirrorWorkspaceId: string | null =
          Array.isArray(updatedGroupRows) && updatedGroupRows[0]?.workspace_id
            ? String(updatedGroupRows[0].workspace_id)
            : null;

        if (grpErr && grpErr.message?.includes("lecturer_evaluation_status")) {
          const { data: fallbackGrpRows } = await supabase
            .from("project_groups")
            .update({
              evaluation_score: roundedScore,
              status: "completed",
              progress: 100,
              updated_at: now,
            })
            .eq("id", evaluation.groupId)
            .select("id, workspace_id");
          if (Array.isArray(fallbackGrpRows) && fallbackGrpRows[0]?.workspace_id) {
            mirrorWorkspaceId = String(fallbackGrpRows[0].workspace_id);
          }
        } else if (!grpErr) {
          savedToSupabase = true;
        }

        // Update project_student_assignments for individual projects (match by id or mirrored workspace_id)
        const asgnQuery = supabase
          .from("project_student_assignments")
          .update({
            evaluation_score: roundedScore,
            status: "completed",
            progress: 100,
            updated_at: now,
          })
          .eq("project_id", projectId);

        const { error: asgnErr } = mirrorWorkspaceId
          ? await asgnQuery.or(`id.eq.${evaluation.groupId},workspace_id.eq.${mirrorWorkspaceId}`)
          : await asgnQuery.eq("id", evaluation.groupId);

        if (!asgnErr) {
          savedToSupabase = true;
        }
      }

      // 3. Move the project to Past / Archived status in `projects`
      let { error: projUpdateErr } = await supabase
        .from("projects")
        .update({
          status: "Archived",
          is_past: true,
          updated_at: now,
        })
        .eq("id", projectId);

      if (
        projUpdateErr &&
        (projUpdateErr.message?.includes("is_past") || projUpdateErr.message?.includes("column"))
      ) {
        const retryProj = await supabase
          .from("projects")
          .update({
            status: "Archived",
            updated_at: now,
          })
          .eq("id", projectId);
        projUpdateErr = retryProj.error;
      }

      if (projUpdateErr) {
        return NextResponse.json(
          {
            success: false,
            error: `Failed to mark project as finalized in database: ${projUpdateErr.message}`,
          },
          { status: 500 }
        );
      }
      savedToSupabase = true;

      // 4. Record timeline activity & notify students
      await supabase.from("project_timeline_activities").insert({
        id: `act-fin-${projectId}-${Date.now()}`,
        project_id: projectId,
        activity_type: "feedback_given",
        user_name: lecturerName,
        user_role: "lecturer",
        action_text: `finalized evaluation marks for ${normalizedEvaluations.length} submission(s) and moved project to Past Projects`,
        target_text: projectRow?.title || projectId,
        created_at: now,
      });

      if (projectRow) {
        const batchStr = `${projectRow.academic_year || 1}.${projectRow.semester || 1}`;
        await saveStudentNotification(supabase, {
          category: "project",
          itemId: projectId,
          title: `Final Marks Published: ${projectRow.title}`,
          message: `${lecturerName} finalized all marks for ${projectRow.course_code || "your project"}.`,
          courseCode: projectRow.course_code || undefined,
          departmentId: projectRow.department_id || undefined,
          batch: batchStr,
          targetUrl: "/dashboard/projects",
          createdBy: lecturerName,
          adminEmail: projectRow.admin_email || undefined,
        });
      }
    }

    return NextResponse.json({
      success: true,
      savedToSupabase,
      projectId,
      projectStatus: "Archived",
      isPast: true,
      evaluations: normalizedEvaluations,
      warnings: warnings.length > 0 ? warnings : undefined,
    });
  } catch (error: unknown) {
    console.error("Finalize project error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Failed to finalize project marks.",
      },
      { status: 500 }
    );
  }
}
