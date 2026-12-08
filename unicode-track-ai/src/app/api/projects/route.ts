import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { saveStudentNotification } from "@/lib/notifications";
import { verifySessionToken, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { uploadProjectSpecificationDataUrl } from "@/lib/supabase/project-specification";
import { randomUUID } from "crypto";
import { Project } from "@/types/admin";
import { ProjectGroup, ProjectStudentAssignment } from "@/types/project";
import { ProjectEvaluation } from "@/types/evaluation";
import { sortGroupsAscending } from "@/lib/utils";

function fallbackMemberEmail(member: { email?: string; studentId?: string; fullName?: string }, idx: number): string {
  if (member.email && member.email.trim()) return member.email.trim().toLowerCase();
  const slug = (member.studentId || member.fullName || `member-${idx + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return `${slug || `member${idx + 1}`}@student.local`;
}

async function upsertGroupsAndAssignments(
  supabase: any,
  projectId: string,
  groups?: ProjectGroup[],
  assignments?: ProjectStudentAssignment[]
) {
  if (groups && groups.length > 0) {
    for (const grp of groups) {
      const groupId = grp.id || `grp-${projectId}-${grp.groupNumber}`;
      const { error: groupError } = await supabase.from("project_groups").upsert(
        {
          id: groupId,
          project_id: projectId,
          group_number: grp.groupNumber,
          group_name: grp.groupName,
          workspace_id: grp.workspaceId || `ws-${projectId}-${grp.groupNumber}`,
          repo_url: grp.repoUrl || null,
          repo_name: grp.repoName || null,
          repo_owner: grp.repoOwner || null,
          default_branch: grp.defaultBranch || "main",
          repo_status: grp.repoStatus || "disconnected",
          last_sync_at: grp.lastSyncAt || null,
          total_commits: grp.totalCommits || 0,
          status: grp.status || "active",
          progress: grp.progress || 0,
          proposal_status: grp.proposalStatus || "not_submitted",
          evaluation_score: grp.evaluationScore ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

      if (!groupError && grp.members && grp.members.length > 0) {
        for (let idx = 0; idx < grp.members.length; idx++) {
          const member = grp.members[idx];
          const email = fallbackMemberEmail(member, idx);
          await supabase.from("group_members").upsert(
            {
              id: `gm-${groupId}-${idx}-${email.replace(/[^a-z0-9]/g, "").slice(0, 20)}`,
              group_id: groupId,
              student_id: member.studentId || `std-${idx + 1}`,
              full_name: member.fullName || "Student",
              email,
              department: member.department || "",
              role: member.role || "Member",
              commits_count: member.commitsCount || 0,
            },
            { onConflict: "group_id,email" }
          );
        }
      }
    }
  }

  if (assignments && assignments.length > 0) {
    for (const asgn of assignments) {
      const asgnId = asgn.id || `asgn-${projectId}-${asgn.studentId}`;
      await supabase.from("project_student_assignments").upsert(
        {
          id: asgnId,
          project_id: projectId,
          student_id: asgn.studentId,
          student_email: (asgn.studentEmail || "").toLowerCase(),
          student_name: asgn.studentName,
          department_id: asgn.departmentId || null,
          academic_year: asgn.academicYear || 1,
          semester: asgn.semester || 1,
          workspace_id: asgn.workspaceId || `ws-ind-${projectId}-${asgn.studentId}`,
          repo_url: asgn.repoUrl || null,
          repo_name: asgn.repoName || null,
          repo_owner: asgn.repoOwner || null,
          default_branch: asgn.defaultBranch || "main",
          repo_status: asgn.repoStatus || "disconnected",
          last_sync_at: asgn.lastSyncAt || null,
          total_commits: asgn.totalCommits || 0,
          status: asgn.status || "active",
          progress: asgn.progress || 0,
          proposal_status: asgn.proposalStatus || "not_submitted",
          evaluation_score: asgn.evaluationScore ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    }
  }
}

/**
 * Server-side API endpoint for UniCodeTrack AI Projects and Academic Groups
 * POST /api/projects - Creates / updates a project and its academic groups in Supabase
 * GET /api/projects - Retrieves projects with role and assignment filtering
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      project,
      groups,
      assignments,
    }: {
      project: Project;
      groups?: ProjectGroup[];
      assignments?: ProjectStudentAssignment[];
    } = body;

    if (!project || !project.title || !project.courseCode || !project.departmentId) {
      return NextResponse.json(
        { success: false, error: "Project Title, Course Code, and Department are required." },
        { status: 400 }
      );
    }

    const projectId = project.id || `proj-${Date.now().toString(36)}`;
    const projectWithId: Project = {
      ...project,
      id: projectId,
      createdAt: project.createdAt || new Date().toISOString().split("T")[0],
    };

    let savedToSupabase = false;
    let supabaseError: string | null = null;

    if (isSupabaseConfigured()) {
      try {
        const supabase = createAdminClient() || createClient();

        // 1. Upsert project in Supabase
        const fullPayload: Record<string, unknown> = {
          id: projectId,
          title: projectWithId.title,
          description: projectWithId.description || "",
          type: projectWithId.type || "Group Project",
          project_type: projectWithId.type === "Individual Project" ? "individual" : "group",
          department_id: projectWithId.departmentId,
          course_code: projectWithId.courseCode,
          course_id: projectWithId.courseId || projectWithId.courseCode,
          academic_year: projectWithId.academicYear,
          semester: projectWithId.semester,
          start_at: projectWithId.startAt ? new Date(projectWithId.startAt).toISOString() : null,
          finish_at: projectWithId.finishAt ? new Date(projectWithId.finishAt).toISOString() : null,
          deadline: projectWithId.deadline ? new Date(projectWithId.deadline).toISOString() : null,
          requirements: projectWithId.requirements || projectWithId.requirementsContent || null,
          instructions: projectWithId.instructions || null,
          proposal_required: Boolean(projectWithId.proposalRequired),
          er_diagram_required: Boolean(projectWithId.erDiagramRequired),
          er_diagram_deadline: projectWithId.erDiagramDeadline ? new Date(projectWithId.erDiagramDeadline).toISOString() : null,
          database_required: Boolean(projectWithId.databaseRequired),
          database_requirements: projectWithId.databaseRequirements || null,
          github_required: projectWithId.githubRequired !== undefined ? Boolean(projectWithId.githubRequired) : true,
          final_report_required: Boolean(projectWithId.finalReportRequired),
          additional_requirements: projectWithId.additionalRequirements || null,
          assignment_source_type: projectWithId.assignmentSourceType || "none",
          assignment_file_path: projectWithId.assignmentFilePath || null,
          assignment_file_name: projectWithId.assignmentFileName || null,
          assignment_file_size: projectWithId.assignmentFileSize || null,
          assignment_text: projectWithId.assignmentText || null,
          assignment_processing_status: projectWithId.assignmentProcessingStatus || "not_uploaded",
          requirements_source: projectWithId.requirementsSource || "manual",
          requirements_content: projectWithId.requirementsContent || projectWithId.requirements || null,
          requirements_pdf_name:
            projectWithId.projectDescriptionFileName || projectWithId.requirementsPdfName || null,
          requirements_pdf_size:
            projectWithId.projectDescriptionFileSize || projectWithId.requirementsPdfSize || null,
          status: projectWithId.status || "Draft",
          lecturer_id: projectWithId.lecturerId || null,
          lecturer_name: projectWithId.lecturerName || null,
          database_design_config: projectWithId.databaseDesignConfig || null,
          deliverable_schedules: projectWithId.deliverableSchedules || null,
          admin_email: projectWithId.adminEmail || null,
          updated_at: new Date().toISOString(),
        };

        let { error: projectError } = await supabase.from("projects").upsert(fullPayload, { onConflict: "id" });

        // Safe fallback if some new columns are not yet executed in database
        if (projectError && (projectError.message?.includes("column") || projectError.message?.includes("does not exist"))) {
          console.warn("Supabase schema columns pending migration, falling back to core project payload:", projectError.message);
          const corePayload = {
            id: projectId,
            title: projectWithId.title,
            description: projectWithId.description || "",
            type: projectWithId.type || "Group Project",
            department_id: projectWithId.departmentId,
            course_code: projectWithId.courseCode,
            academic_year: projectWithId.academicYear,
            semester: projectWithId.semester,
            deadline: projectWithId.deadline ? new Date(projectWithId.deadline).toISOString() : null,
            requirements_source: projectWithId.requirementsSource || "manual",
            requirements_content: projectWithId.requirementsContent || projectWithId.requirements || null,
            requirements_pdf_name:
              projectWithId.projectDescriptionFileName || projectWithId.requirementsPdfName || null,
            requirements_pdf_size:
              projectWithId.projectDescriptionFileSize || projectWithId.requirementsPdfSize || null,
            status: projectWithId.status || "Draft",
            lecturer_id: projectWithId.lecturerId || null,
            lecturer_name: projectWithId.lecturerName || null,
            proposal_required: Boolean(projectWithId.proposalRequired),
            github_required: projectWithId.githubRequired !== undefined ? Boolean(projectWithId.githubRequired) : true,
            er_diagram_required: Boolean(projectWithId.erDiagramRequired),
            database_required: Boolean(projectWithId.databaseRequired),
            final_report_required: Boolean(projectWithId.finalReportRequired),
            database_design_config: projectWithId.databaseDesignConfig || null,
            updated_at: new Date().toISOString(),
          };
          const fallbackRes = await supabase.from("projects").upsert(corePayload, { onConflict: "id" });
          projectError = fallbackRes.error;
        }

        if (projectError) {
          console.warn("Supabase project insert warning:", projectError);
          supabaseError = projectError.message;
        } else {
          savedToSupabase = true;

          // Persist uploaded specification document bytes in private Storage bucket
          if (projectWithId.projectDescriptionPdfUrl?.startsWith("data:")) {
            const specName =
              projectWithId.projectDescriptionFileName ||
              projectWithId.requirementsPdfName ||
              `${projectWithId.title.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;
            await uploadProjectSpecificationDataUrl(
              supabase,
              projectId,
              specName,
              projectWithId.projectDescriptionPdfUrl
            );
          }

          // 2. Upsert academic groups and student assignments in Supabase if provided
          await upsertGroupsAndAssignments(supabase, projectId, groups, assignments);

          if (
            projectWithId.status === "Published" ||
            (projectWithId.status as string) === "Active"
          ) {
            const batchStr = `${projectWithId.academicYear || 1}.${projectWithId.semester || 1}`;
            await saveStudentNotification(supabase, {
              category: "project",
              itemId: projectId,
              title: `New Project: ${projectWithId.title}`,
              message: `${projectWithId.lecturerName || "Your lecturer"} published ${projectWithId.courseCode} project for Batch ${batchStr}.`,
              courseCode: projectWithId.courseCode,
              departmentId: projectWithId.departmentId,
              batch: batchStr,
              targetUrl: "/dashboard/projects",
              createdBy: projectWithId.lecturerName || "Lecturer",
              adminEmail: projectWithId.adminEmail,
            });
          }
        }
      } catch (err: any) {
        console.warn("Error persisting to Supabase:", err);
        supabaseError = err.message || "Failed to persist to Supabase.";
      }
    }

    return NextResponse.json({
      success: true,
      project: projectWithId,
      groups: groups || [],
      savedToSupabase,
      message: savedToSupabase
        ? "Project and academic groups saved to Supabase database successfully!"
        : "Project saved successfully (local data mode).",
      warning: supabaseError || undefined,
    });
  } catch (error: any) {
    console.error("API /api/projects error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Server error creating project." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const courseCode = searchParams.get("courseCode");
    const lecturerId = searchParams.get("lecturerId");
    const lecturerEmail = searchParams.get("lecturerEmail")?.toLowerCase().trim();
    const studentEmail = searchParams.get("studentEmail");
    const academicYear = searchParams.get("academicYear");
    const departmentId = searchParams.get("departmentId");

    if (isSupabaseConfigured()) {
      const sessionToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
      const session = sessionToken ? await verifySessionToken(sessionToken) : null;

      const supabase = createAdminClient() || createClient();
      let query = supabase.from("projects").select("*");

      if (session?.facultyId) {
        query = query.eq("faculty_id", session.facultyId);
      } else if (session?.adminEmail) {
        query = query.eq("admin_email", session.adminEmail.trim().toLowerCase());
      }

      if (courseCode && courseCode !== "all") {
        query = query.eq("course_code", courseCode);
      }
      if (departmentId && departmentId !== "all") {
        query = query.eq("department_id", departmentId);
      }
      if (academicYear && academicYear !== "all") {
        query = query.eq("academic_year", parseInt(academicYear, 10));
      }
      if (lecturerId) {
        query = query.eq("lecturer_id", lecturerId);
      }

      const { data: dbProjects, error } = await query;
      if (!error && dbProjects) {
        let filteredProjects = dbProjects;

        // Security check for lecturer persona: only return projects assigned to this faculty
        if (lecturerEmail) {
          const { data: lec } = await supabase
            .from("lecturers")
            .select("id, name, email, assigned_courses")
            .eq("email", lecturerEmail)
            .single();

          if (lec) {
            filteredProjects = dbProjects.filter((p: any) => {
              const matchesId = p.lecturer_id === lec.id;
              const matchesName = p.lecturer_name && p.lecturer_name.toLowerCase() === lec.name.toLowerCase();
              const matchesCourse =
                Array.isArray(lec.assigned_courses) &&
                lec.assigned_courses.includes(p.course_code);
              return matchesId || matchesName || matchesCourse;
            });
          }
        }

        // Fetch group records, group members, and student assignments for each project
        const projectIds = filteredProjects.map((p: any) => p.id);
        const groupCountsMap: Record<string, number> = {};
        const assignmentCountsMap: Record<string, number> = {};
        let formattedGroups: ProjectGroup[] = [];
        let formattedAssignments: ProjectStudentAssignment[] = [];
        let formattedEvaluations: ProjectEvaluation[] = [];

        if (projectIds.length > 0) {
          const [{ data: dbGroups }, { data: dbAssignments }, { data: dbEvaluations }] = await Promise.all([
            supabase
              .from("project_groups")
              .select("*")
              .in("project_id", projectIds)
              .order("group_number", { ascending: true }),
            supabase
              .from("project_student_assignments")
              .select("*")
              .in("project_id", projectIds),
            supabase
              .from("project_evaluations")
              .select("*")
              .in("project_id", projectIds),
          ]);

          const evalIds = (dbEvaluations || []).map((e: any) => e.id).filter(Boolean);
          const criteriaByEval: Record<string, any[]> = {};
          if (evalIds.length > 0) {
            const { data: dbCriteria } = await supabase
              .from("evaluation_criterion_scores")
              .select("*")
              .in("evaluation_id", evalIds);
            for (const c of dbCriteria || []) {
              if (!criteriaByEval[c.evaluation_id]) criteriaByEval[c.evaluation_id] = [];
              criteriaByEval[c.evaluation_id].push({
                id: c.id,
                criterionId: c.criterion_id || c.id,
                criterionName: c.criterion_name,
                maxMarks: Number(c.max_marks) || 0,
                aiScore: Number(c.ai_score) || 0,
                lecturerScore: c.lecturer_score != null ? Number(c.lecturer_score) : Number(c.final_score) || 0,
                finalScore: Number(c.final_score) || 0,
                percentage: Number(c.percentage) || 0,
                explanation: c.explanation || "",
                evidence: Array.isArray(c.evidence) ? c.evidence : [],
                suggestions: Array.isArray(c.suggestions) ? c.suggestions : [],
              });
            }
          }

          if (dbEvaluations && dbEvaluations.length > 0) {
            formattedEvaluations = dbEvaluations.map((ev: any) => ({
              id: ev.id,
              projectId: ev.project_id,
              groupId: ev.group_id,
              groupNumber: ev.group_number ?? undefined,
              groupName: ev.group_name ?? undefined,
              lecturerId: ev.lecturer_id ?? undefined,
              lecturerName: ev.lecturer_name ?? undefined,
              rubricId: ev.rubric_id || `rubric-${ev.project_id}`,
              rubricTitle: ev.rubric_title ?? undefined,
              version: ev.version || 1,
              commitSha: ev.commit_sha || "HEAD",
              repoUrl: ev.repo_url || "",
              status: ev.status || "not_evaluated",
              totalScore: Number(ev.total_score) || 0,
              maxScore: Number(ev.max_score) || 100,
              percentage: Number(ev.percentage) || 0,
              aiModel: ev.ai_model || "gemini-3.5-flash-lite",
              summary: ev.summary || "",
              gitTelemetryAnalysis: ev.git_telemetry_analysis ?? undefined,
              criterionScores: criteriaByEval[ev.id] || [],
              requirementsCoverage: Array.isArray(ev.requirements_coverage) ? ev.requirements_coverage : [],
              generalSuggestions: Array.isArray(ev.general_suggestions) ? ev.general_suggestions : [],
              lecturerComments: ev.lecturer_comments || ev.summary || "",
              evaluatedAt: ev.evaluated_at || ev.created_at || new Date().toISOString(),
              publishedAt: ev.published_at ?? undefined,
              createdAt: ev.created_at || new Date().toISOString(),
              updatedAt: ev.updated_at || new Date().toISOString(),
            }));
          }

          const groupIds = (dbGroups || []).map((g: any) => g.id);
          const membersByGroup: Record<string, any[]> = {};
          if (groupIds.length > 0) {
            const { data: dbMembers } = await supabase
              .from("group_members")
              .select("*")
              .in("group_id", groupIds);
            for (const m of dbMembers || []) {
              if (!membersByGroup[m.group_id]) membersByGroup[m.group_id] = [];
              membersByGroup[m.group_id].push({
                studentId: m.student_id,
                fullName: m.full_name,
                email: m.email,
                department: m.department || "",
                role: m.role || "Member",
                commitsCount: m.commits_count || 0,
              });
            }
          }

          if (dbGroups) {
            formattedGroups = sortGroupsAscending(
              dbGroups.map((g: any) => {
                groupCountsMap[g.project_id] = (groupCountsMap[g.project_id] || 0) + 1;
                return {
                  id: g.id,
                  projectId: g.project_id,
                  groupNumber: g.group_number,
                  groupName: g.group_name,
                  workspaceId: g.workspace_id,
                  repoUrl: g.repo_url || undefined,
                  repoName: g.repo_name || undefined,
                  repoOwner: g.repo_owner || undefined,
                  defaultBranch: g.default_branch || "main",
                  repoStatus: g.repo_status || "disconnected",
                  lastSyncAt: g.last_sync_at || undefined,
                  totalCommits: g.total_commits || 0,
                  status: g.status || "active",
                  progress: g.progress || 0,
                  proposalStatus: g.proposal_status || "not_submitted",
                  evaluationStatus:
                    g.lecturer_evaluation_status ||
                    (g.status === "completed" && g.evaluation_score != null ? "published" : undefined),
                  evaluationScore: g.evaluation_score ?? undefined,
                  members: membersByGroup[g.id] || [],
                  createdAt: g.created_at || new Date().toISOString(),
                };
              })
            );
          }

          if (dbAssignments) {
            formattedAssignments = dbAssignments.map((a: any) => {
              assignmentCountsMap[a.project_id] = (assignmentCountsMap[a.project_id] || 0) + 1;
              return {
                id: a.id,
                projectId: a.project_id,
                studentId: a.student_id,
                studentEmail: a.student_email,
                studentName: a.student_name,
                departmentId: a.department_id || "",
                academicYear: a.academic_year || 1,
                semester: a.semester || 1,
                workspaceId: a.workspace_id,
                repoUrl: a.repo_url || undefined,
                repoName: a.repo_name || undefined,
                repoOwner: a.repo_owner || undefined,
                defaultBranch: a.default_branch || "main",
                repoStatus: a.repo_status || "disconnected",
                lastSyncAt: a.last_sync_at || undefined,
                totalCommits: a.total_commits || 0,
                status: a.status || "active",
                progress: a.progress || 0,
                proposalStatus: a.proposal_status || "not_submitted",
                evaluationStatus:
                  a.status === "completed" && a.evaluation_score != null ? "published" : undefined,
                evaluationScore: a.evaluation_score ?? undefined,
                createdAt: a.created_at || new Date().toISOString(),
              };
            });
          }
        }

        const formattedProjects: Project[] = filteredProjects.map((p: any) => ({
          id: p.id,
          title: p.title,
          description: p.description,
          type: p.type || (p.project_type === "individual" ? "Individual Project" : "Group Project"),
          projectType: p.project_type || (p.type === "Individual Project" ? "individual" : "group"),
          departmentId: p.department_id,
          courseCode: p.course_code,
          courseId: p.course_id || p.course_code,
          academicYear: p.academic_year,
          semester: p.semester,
          startAt: p.start_at,
          finishAt: p.finish_at || p.deadline,
          deadline: p.deadline,
          instructions: p.instructions,
          requirements: p.requirements || p.requirements_content,
          proposalRequired: Boolean(p.proposal_required),
          erDiagramRequired: Boolean(p.er_diagram_required),
          erDiagramDeadline: p.er_diagram_deadline,
          databaseRequired: Boolean(p.database_required),
          databaseRequirements: p.database_requirements,
          githubRequired: p.github_required !== undefined ? Boolean(p.github_required) : true,
          finalReportRequired: Boolean(p.final_report_required),
          additionalRequirements: p.additional_requirements,
          assignmentSourceType: p.assignment_source_type || "none",
          assignmentFilePath: p.assignment_file_path,
          assignmentFileName: p.assignment_file_name,
          assignmentFileSize: p.assignment_file_size,
          assignmentText: p.assignment_text,
          assignmentProcessingStatus: p.assignment_processing_status || "not_uploaded",
          requirementsSource: p.requirements_source || "manual",
          requirementsContent: p.requirements_content || p.requirements,
          requirementsPdfName: p.requirements_pdf_name,
          requirementsPdfSize: p.requirements_pdf_size,
          projectDescriptionFileName: p.requirements_pdf_name || undefined,
          projectDescriptionFileSize: p.requirements_pdf_size || undefined,
          projectDescriptionPdfUrl: p.requirements_pdf_name
            ? `/api/projects/specification-file?projectId=${encodeURIComponent(p.id)}`
            : undefined,
          status: p.status,
          isPast: Boolean(p.is_past),
          lecturerId: p.lecturer_id,
          lecturerName: p.lecturer_name,
          adminEmail: p.admin_email || undefined,
          databaseDesignConfig: p.database_design_config,
          deliverableSchedules: p.deliverable_schedules || undefined,
          groupCount: groupCountsMap[p.id] || 0,
          assignedStudentCount: assignmentCountsMap[p.id] || 0,
          createdAt: p.created_at?.split("T")[0] || new Date().toISOString().split("T")[0],
        }));

        return NextResponse.json({
          success: true,
          projects: formattedProjects,
          groups: formattedGroups,
          assignments: formattedAssignments,
          evaluations: formattedEvaluations,
          source: "supabase",
        });
      }
    }

    return NextResponse.json({
      success: true,
      projects: [],
      source: "local",
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch projects." },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/projects?id=... - Deletes a project and cascades child groups/assignments
 */
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let projectId = searchParams.get("id");

    if (!projectId) {
      try {
        const body = await req.json();
        projectId = body.id;
      } catch { }
    }

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: "Project ID is required for deletion." },
        { status: 400 }
      );
    }

    let deletedFromSupabase = false;
    let supabaseError: string | null = null;

    if (isSupabaseConfigured()) {
      try {
        const supabase = createAdminClient() || createClient();

        // 1. Find child groups to safely cascade delete members
        const { data: dbGroups } = await supabase
          .from("project_groups")
          .select("id")
          .eq("project_id", projectId);

        if (dbGroups && dbGroups.length > 0) {
          const groupIds = dbGroups.map((g) => g.id);
          await supabase.from("group_members").delete().in("group_id", groupIds);
        }

        // 2. Delete groups, assignments, and the project record
        await supabase.from("project_groups").delete().eq("project_id", projectId);
        await supabase.from("project_student_assignments").delete().eq("project_id", projectId);
        const { error } = await supabase.from("projects").delete().eq("id", projectId);

        if (error) {
          supabaseError = error.message;
        } else {
          deletedFromSupabase = true;
        }
      } catch (err: any) {
        supabaseError = err?.message || "Failed to delete project from Supabase.";
      }
    }

    return NextResponse.json({
      success: true,
      deletedId: projectId,
      deletedFromSupabase,
      message: deletedFromSupabase
        ? "Project and associated groups deleted from database."
        : "Project deleted successfully (local mode).",
      warning: supabaseError || undefined,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete project." },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/projects - Updates a project in the database
 */
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const project = body.project || body;
    const projectId = project.id || body.id;

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: "Project ID is required for update." },
        { status: 400 }
      );
    }

    let updatedInSupabase = false;
    let supabaseError: string | null = null;

    if (isSupabaseConfigured()) {
      try {
        const supabase = createAdminClient() || createClient();

        const updatePayload: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        };

        if (project.title !== undefined) updatePayload.title = project.title;
        if (project.description !== undefined) updatePayload.description = project.description;
        if (project.academicYear !== undefined) updatePayload.academic_year = project.academicYear;
        if (project.semester !== undefined) updatePayload.semester = project.semester;
        if (project.startAt !== undefined) updatePayload.start_at = project.startAt ? new Date(project.startAt).toISOString() : null;
        if (project.finishAt !== undefined) updatePayload.finish_at = project.finishAt ? new Date(project.finishAt).toISOString() : null;
        if (project.deadline !== undefined) updatePayload.deadline = project.deadline ? new Date(project.deadline).toISOString() : null;
        if (project.status !== undefined) updatePayload.status = project.status;
        if (project.requirements !== undefined) updatePayload.requirements = project.requirements;
        if (project.requirementsContent !== undefined) updatePayload.requirements_content = project.requirementsContent;
        if (project.requirementsSource !== undefined) updatePayload.requirements_source = project.requirementsSource;
        if (project.instructions !== undefined) updatePayload.instructions = project.instructions;
        if (project.proposalRequired !== undefined) updatePayload.proposal_required = project.proposalRequired;
        if (project.erDiagramRequired !== undefined) updatePayload.er_diagram_required = project.erDiagramRequired;
        if (project.databaseRequired !== undefined) updatePayload.database_required = project.databaseRequired;
        if (project.githubRequired !== undefined) updatePayload.github_required = project.githubRequired;
        if (project.finalReportRequired !== undefined) updatePayload.final_report_required = project.finalReportRequired;
        if (project.additionalRequirements !== undefined) updatePayload.additional_requirements = project.additionalRequirements;
        if (project.deliverableSchedules !== undefined) updatePayload.deliverable_schedules = project.deliverableSchedules;
        if (project.projectDescriptionFileName !== undefined || project.requirementsPdfName !== undefined) {
          updatePayload.requirements_pdf_name = project.projectDescriptionFileName || project.requirementsPdfName || null;
        }
        if (project.projectDescriptionFileSize !== undefined || project.requirementsPdfSize !== undefined) {
          updatePayload.requirements_pdf_size = project.projectDescriptionFileSize || project.requirementsPdfSize || null;
        }

        const { error } = await supabase.from("projects").update(updatePayload).eq("id", projectId);

        if (!error && project.projectDescriptionPdfUrl?.startsWith("data:")) {
          const specName =
            project.projectDescriptionFileName ||
            project.requirementsPdfName ||
            `${(project.title || "Project").replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;
          await uploadProjectSpecificationDataUrl(
            supabase,
            projectId,
            specName,
            project.projectDescriptionPdfUrl
          );
        }

        if (error) {
          // Fallback if some schema columns are pending migration
          const { error: fallbackErr } = await supabase
            .from("projects")
            .update({
              title: project.title,
              description: project.description,
              deadline: project.deadline ? new Date(project.deadline).toISOString() : null,
              status: project.status,
              updated_at: new Date().toISOString(),
            })
            .eq("id", projectId);

          if (fallbackErr) {
            supabaseError = fallbackErr.message;
          } else {
            updatedInSupabase = true;
          }
        } else {
          updatedInSupabase = true;
        }

        if (Array.isArray(body.groups) || Array.isArray(body.assignments)) {
          await upsertGroupsAndAssignments(supabase, projectId, body.groups, body.assignments);
        }

        if (
          updatedInSupabase &&
          (project.status === "Published" || project.status === "Active")
        ) {
          const { data: fullProj } = await supabase
            .from("projects")
            .select("*")
            .eq("id", projectId)
            .maybeSingle();
          if (fullProj) {
            const batchStr = `${fullProj.academic_year || 1}.${fullProj.semester || 1}`;
            await saveStudentNotification(supabase, {
              category: "project",
              itemId: projectId,
              title: `New Project: ${fullProj.title}`,
              message: `${fullProj.lecturer_name || "Your lecturer"} published ${fullProj.course_code || ""} project for Batch ${batchStr}.`,
              courseCode: fullProj.course_code || undefined,
              departmentId: fullProj.department_id || undefined,
              batch: batchStr,
              targetUrl: "/dashboard/projects",
              createdBy: fullProj.lecturer_name || "Lecturer",
              adminEmail: fullProj.admin_email || undefined,
            });
          }
        }
      } catch (err: any) {
        supabaseError = err?.message || "Failed to update project in Supabase.";
      }
    }

    return NextResponse.json({
      success: true,
      projectId,
      updatedInSupabase,
      message: updatedInSupabase
        ? "Project updated in database successfully."
        : "Project updated successfully (local mode).",
      warning: supabaseError || undefined,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update project." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/projects - Syncs group repo connection, deliverables, or evaluation scores to Supabase
 */
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      projectId,
      group,
      assignment,
      requirementsContent,
      requirements,
      evaluationScore,
      evaluationStatus,
      groupId,
      evaluation,
    } = body;

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ success: true, updatedInSupabase: false });
    }

    const supabase = createAdminClient() || createClient();

    if (projectId && (requirementsContent !== undefined || requirements !== undefined)) {
      const reqUpdate: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (requirementsContent !== undefined) reqUpdate.requirements_content = requirementsContent;
      if (requirements !== undefined) reqUpdate.requirements = requirements;
      await supabase.from("projects").update(reqUpdate).eq("id", projectId);
    }

    if (group && group.id) {
      await upsertGroupsAndAssignments(supabase, group.projectId || projectId, [group], undefined);
    } else if (groupId && (evaluationScore !== undefined || evaluationStatus !== undefined)) {
      const nowIso = new Date().toISOString();
      const evalUpdate: Record<string, unknown> = {
        updated_at: nowIso,
      };
      if (evaluationScore !== undefined) evalUpdate.evaluation_score = Math.round(Number(evaluationScore));
      if (evaluationStatus !== undefined) evalUpdate.lecturer_evaluation_status = evaluationStatus;
      const { data: updatedGrp } = await supabase
        .from("project_groups")
        .update(evalUpdate)
        .eq("id", groupId)
        .select("workspace_id");

      const asgnUpdate: Record<string, unknown> = { updated_at: nowIso };
      if (evaluationScore !== undefined) asgnUpdate.evaluation_score = Math.round(Number(evaluationScore));
      if (evaluationStatus === "published") asgnUpdate.status = "completed";
      const wsId = Array.isArray(updatedGrp) && updatedGrp[0]?.workspace_id ? String(updatedGrp[0].workspace_id) : null;
      if (projectId) {
        const q = supabase.from("project_student_assignments").update(asgnUpdate).eq("project_id", projectId);
        await (wsId ? q.or(`id.eq.${groupId},workspace_id.eq.${wsId}`) : q.eq("id", groupId));
      } else {
        await supabase.from("project_student_assignments").update(asgnUpdate).eq("id", groupId);
      }
    }

    if (evaluation && evaluation.projectId && evaluation.groupId) {
      const nowIso = new Date().toISOString();
      const version = Number(evaluation.version) || 1;
      const { data: existingEval } = await supabase
        .from("project_evaluations")
        .select("id")
        .eq("project_id", evaluation.projectId)
        .eq("group_id", evaluation.groupId)
        .eq("version", version)
        .maybeSingle();

      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      const evalRowId = existingEval?.id || (uuidRe.test(String(evaluation.id || "")) ? evaluation.id : randomUUID());
      const critScores = Array.isArray(evaluation.criterionScores) ? evaluation.criterionScores : [];
      const aiScoreTotal = Math.round(critScores.reduce((s: number, c: any) => s + (Number(c.aiScore) || 0), 0) * 10) / 10;

      const { error: evalErr } = await supabase.from("project_evaluations").upsert(
        {
          id: evalRowId,
          project_id: evaluation.projectId,
          group_id: evaluation.groupId,
          group_number: evaluation.groupNumber ?? null,
          group_name: evaluation.groupName ?? null,
          lecturer_name: evaluation.lecturerName ?? null,
          rubric_id: null,
          rubric_title: evaluation.rubricTitle ?? null,
          version,
          commit_sha: evaluation.commitSha || "HEAD",
          repo_url: evaluation.repoUrl || "",
          status: evaluation.status || "ai_completed",
          total_score: Number(evaluation.totalScore) || 0,
          ai_score: aiScoreTotal,
          max_score: Number(evaluation.maxScore) || 100,
          percentage: Number(evaluation.percentage) || 0,
          ai_model: evaluation.aiModel || "gemini-3.5-flash-lite",
          summary: evaluation.summary || "",
          requirements_coverage: evaluation.requirementsCoverage || [],
          general_suggestions: evaluation.generalSuggestions || [],
          lecturer_comments: evaluation.lecturerComments || evaluation.summary || "",
          evaluated_at: evaluation.evaluatedAt || nowIso,
          published_at: evaluation.publishedAt || null,
          updated_at: nowIso,
        },
        { onConflict: "project_id,group_id,version" }
      );

      if (!evalErr && critScores.length > 0) {
        await supabase.from("evaluation_criterion_scores").delete().eq("evaluation_id", evalRowId);
        await supabase.from("evaluation_criterion_scores").insert(
          critScores.map((c: any) => ({
            id: uuidRe.test(String(c.id || "")) ? c.id : randomUUID(),
            evaluation_id: evalRowId,
            criterion_id: null,
            criterion_name: c.criterionName || "Criterion",
            max_marks: Number(c.maxMarks) || 0,
            ai_score: Number(c.aiScore) || 0,
            lecturer_score: c.lecturerScore != null ? Number(c.lecturerScore) : Number(c.finalScore) || 0,
            final_score: Number(c.finalScore) || 0,
            percentage: Number(c.percentage) || 0,
            explanation: c.explanation || "",
            suggestions: Array.isArray(c.suggestions) ? c.suggestions : [],
            evidence: Array.isArray(c.evidence) ? c.evidence : [],
          }))
        );
      }
    }

    if (assignment && assignment.id) {
      await upsertGroupsAndAssignments(
        supabase,
        assignment.projectId || projectId,
        undefined,
        [assignment]
      );
    }

    return NextResponse.json({ success: true, updatedInSupabase: true });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to patch project workspace state." },
      { status: 500 }
    );
  }
}


