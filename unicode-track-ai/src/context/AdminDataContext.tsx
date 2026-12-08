"use client";

import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import { Department, Course, Lecturer, Student, ActivityLog, Project } from "@/types/admin";
import { ProjectGroup, ProjectTimelineActivity, ProposalSubmission, LecturerFeedback, GitHubCommit, GitHubBranch, ProjectStudentAssignment } from "@/types/project";
import { EvaluationRubric, ProjectEvaluation, DEFAULT_ACADEMIC_RUBRIC_CRITERIA } from "@/types/evaluation";
import {
  ERDiagramSubmission,
  ERDiagramAIAnalysis,
  ERLecturerFeedback,
  DEFAULT_ER_DIAGRAM_RUBRIC,
  ProjectDatabaseDesignConfig,
} from "@/types/er-diagram";
import { getDemoCProjectCommits } from "@/services/github/client";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { normalizeDepartmentId } from "@/lib/departmentUtils";
import { sortGroupsAscending } from "@/lib/utils";

interface AdminDataContextType {
  departments: Department[];
  courses: Course[];
  lecturers: Lecturer[];
  students: Student[];
  activities: ActivityLog[];
  addDepartment: (name: string) => { success: boolean; error?: string };
  editDepartment: (id: string, name: string) => { success: boolean; error?: string };
  deleteDepartment: (id: string) => void;
  addCourse: (code: string, name: string, departmentId?: string, academicYear?: 1 | 2 | 3 | 4, semester?: 1 | 2) => { success: boolean; error?: string };
  editCourse: (id: string, code: string, name: string, departmentId?: string, academicYear?: 1 | 2 | 3 | 4, semester?: 1 | 2) => { success: boolean; error?: string };
  deleteCourse: (id: string) => void;
  getCoursesForStudent: (studentEmail?: string) => Course[];
  addLecturer: (data: {
    name: string;
    email: string;
    position: "Senior" | "Probationary";
    departmentId?: string;
    assignedCourses: string[];
  }) => { success: boolean; lecturer?: Lecturer; error?: string };
  editLecturer: (id: string, updates: Partial<Lecturer>) => { success: boolean; error?: string };
  toggleLecturerStatus: (id: string) => void;
  deleteLecturer: (id: string) => void;
  changeLecturerPassword: (email: string, newPass: string, skipRemoteSync?: boolean) => boolean;
  findLecturerByEmail: (email: string) => Lecturer | undefined;

  // Student Management
  addStudent: (data: {
    studentId?: string;
    fullName: string;
    email: string;
    departmentId: string;
    academicYear: 1 | 2 | 3 | 4;
    semester: 1 | 2;
    defaultPassword?: string;
  }) => { success: boolean; student?: Student; error?: string };
  editStudent: (
    id: string,
    updates: Partial<Omit<Student, "id" | "createdAt">>
  ) => { success: boolean; error?: string };
  toggleStudentStatus: (id: string) => void;
  deleteStudent: (id: string) => void;
  findStudentByEmail: (email: string) => Student | undefined;
  changeStudentPassword: (email: string, newPass: string, skipRemoteSync?: boolean) => boolean;
  isEmailTakenGlobally: (
    email: string,
    exclude?: { type: "student" | "lecturer" | "admin"; id?: string }
  ) => { taken: boolean; existingRole?: string; message?: string };

  // Project Management (Lecturer & Admin)
  projects: Project[];
  addProject: (
    data: Omit<Project, "id" | "createdAt">,
    initialProjectGroups?: ProjectGroup[]
  ) => { success: boolean; project?: Project; error?: string };
  editProject: (id: string, updates: Partial<Project>) => { success: boolean; error?: string };
  publishProject: (id: string) => void;
  archiveProject: (id: string) => void;
  deleteProject: (id: string) => void;
  getProjectsForStudent: (studentEmail?: string) => Project[];
  getStudentAssignedGroup: (projectId: string, studentEmail?: string) => ProjectGroup | undefined;

  // Academic Group Workspaces & GitHub Integration
  groups: ProjectGroup[];
  addGroup: (data: Omit<ProjectGroup, "id" | "createdAt">) => { success: boolean; group?: ProjectGroup };
  setProjectGroups: (projectId: string, newGroups: ProjectGroup[]) => void;
  updateGroup: (id: string, updates: Partial<ProjectGroup>) => { success: boolean };

  // Individual Student Personal Workspaces
  studentAssignments: ProjectStudentAssignment[];
  setProjectStudentAssignments: (projectId: string, assignments: ProjectStudentAssignment[]) => void;
  getStudentAssignment: (projectId: string, studentEmail?: string) => ProjectStudentAssignment | undefined;
  getAssignmentsForProject: (projectId: string) => ProjectStudentAssignment[];
  connectRepoToGroup: (
    groupId: string,
    repoUrl: string,
    uploader?: { name: string; studentId?: string }
  ) => Promise<{ success: boolean; error?: string }>;
  submitGroupDeliverable: (
    groupId: string,
    deliverable: {
      type: "repo" | "proposal" | "er_diagram" | "final_report" | "other";
      title: string;
      fileName?: string;
      fileUrl?: string;
      repoUrl?: string;
      uploadedBy?: string;
      uploadedByStudentId?: string;
    }
  ) => { success: boolean; error?: string };
  syncGroupRepo: (groupId: string) => Promise<{ success: boolean; error?: string }>;
  submitProposal: (
    groupId: string,
    data: {
      title: string;
      description: string;
      fileName: string;
      fileSize: string;
      submittedBy: string;
      submittedByEmail: string;
    }
  ) => { success: boolean; proposal?: ProposalSubmission };
  reviewProposal: (
    groupId: string,
    decision: "approved" | "changes_requested",
    comments: string,
    rubricScore?: number
  ) => { success: boolean };

  // Project Activity Timeline
  timelineActivities: ProjectTimelineActivity[];
  addTimelineActivity: (activity: Omit<ProjectTimelineActivity, "id" | "timestamp">) => void;

  // Evaluation Rubrics & Reviews
  rubrics: Record<string, EvaluationRubric>;
  getRubricForProject: (projectId: string) => EvaluationRubric;
  saveRubric: (projectId: string, rubric: EvaluationRubric) => { success: boolean };
  evaluations: ProjectEvaluation[];
  getEvaluationForGroup: (groupId: string) => ProjectEvaluation | undefined;
  saveEvaluation: (evaluation: ProjectEvaluation) => { success: boolean };
  updateEvaluationCriterionScore: (
    evaluationId: string,
    criterionId: string,
    lecturerScore: number,
    lecturerNotes?: string
  ) => { success: boolean };
  approveEvaluation: (evaluationId: string, lecturerComments?: string) => { success: boolean };
  publishEvaluation: (evaluationId: string) => { success: boolean };
  finalizeProjectEvaluations: (projectId: string, finalizedEvaluations: ProjectEvaluation[]) => void;

  // ER Diagram & Database Evaluation
  erSubmissions: ERDiagramSubmission[];
  getERSubmissionForGroup: (groupId: string) => ERDiagramSubmission | undefined;
  submitERDiagram: (
    groupId: string,
    data: {
      fileName: string;
      fileSize: string;
      fileType: "pdf" | "png" | "jpg" | "jpeg";
      fileUrl: string;
      versionNote?: string;
      submittedByName: string;
      submittedByEmail: string;
    }
  ) => { success: boolean; submission?: ERDiagramSubmission };
  saveERAnalysis: (submissionId: string, analysis: ERDiagramAIAnalysis) => { success: boolean };
  saveERFeedback: (submissionId: string, feedback: ERLecturerFeedback) => { success: boolean };
  publishERFeedback: (submissionId: string) => { success: boolean };

  // Active Role & Personas
  activeRole: "admin" | "lecturer" | "student";
  setActiveRole: (role: "admin" | "lecturer" | "student") => void;
  activeAdminEmail: string;
  setActiveAdminEmail: (email: string) => void;
  activeLecturerEmail: string;
  setActiveLecturerEmail: (email: string) => void;
  activeStudentEmail: string;
  setActiveStudentEmail: (email: string) => void;
  activeStudentId: string;
  setActiveStudentId: (id: string) => void;
  effectiveAdminEmail: string;

  toast: { message: string; type: "success" | "error" | "info" } | null;
  showToast: (message: string, type?: "success" | "error" | "info") => void;
  dismissToast: () => void;
}

const STORAGE_KEY = "unicodetrack_admin_store_v2";

const initialDepartments: Department[] = [];
const initialCourses: Course[] = [];
const initialLecturers: Lecturer[] = [];
const initialStudents: Student[] = [];
const initialProjects: Project[] = [];
const initialGroups: ProjectGroup[] = [];
const initialStudentAssignments: ProjectStudentAssignment[] = [];
const initialTimelineActivities: ProjectTimelineActivity[] = [];
const initialRubrics: Record<string, EvaluationRubric> = {};
const initialEvaluations: ProjectEvaluation[] = [];
const initialERSubmissions: ERDiagramSubmission[] = [];
const initialActivities: ActivityLog[] = [];

const logSupabaseNotice = (operation: string, error: any) => {
  if (!error) return;
  const msg = error.message || String(error);
  if (
    error.code === "PGRST205" ||
    msg.includes("schema cache") ||
    msg.includes("relation") ||
    msg.includes("does not exist")
  ) {
    console.warn(`[Supabase Storage Notice] Remote table not yet migrated during '${operation}' (${msg}). Action was successfully preserved in local persistence.`);
  } else {
    console.warn(`[Supabase Notice] ${operation}:`, msg);
  }
};

export function isStudentMemberMatch(
  member: { studentId?: string; email?: string; fullName?: string; id?: string },
  student: { studentId?: string; email?: string; fullName?: string; id?: string }
): boolean {
  const normMemId = (member.studentId || member.id || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const normStdId = (student.studentId || student.id || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  // Match by student ID / registration number (e.g. tg/2124/2134, TG/2124/2134, 2124/2134, 2134)
  if (normStdId && normMemId) {
    if (normStdId === normMemId) return true;
    if (normStdId.length >= 4 && normMemId.length >= 4) {
      if (normStdId.endsWith(normMemId) || normMemId.endsWith(normStdId)) return true;
    }
    const numStd = normStdId.replace(/\D/g, "");
    const numMem = normMemId.replace(/\D/g, "");
    if (numStd && numMem && numStd.length >= 4 && numMem.length >= 4) {
      if (numStd === numMem || numStd.endsWith(numMem) || numMem.endsWith(numStd)) return true;
    }
  }

  // Match by system ID (UUID)
  const normStdSys = (student.id || "").toLowerCase().trim();
  const normMemSys = (member.id || "").toLowerCase().trim();
  if (normStdSys && normMemSys && normStdSys === normMemSys) return true;

  // Match by Email (excluding placeholder emails)
  const stdEmail = (student.email || "").toLowerCase().trim();
  const memEmail = (member.email || "").toLowerCase().trim();
  if (stdEmail && memEmail && stdEmail === memEmail && !memEmail.includes("example.com") && !memEmail.includes(".grp")) {
    return true;
  }

  // Match by Full Name
  const stdName = (student.fullName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const memName = (member.fullName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (stdName && memName && stdName.length >= 3 && memName.length >= 3) {
    if (stdName === memName) return true;
    if (stdName.length >= 4 && (memName.includes(stdName) || stdName.includes(memName))) return true;
  }

  return false;
}

const AdminDataContext = createContext<AdminDataContextType | undefined>(undefined);

export function AdminDataProvider({ children }: { children: React.ReactNode }) {
  // Master state arrays (storing all academic entities across all tenant admins)
  const [masterDepartments, setMasterDepartments] = useState<Department[]>(initialDepartments);
  const [masterCourses, setMasterCourses] = useState<Course[]>(initialCourses);
  const [masterLecturers, setMasterLecturers] = useState<Lecturer[]>(initialLecturers);
  const [masterStudents, setMasterStudents] = useState<Student[]>(initialStudents);
  const [masterActivities, setMasterActivities] = useState<ActivityLog[]>(initialActivities);
  const [masterProjects, setMasterProjects] = useState<Project[]>(initialProjects);

  const [activeRole, setActiveRole] = useState<"admin" | "lecturer" | "student">("admin");
  const [activeAdminEmail, setActiveAdminEmail] = useState<string>("");
  const [activeLecturerEmail, setActiveLecturerEmail] = useState<string>("");
  const [activeStudentEmail, setActiveStudentEmail] = useState<string>("");
  const [activeStudentId, setActiveStudentId] = useState<string>("");

  const [groups, setGroups] = useState<ProjectGroup[]>(initialGroups);
  const [studentAssignments, setStudentAssignments] = useState<ProjectStudentAssignment[]>(initialStudentAssignments);
  const [timelineActivities, setTimelineActivities] = useState<ProjectTimelineActivity[]>(initialTimelineActivities);
  const [rubrics, setRubrics] = useState<Record<string, EvaluationRubric>>(initialRubrics);
  const [evaluations, setEvaluations] = useState<ProjectEvaluation[]>(initialEvaluations);
  const [erSubmissions, setERSubmissions] = useState<ERDiagramSubmission[]>(initialERSubmissions);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  // Hydrate client-only storage on mount to eliminate SSR hydration mismatches
  useEffect(() => {
    try {
      const storedRole = sessionStorage.getItem("unicodetrack_pending_user_role");
      if (storedRole === "admin" || storedRole === "lecturer" || storedRole === "student") {
        setActiveRole(storedRole);
      }
      const storedAdmin = sessionStorage.getItem("unicodetrack_active_admin_email");
      if (storedAdmin) {
        setActiveAdminEmail(storedAdmin.trim().toLowerCase());
      }
      const user = sessionStorage.getItem("unicodetrack_authenticated_user");
      if (user) {
        const parsed = JSON.parse(user);
        if (parsed.email) {
          if (parsed.role === "admin") {
            setActiveAdminEmail(parsed.email.trim().toLowerCase());
          } else if (parsed.role === "lecturer") {
            setActiveLecturerEmail(parsed.email.trim().toLowerCase());
            if (parsed.adminEmail) {
              setActiveAdminEmail(parsed.adminEmail.trim().toLowerCase());
            }
          } else if (parsed.role === "student") {
            setActiveStudentEmail(parsed.email.trim().toLowerCase());
            const parsedStudentId = (parsed.studentId || parsed.student_id || parsed.id || "").trim();
            if (parsedStudentId) {
              setActiveStudentId(parsedStudentId);
            }
            if (parsed.adminEmail) {
              setActiveAdminEmail(parsed.adminEmail.trim().toLowerCase());
            }
          }
        }
      }

      const storedStudentId = sessionStorage.getItem("unicodetrack_active_student_id");
      if (storedStudentId) {
        setActiveStudentId(storedStudentId.trim());
      }

      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.departments && Array.isArray(parsed.departments)) {
          setMasterDepartments(parsed.departments.map((d: Department) => ({ ...d, adminEmail: d.adminEmail || "admin@university.edu" })));
        }
        if (parsed.courses && Array.isArray(parsed.courses)) {
          setMasterCourses(parsed.courses.map((c: Course) => ({ ...c, adminEmail: c.adminEmail || "admin@university.edu" })));
        }
        if (parsed.lecturers && Array.isArray(parsed.lecturers)) {
          setMasterLecturers(
            parsed.lecturers
              .map((l: Lecturer) => ({
                ...l,
                adminEmail: l.adminEmail || "admin@university.edu",
                defaultPassword: l.defaultPassword === "UniCode@2004" ? "12345678" : (l.defaultPassword || "12345678"),
              }))
          );
        }
        if (parsed.students && Array.isArray(parsed.students)) {
          setMasterStudents(
            parsed.students.map((s: Student) => ({
              ...s,
              studentId: s.studentId || (s as any).student_id || "",
              adminEmail: s.adminEmail || "admin@university.edu",
            }))
          );
        }
        if (parsed.activities && Array.isArray(parsed.activities)) {
          setMasterActivities(
            parsed.activities.map((a: ActivityLog) => ({ ...a, adminEmail: a.adminEmail || "admin@university.edu" }))
          );
        }
        if (parsed.projects && Array.isArray(parsed.projects)) {
          setMasterProjects(
            parsed.projects.map((p: Project) => {
              const reqStr = (p.requirements || p.requirementsContent || "").toLowerCase();
              const onlyRepoInReqs = reqStr.includes("repo") && !reqStr.includes("proposal");
              return {
                ...p,
                adminEmail: p.adminEmail || "admin@university.edu",
                proposalRequired: onlyRepoInReqs ? false : Boolean(p.proposalRequired),
                erDiagramRequired: onlyRepoInReqs ? false : Boolean(p.erDiagramRequired),
                databaseRequired: onlyRepoInReqs ? false : Boolean(p.databaseRequired),
                finalReportRequired: onlyRepoInReqs ? false : Boolean(p.finalReportRequired),
                githubRequired: p.githubRequired !== undefined ? Boolean(p.githubRequired) : true,
              };
            })
          );
        }
        if (parsed.groups && Array.isArray(parsed.groups)) {
          const restoredGroups = parsed.groups.map((g: any) => {
            try {
              const b = localStorage.getItem(`unicodetrack_group_repo_${g.id}`);
              if (b) {
                const parsedB = JSON.parse(b);
                return {
                  ...g,
                  repoUrl: g.repoUrl || parsedB.repoUrl,
                  repoName: g.repoName || parsedB.repoName,
                  repoOwner: g.repoOwner || parsedB.repoOwner,
                  defaultBranch: g.defaultBranch || parsedB.defaultBranch || "main",
                  repoStatus: (g.repoStatus && g.repoStatus !== "disconnected") ? g.repoStatus : (parsedB.repoStatus || (parsedB.repoUrl ? "connected" : "disconnected")),
                  repoUploadedBy: g.repoUploadedBy || parsedB.repoUploadedBy,
                  repoUploadedByStudentId: g.repoUploadedByStudentId || parsedB.repoUploadedByStudentId,
                  repoUploadedAt: g.repoUploadedAt || parsedB.repoUploadedAt,
                };
              }
            } catch { }
            return g;
          });
          setGroups(restoredGroups);
        }
        if (parsed.timelineActivities && Array.isArray(parsed.timelineActivities)) {
          setTimelineActivities(parsed.timelineActivities);
        }
      }

      const savedAssignments = localStorage.getItem("unicodetrack_student_assignments_v1");
      if (savedAssignments) {
        setStudentAssignments(JSON.parse(savedAssignments));
      }
      const savedRubrics = localStorage.getItem("unicodetrack_rubrics_store");
      if (savedRubrics) {
        setRubrics(JSON.parse(savedRubrics));
      }
      const savedEvaluations = localStorage.getItem("unicodetrack_evaluations_store");
      if (savedEvaluations) {
        setEvaluations(JSON.parse(savedEvaluations));
      }
      const savedER = localStorage.getItem("unicodetrack_er_submissions_store");
      if (savedER) {
        setERSubmissions(JSON.parse(savedER));
      }
    } catch { }
  }, []);

  // Sync faculty-isolated departments, courses, lecturers, and students via /api/academic
  const syncAcademicFromServer = async () => {
    if (typeof window === "undefined") return;
    try {
      const res = await fetch("/api/academic", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.success || !data?.supabaseConfigured) return;

      if (Array.isArray(data.departments)) {
        const dbDepts: Department[] = data.departments.map((d: any) => ({
          id: d.id,
          name: d.name,
          createdAt: d.created_at ? d.created_at.split("T")[0] : new Date().toISOString().split("T")[0],
          adminEmail: d.admin_email || data.adminEmail || "admin@university.edu",
        }));
        setMasterDepartments((prev) => {
          const map = new Map(prev.map((item) => [item.id, item]));
          dbDepts.forEach((d) => map.set(d.id, { ...map.get(d.id), ...d }));
          return Array.from(map.values());
        });
      }

      if (Array.isArray(data.courses)) {
        const dbCourses: Course[] = data.courses.map((c: any) => ({
          id: c.id,
          code: c.course_code || c.code,
          name: c.course_name || c.name,
          departmentId: c.department_id,
          academicYear: (Number(c.academic_year || c.academicYear || 1) || 1) as 1 | 2 | 3 | 4,
          semester: (Number(c.semester || 1) || 1) as 1 | 2,
          createdAt: c.created_at ? c.created_at.split("T")[0] : new Date().toISOString().split("T")[0],
          adminEmail: c.admin_email || data.adminEmail || "admin@university.edu",
        }));
        setMasterCourses((prev) => {
          const map = new Map(prev.map((item) => [item.id, item]));
          dbCourses.forEach((c) => map.set(c.id, { ...map.get(c.id), ...c }));
          return Array.from(map.values());
        });
      }

      if (Array.isArray(data.lecturers)) {
        const dbLecturers: Lecturer[] = data.lecturers.map((l: any) => ({
          id: l.id,
          name: l.name,
          email: l.email,
          position: l.position || "Senior",
          departmentId: l.department_id || undefined,
          assignedCourses: l.assigned_courses || [],
          status: l.status || "Active",
          hasChangedDefaultPassword: Boolean(l.has_changed_default_password),
          defaultPassword: l.default_password || "",
          createdAt: l.created_at ? l.created_at.split("T")[0] : new Date().toISOString().split("T")[0],
          adminEmail: l.admin_email || data.adminEmail || "",
        }));
        setMasterLecturers((prev) => {
          const map = new Map(prev.map((item) => [item.id, item]));
          dbLecturers.forEach((l) => map.set(l.id, { ...map.get(l.id), ...l }));
          return Array.from(map.values());
        });
      }

      if (Array.isArray(data.students)) {
        const dbStudents: Student[] = data.students.map((s: any) => ({
          id: s.student_id || s.id,
          studentId: s.student_id,
          fullName: s.full_name,
          email: s.email,
          departmentId: s.department_id || "",
          academicYear: s.academic_year || 1,
          semester: s.semester || 1,
          defaultPassword: s.default_password || "",
          profilePhotoUrl: s.profile_photo_url || null,
          accountStatus: s.account_status || "active",
          mustChangePassword: Boolean(s.must_change_password),
          createdAt: s.created_at ? s.created_at.split("T")[0] : new Date().toISOString().split("T")[0],
          adminEmail: s.admin_email || data.adminEmail || "admin@university.edu",
        }));
        setMasterStudents((prev) => {
          const map = new Map(prev.map((item) => [item.id, item]));
          dbStudents.forEach((s) => map.set(s.id, { ...map.get(s.id), ...s }));
          return Array.from(map.values());
        });
      }
    } catch {}
  };

  useEffect(() => {
    syncAcademicFromServer();
  }, [activeRole, activeAdminEmail, activeLecturerEmail, activeStudentEmail]);

  // Sync secondary project/group tables from Supabase on mount
  useEffect(() => {
    if (typeof window === "undefined" || !isSupabaseConfigured()) return;
    try {
      const supabase = createClient();

      // Fetch projects
      supabase.from("projects").select("*").then(({ data, error }) => {
        if (!error && data && data.length > 0) {
          const dbProjects: Project[] = data.map((p: any) => {
            const reqStr = (p.requirements || p.requirements_content || "").toLowerCase();
            const onlyRepoInReqs = reqStr.includes("repo") && reqStr.includes("100") && !reqStr.includes("proposal");
            const proposalReq = onlyRepoInReqs
              ? false
              : p.proposal_required !== undefined
              ? Boolean(p.proposal_required)
              : false;
            const githubReq = p.github_required !== undefined ? Boolean(p.github_required) : true;
            const erReq = onlyRepoInReqs ? false : p.er_diagram_required !== undefined ? Boolean(p.er_diagram_required) : false;
            const dbReq = onlyRepoInReqs ? false : p.database_required !== undefined ? Boolean(p.database_required) : false;
            const reportReq = onlyRepoInReqs ? false : p.final_report_required !== undefined ? Boolean(p.final_report_required) : false;

            return {
              id: p.id,
              title: p.title,
              description: p.description,
              type: p.type || (p.project_type === "individual" ? "Individual Project" : "Group Project"),
              departmentId: p.department_id,
              courseCode: p.course_code,
              academicYear: p.academic_year || 1,
              semester: p.semester || 1,
              startAt: p.start_at,
              finishAt: p.finish_at || p.deadline,
              deadline: p.deadline,
              status: p.status || "Draft",
              isPast: Boolean(p.is_past),
              lecturerId: p.lecturer_id,
              lecturerName: p.lecturer_name,
              requirements: p.requirements,
              requirementsPdfName: p.requirements_pdf_name,
              requirementsPdfSize: p.requirements_pdf_size,
              projectDescriptionFileName: p.requirements_pdf_name || undefined,
              projectDescriptionFileSize: p.requirements_pdf_size || undefined,
              projectDescriptionPdfUrl: p.requirements_pdf_name
                ? `/api/projects/specification-file?projectId=${encodeURIComponent(p.id)}`
                : undefined,
              proposalRequired: proposalReq,
              githubRequired: githubReq,
              erDiagramRequired: erReq,
              databaseRequired: dbReq,
              finalReportRequired: reportReq,
              createdAt: p.created_at ? p.created_at.split("T")[0] : new Date().toISOString().split("T")[0],
              adminEmail: p.admin_email || "admin@university.edu",
            };
          });
          setMasterProjects((prev) => {
            const map = new Map(prev.map((item) => [item.id, item]));
            dbProjects.forEach((p) => map.set(p.id, { ...map.get(p.id), ...p }));
            return Array.from(map.values());
          });
        }
      });

      // 6. Fetch project groups and their members with non-destructive state preservation
      const fetchGroups = async () => {
        try {
          const { data, error } = await supabase
            .from("project_groups")
            .select("*")
            .order("group_number", { ascending: true });
          const groupsData = (!error && data && data.length > 0) ? data : (await supabase.from("student_groups").select("*")).data;
          if (groupsData && groupsData.length > 0) {
            const { data: membersData } = await supabase.from("group_members").select("*");
            setGroups((prev) => {
              const prevMap = new Map(prev.map((item) => [item.id, item]));

              const dbGroups: ProjectGroup[] = groupsData.map((g: any, index: number) => {
                const existing = prevMap.get(g.id);
                let savedRepoBackup: any = null;
                try {
                  const b = localStorage.getItem(`unicodetrack_group_repo_${g.id}`);
                  if (b) savedRepoBackup = JSON.parse(b);
                } catch { }

                const matchedMembers = (membersData || [])
                  .filter((m: any) => m.group_id === g.id)
                  .map((m: any) => ({
                    studentId: m.student_id,
                    fullName: m.full_name,
                    email: m.email,
                    department: m.department || "Computer Science",
                    academicYear: 1,
                    semester: 1,
                    role: m.role || "Member",
                    commitsCount: m.commits_count || 0,
                  }));
                const mergedMembers = matchedMembers.length > 0 ? matchedMembers : (existing?.members || []);

                const resolvedRepoUrl = g.repo_url || existing?.repoUrl || savedRepoBackup?.repoUrl;
                const resolvedRepoStatus = (g.repo_status && g.repo_status !== "disconnected")
                  ? g.repo_status
                  : (existing?.repoStatus || (resolvedRepoUrl ? "connected" : "disconnected"));

                return {
                  ...(existing || {}),
                  id: g.id,
                  projectId: g.project_id || existing?.projectId || "",
                  groupNumber: g.group_number || existing?.groupNumber || index + 1,
                  groupName: g.group_name || existing?.groupName || `Group ${g.group_number || index + 1}`,
                  workspaceId: g.workspace_id || existing?.workspaceId || `ws-${g.project_id}-${g.group_number || index + 1}`,
                  repoUrl: resolvedRepoUrl,
                  repoName: g.repo_name || existing?.repoName || savedRepoBackup?.repoName,
                  repoOwner: g.repo_owner || existing?.repoOwner || savedRepoBackup?.repoOwner,
                  defaultBranch: g.default_branch || existing?.defaultBranch || savedRepoBackup?.defaultBranch || "main",
                  repoStatus: resolvedRepoStatus,
                  repoUploadedBy: existing?.repoUploadedBy || savedRepoBackup?.repoUploadedBy,
                  repoUploadedByStudentId: existing?.repoUploadedByStudentId || savedRepoBackup?.repoUploadedByStudentId,
                  repoUploadedAt: existing?.repoUploadedAt || savedRepoBackup?.repoUploadedAt,
                  deliverables: (existing?.deliverables && existing.deliverables.length > 0) ? existing.deliverables : (g.deliverables || []),
                  proposalStatus: (g.proposal_status && g.proposal_status !== "not_submitted") ? g.proposal_status : (existing?.proposalStatus || "not_submitted"),
                  proposal: existing?.proposal,
                  totalCommits: g.total_commits || existing?.totalCommits || savedRepoBackup?.totalCommits || 0,
                  progress: g.progress || existing?.progress || 0,
                  status: g.status || existing?.status || "active",
                  evaluationStatus: g.lecturer_evaluation_status || existing?.evaluationStatus,
                  evaluationScore: g.evaluation_score ?? existing?.evaluationScore,
                  members: mergedMembers,
                  branches: existing?.branches,
                  commits: existing?.commits,
                  lastSyncAt: g.last_sync_at || existing?.lastSyncAt,
                } as any;
              });

              // Preserve any groups in prev that weren't in dbGroups (e.g. personal workspaces or local groups)
              const dbGroupIds = new Set(dbGroups.map((g) => g.id));
              const extraPrev = prev.filter((p) => !dbGroupIds.has(p.id));
              const mergedGroups = sortGroupsAscending([...dbGroups, ...extraPrev]);

              // Save the merged data back to localStorage immediately
              try {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) {
                  const parsed = JSON.parse(raw);
                  parsed.groups = mergedGroups;
                  localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
                }
              } catch { }

              return mergedGroups;
            });
          }
        } catch { }
      };
      fetchGroups();

      // 7. Fetch project student assignments (for individual projects) with non-destructive merge
      supabase.from("project_student_assignments").select("*").then(({ data, error }) => {
        if (!error && data && data.length > 0) {
          setStudentAssignments((prev) => {
            const prevMap = new Map(prev.map((a) => [a.id, a]));
            const dbAssignments = data.map((a: any) => {
              const existing = prevMap.get(a.id);
              let savedRepoBackup: any = null;
              try {
                const b = localStorage.getItem(`unicodetrack_group_repo_${a.id}`);
                if (b) savedRepoBackup = JSON.parse(b);
              } catch { }
              const activeRepo = a.repo_url || existing?.repoUrl || savedRepoBackup?.repoUrl;
              return {
                ...(existing || {}),
                id: a.id,
                projectId: a.project_id,
                studentId: a.student_id,
                studentEmail: a.student_email,
                studentName: a.student_name,
                departmentId: a.department_id,
                academicYear: a.academic_year || 1,
                semester: a.semester || 1,
                workspaceId: a.workspace_id,
                repoUrl: activeRepo,
                repoName: a.repo_name || existing?.repoName || savedRepoBackup?.repoName,
                repoOwner: a.repo_owner || existing?.repoOwner || savedRepoBackup?.repoOwner,
                defaultBranch: a.default_branch || existing?.defaultBranch || "main",
                repoStatus: a.repo_status || (activeRepo ? "connected" : (existing?.repoStatus || "disconnected")),
                totalCommits: a.total_commits || existing?.totalCommits || 0,
                status: a.status || existing?.status || "active",
                progress: a.progress || existing?.progress || 0,
                proposalStatus: a.proposal_status || existing?.proposalStatus || "not_submitted",
                evaluationStatus:
                  (a.status === "completed" && a.evaluation_score != null ? "published" : undefined) ||
                  existing?.evaluationStatus,
                evaluationScore: a.evaluation_score ?? existing?.evaluationScore,
                createdAt: a.created_at || existing?.createdAt || new Date().toISOString(),
              } as any;
            });
            const dbIds = new Set(dbAssignments.map((a) => a.id));
            const extra = prev.filter((a) => !dbIds.has(a.id));
            const merged = [...dbAssignments, ...extra];
            try {
              localStorage.setItem("unicodetrack_student_assignments_v1", JSON.stringify(merged));
            } catch { }
            return merged;
          });
        }
      });
    } catch { }
  }, []);

  // Live sync projects from Supabase API (Realtime + BroadcastChannel + polling)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const syncProjectsFromServer = () => {
      fetch("/api/projects", { cache: "no-store" })
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.projects)) {
            setMasterProjects((prev) => {
              const map = new Map<string, Project>();
              for (const p of prev) {
                map.set(p.id, p);
              }
              for (const dbP of data.projects as Project[]) {
                const existing = map.get(dbP.id);
                map.set(dbP.id, {
                  ...existing,
                  ...dbP,
                  adminEmail: dbP.adminEmail || existing?.adminEmail || "admin@university.edu",
                });
              }
              return Array.from(map.values());
            });
          }

          if (data.success && Array.isArray(data.groups) && data.groups.length > 0) {
            setGroups((prev) => {
              const map = new Map(prev.map((g) => [g.id, g]));
              for (const dbG of data.groups as ProjectGroup[]) {
                const existing = map.get(dbG.id);
                map.set(dbG.id, {
                  ...existing,
                  ...dbG,
                  repoUrl: dbG.repoUrl || existing?.repoUrl,
                  repoName: dbG.repoName || existing?.repoName,
                  repoOwner: dbG.repoOwner || existing?.repoOwner,
                  defaultBranch: dbG.defaultBranch || existing?.defaultBranch || "main",
                  repoStatus: dbG.repoUrl ? "connected" : existing?.repoStatus || dbG.repoStatus || "disconnected",
                  totalCommits: dbG.totalCommits || existing?.totalCommits || 0,
                  members: (dbG.members && dbG.members.length > 0 ? dbG.members : existing?.members) || [],
                  deliverables: existing?.deliverables,
                  branches: existing?.branches,
                  commits: existing?.commits,
                  proposal: existing?.proposal,
                });
              }
              return sortGroupsAscending(Array.from(map.values()));
            });
          }

          if (data.success && Array.isArray(data.assignments) && data.assignments.length > 0) {
            setStudentAssignments((prev) => {
              const map = new Map(prev.map((a) => [a.id, a]));
              for (const dbA of data.assignments as ProjectStudentAssignment[]) {
                const existing = map.get(dbA.id);
                map.set(dbA.id, {
                  ...existing,
                  ...dbA,
                  repoUrl: dbA.repoUrl || existing?.repoUrl,
                  repoName: dbA.repoName || existing?.repoName,
                  repoOwner: dbA.repoOwner || existing?.repoOwner,
                  defaultBranch: dbA.defaultBranch || existing?.defaultBranch || "main",
                  repoStatus: dbA.repoUrl ? "connected" : existing?.repoStatus || dbA.repoStatus || "disconnected",
                });
              }
              return Array.from(map.values());
            });
          }

          if (data.success && Array.isArray(data.evaluations) && data.evaluations.length > 0) {
            setEvaluations((prev) => {
              const map = new Map<string, ProjectEvaluation>();
              for (const ev of prev) {
                map.set(`${ev.projectId}::${ev.groupId}::${ev.version || 1}`, ev);
              }
              for (const dbEv of data.evaluations as ProjectEvaluation[]) {
                const key = `${dbEv.projectId}::${dbEv.groupId}::${dbEv.version || 1}`;
                const existing = map.get(key);
                if (!existing || dbEv.status === "published" || (dbEv.updatedAt && (!existing.updatedAt || dbEv.updatedAt >= existing.updatedAt))) {
                  map.set(key, dbEv);
                }
              }
              const merged = Array.from(map.values());
              try {
                localStorage.setItem("unicodetrack_evaluations_store", JSON.stringify(merged));
              } catch { }
              return merged;
            });
          }
        })
        .catch(() => {});
    };

    syncProjectsFromServer();

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("unicodetrack_projects_channel");
        bc.onmessage = (event) => {
          if (event.data?.type === "projects_updated") {
            syncProjectsFromServer();
          }
        };
      } catch {}
    }

    let realtimeChannel: any = null;
    let supabaseClient: any = null;
    if (isSupabaseConfigured()) {
      try {
        supabaseClient = createClient();
        realtimeChannel = supabaseClient
          .channel("unicodetrack_projects_live")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "projects" },
            () => {
              syncProjectsFromServer();
            }
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "project_groups" },
            () => {
              supabaseClient
                .from("project_groups")
                .select("*")
                .order("group_number", { ascending: true })
                .then(({ data }: any) => {
                  if (Array.isArray(data) && data.length > 0) {
                    setGroups((prev) => {
                      const map = new Map(prev.map((g) => [g.id, g]));
                      data.forEach((g: any) => {
                        const existing = map.get(g.id);
                        map.set(g.id, {
                          ...existing,
                          id: g.id,
                          projectId: g.project_id,
                          groupNumber: g.group_number,
                          groupName: g.group_name,
                          workspaceId: g.workspace_id,
                          repoStatus: g.repo_status || existing?.repoStatus || "disconnected",
                          totalCommits: g.total_commits ?? existing?.totalCommits ?? 0,
                          status: g.status || existing?.status || "active",
                          progress: g.progress ?? existing?.progress ?? 0,
                          proposalStatus: g.proposal_status || existing?.proposalStatus || "not_submitted",
                          members: existing?.members || [],
                          createdAt: g.created_at || existing?.createdAt || new Date().toISOString(),
                        });
                      });
                      return sortGroupsAscending(Array.from(map.values()));
                    });
                  }
                });
            }
          )
          .subscribe();
      } catch {}
    }

    const pollInterval = setInterval(syncProjectsFromServer, 3000);

    return () => {
      clearInterval(pollInterval);
      if (bc) bc.close();
      if (supabaseClient && realtimeChannel) {
        try {
          supabaseClient.removeChannel(realtimeChannel);
        } catch {}
      }
    };
  }, []);

  // Resolve which Admin faculty this session belongs to
  const effectiveAdminEmail = useMemo(() => {
    if (activeRole === "admin") {
      return (activeAdminEmail || "").trim().toLowerCase();
    }
    if (activeRole === "lecturer") {
      const currentLec = masterLecturers.find(
        (l) => l.email.toLowerCase() === activeLecturerEmail.toLowerCase()
      );
      return (currentLec?.adminEmail || activeAdminEmail || "").trim().toLowerCase();
    }
    if (activeRole === "student") {
      const currentStd = masterStudents.find(
        (s) => s.email.toLowerCase() === activeStudentEmail.toLowerCase()
      );
      return (currentStd?.adminEmail || activeAdminEmail || "").trim().toLowerCase();
    }
    return (activeAdminEmail || "").trim().toLowerCase();
  }, [activeRole, activeAdminEmail, activeLecturerEmail, activeStudentEmail, masterLecturers, masterStudents]);

  const currentLecturer = useMemo(() => {
    return masterLecturers.find((l) => l.email.toLowerCase() === activeLecturerEmail.toLowerCase());
  }, [masterLecturers, activeLecturerEmail]);

  // Scoped views for the current active admin/faculty
  // Multi-tenancy: One admin cannot see or access another admin's lecturers, students, courses, or departments
  const departments = useMemo(() => {
    if (!effectiveAdminEmail) return [];
    return masterDepartments.filter((d) => {
      const email = (d.adminEmail || "").toLowerCase();
      return email === effectiveAdminEmail;
    });
  }, [masterDepartments, effectiveAdminEmail]);

  const courses = useMemo(() => {
    if (!effectiveAdminEmail) return [];
    return masterCourses.filter((c) => {
      const crsAdmin = (c.adminEmail || "").toLowerCase();
      if (crsAdmin === effectiveAdminEmail) {
        return true;
      }
      if (activeRole === "lecturer" && currentLecturer) {
        if (currentLecturer.assignedCourses?.includes(c.code)) return true;
      }
      return false;
    });
  }, [masterCourses, effectiveAdminEmail, activeRole, currentLecturer]);

  const lecturers = useMemo(() => {
    if (!effectiveAdminEmail) return [];
    return masterLecturers.filter((l) => {
      const email = (l.adminEmail || "").toLowerCase();
      return email === effectiveAdminEmail;
    });
  }, [masterLecturers, effectiveAdminEmail]);

  const students = useMemo(() => {
    if (!effectiveAdminEmail) return [];
    return masterStudents.filter((s) => {
      const email = (s.adminEmail || "").toLowerCase();
      return email === effectiveAdminEmail;
    });
  }, [masterStudents, effectiveAdminEmail]);

  const projects = useMemo(() => {
    if (!effectiveAdminEmail) return [];
    return masterProjects.filter((p) => {
      const projAdmin = (p.adminEmail || "").toLowerCase();
      if (projAdmin === effectiveAdminEmail) {
        return true;
      }
      if (activeRole === "lecturer" && currentLecturer) {
        if (currentLecturer.assignedCourses?.includes(p.courseCode)) return true;
      }
      return false;
    });
  }, [masterProjects, effectiveAdminEmail, activeRole, currentLecturer]);

  const activities = useMemo(() => {
    if (!effectiveAdminEmail) return [];
    return masterActivities.filter((a) => {
      const email = (a.adminEmail || "").toLowerCase();
      return email === effectiveAdminEmail;
    });
  }, [masterActivities, effectiveAdminEmail]);

  // Sync to localStorage with persistent non-destructive merging
  const persist = (
    deptList?: Department[],
    crsList?: Course[],
    lecList?: Lecturer[],
    stdList?: Student[],
    actList?: ActivityLog[],
    projList?: Project[],
    grpList?: ProjectGroup[],
    timelineList?: ProjectTimelineActivity[]
  ) => {
    try {
      let existing: any = {};
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) existing = JSON.parse(raw);
      } catch { }

      const departmentsToSave = deptList !== undefined ? deptList : (masterDepartments.length > 0 ? masterDepartments : (existing.departments || []));
      const coursesToSave = crsList !== undefined ? crsList : (masterCourses.length > 0 ? masterCourses : (existing.courses || []));
      const lecturersToSave = lecList !== undefined ? lecList : (masterLecturers.length > 0 ? masterLecturers : (existing.lecturers || []));
      const studentsToSave = stdList !== undefined ? stdList : (masterStudents.length > 0 ? masterStudents : (existing.students || []));
      const activitiesToSave = actList !== undefined ? actList : (masterActivities.length > 0 ? masterActivities : (existing.activities || []));
      const projectsToSave = projList !== undefined ? projList : (masterProjects.length > 0 ? masterProjects : (existing.projects || []));
      const groupsToSave = grpList !== undefined ? grpList : (groups.length > 0 ? groups : (existing.groups || []));
      const timelineToSave = timelineList !== undefined ? timelineList : (timelineActivities.length > 0 ? timelineActivities : (existing.timelineActivities || []));

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          departments: departmentsToSave,
          courses: coursesToSave,
          lecturers: lecturersToSave,
          students: studentsToSave,
          activities: activitiesToSave,
          projects: projectsToSave,
          groups: groupsToSave,
          timelineActivities: timelineToSave,
        })
      );
    } catch { }
  };

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((current) => (current?.message === message ? null : current));
    }, 4000);
  };

  const dismissToast = () => setToast(null);

  const addActivity = (action: string, target: string, type: ActivityLog["type"]) => {
    const newAct: ActivityLog = {
      id: `act-${Date.now()}`,
      user: activeRole === "admin" ? "Administrator" : "User",
      action,
      target,
      time: "Just now",
      type,
      adminEmail: effectiveAdminEmail,
    };
    const updated = [newAct, ...masterActivities.slice(0, 49)];
    setMasterActivities(updated);
    return updated;
  };

  const syncAcademicRequest = async (
    method: "POST" | "PATCH" | "DELETE",
    payload: Record<string, any> | { entity: string; id: string }
  ) => {
    try {
      const url =
        method === "DELETE"
          ? `/api/academic?entity=${encodeURIComponent(payload.entity)}&id=${encodeURIComponent(payload.id)}`
          : "/api/academic";
      const res = await fetch(url, {
        method,
        headers: method === "DELETE" ? undefined : { "Content-Type": "application/json" },
        body: method === "DELETE" ? undefined : JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || json?.success === false) {
        if (json?.error) showToast(json.error, "error");
        return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  // ==========================================
  // Department Actions (Admin Only)
  // ==========================================
  const addDepartment = (name: string) => {
    if (activeRole !== "admin") {
      return { success: false, error: "Access denied. Only university administrators can create departments." };
    }
    const trimmed = name.trim();
    if (!trimmed) {
      return { success: false, error: "Department Name is required" };
    }
    const exists = departments.some((d) => d.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      return { success: false, error: "A department with this name already exists in your faculty" };
    }

    const newDept: Department = {
      id: `dept-${Date.now()}`,
      name: trimmed,
      createdAt: new Date().toISOString().split("T")[0],
      adminEmail: effectiveAdminEmail,
    };
    const updatedDepts = [newDept, ...masterDepartments];
    setMasterDepartments(updatedDepts);
    const updatedActs = addActivity("created new department", trimmed, "department");
    persist(updatedDepts, masterCourses, masterLecturers, masterStudents, updatedActs);

    syncAcademicRequest("POST", { entity: "department", data: newDept });
    showToast(`Department "${trimmed}" created successfully!`, "success");
    return { success: true };
  };

  const editDepartment = (id: string, name: string) => {
    if (activeRole !== "admin") {
      return { success: false, error: "Access denied. Only university administrators can edit departments." };
    }
    const trimmed = name.trim();
    if (!trimmed) {
      return { success: false, error: "Department Name is required" };
    }
    const exists = departments.some(
      (d) => d.id !== id && d.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      return { success: false, error: "Another department in your faculty already has this name" };
    }

    const updatedDepts = masterDepartments.map((d) => (d.id === id ? { ...d, name: trimmed } : d));
    setMasterDepartments(updatedDepts);
    const updatedActs = addActivity("updated department name to", trimmed, "department");
    persist(updatedDepts, masterCourses, masterLecturers, masterStudents, updatedActs);

    syncAcademicRequest("PATCH", { entity: "department", id, updates: { name: trimmed } });
    showToast(`Department updated to "${trimmed}"`, "success");
    return { success: true };
  };

  const deleteDepartment = (id: string) => {
    if (activeRole !== "admin") return;
    const dept = masterDepartments.find((d) => d.id === id);
    const updatedDepts = masterDepartments.filter((d) => d.id !== id);
    setMasterDepartments(updatedDepts);
    const updatedActs = addActivity("deleted department", dept?.name || id, "department");
    persist(updatedDepts, masterCourses, masterLecturers, masterStudents, updatedActs);

    syncAcademicRequest("DELETE", { entity: "department", id });
    showToast(`Department "${dept?.name}" removed`, "info");
  };

  // ==========================================
  // Course Actions (Admin Only)
  // ==========================================
  const addCourse = (
    code: string,
    name: string,
    departmentId?: string,
    academicYear: 1 | 2 | 3 | 4 = 1,
    semester: 1 | 2 = 1
  ) => {
    if (activeRole !== "admin") {
      return { success: false, error: "Access denied. Only university administrators can create courses." };
    }
    const trimmedCode = code.trim().toUpperCase();
    const trimmedName = name.trim();

    if (!trimmedCode) return { success: false, error: "Course Code is required" };
    if (!trimmedName) return { success: false, error: "Course Name is required" };

    const duplicateCode = courses.some((c) => c.code.toUpperCase() === trimmedCode);
    if (duplicateCode) {
      return { success: false, error: `Course Code "${trimmedCode}" already exists in your faculty` };
    }

    const resolvedDeptId = departmentId || (departments.length > 0 ? departments[0].id : undefined);
    if (!resolvedDeptId) {
      return { success: false, error: "Please create a department first before adding courses." };
    }
    const deptObj = masterDepartments.find((d) => d.id === resolvedDeptId);

    const newCourse: Course = {
      id: `crs-${Date.now()}`,
      code: trimmedCode,
      name: trimmedName,
      departmentId: resolvedDeptId,
      departmentName: deptObj?.name,
      academicYear,
      semester,
      createdAt: new Date().toISOString().split("T")[0],
      adminEmail: effectiveAdminEmail,
    };
    const updatedCourses = [newCourse, ...masterCourses];
    setMasterCourses(updatedCourses);
    const updatedActs = addActivity("added course", `${trimmedCode}: ${trimmedName} (Year ${academicYear}, Sem ${semester})`, "course");
    persist(masterDepartments, updatedCourses, masterLecturers, masterStudents, updatedActs);

    syncAcademicRequest("POST", { entity: "course", data: newCourse });
    showToast(`Course "${trimmedCode} - ${trimmedName}" (Year ${academicYear}, Sem ${semester}) added successfully!`, "success");
    return { success: true };
  };

  const editCourse = (
    id: string,
    code: string,
    name: string,
    departmentId?: string,
    academicYear?: 1 | 2 | 3 | 4,
    semester?: 1 | 2
  ) => {
    if (activeRole !== "admin") {
      return { success: false, error: "Access denied. Only university administrators can edit courses." };
    }
    const trimmedCode = code.trim().toUpperCase();
    const trimmedName = name.trim();

    if (!trimmedCode) return { success: false, error: "Course Code is required" };
    if (!trimmedName) return { success: false, error: "Course Name is required" };

    const duplicateCode = courses.some(
      (c) => c.id !== id && c.code.toUpperCase() === trimmedCode
    );
    if (duplicateCode) {
      return { success: false, error: `Course Code "${trimmedCode}" is already in use in your faculty` };
    }

    const deptObj = departmentId ? masterDepartments.find((d) => d.id === departmentId) : undefined;

    const updatedCourses = masterCourses.map((c) =>
      c.id === id ? {
        ...c,
        code: trimmedCode,
        name: trimmedName,
        departmentId: departmentId ?? c.departmentId,
        departmentName: deptObj?.name ?? c.departmentName,
        academicYear: academicYear ?? c.academicYear ?? 1,
        semester: semester ?? c.semester ?? 1,
      } : c
    );
    setMasterCourses(updatedCourses);
    const updatedActs = addActivity("updated course details for", trimmedCode, "course");
    persist(masterDepartments, updatedCourses, masterLecturers, masterStudents, updatedActs);

    syncAcademicRequest("PATCH", {
      entity: "course",
      id,
      updates: { code: trimmedCode, name: trimmedName, departmentId, academicYear, semester },
    });
    showToast(`Course ${trimmedCode} updated`, "success");
    return { success: true };
  };

  const deleteCourse = (id: string) => {
    if (activeRole !== "admin") return;
    const crs = masterCourses.find((c) => c.id === id);
    const updatedCourses = masterCourses.filter((c) => c.id !== id);
    setMasterCourses(updatedCourses);
    const updatedActs = addActivity("deleted course", crs?.code || id, "course");
    persist(masterDepartments, updatedCourses, masterLecturers, masterStudents, updatedActs);

    syncAcademicRequest("DELETE", { entity: "course", id });
    showToast(`Course "${crs?.code}" removed`, "info");
  };

  // ==========================================
  // Cross-Role Global Email Uniqueness
  // ==========================================
  const getKnownAdminEmails = (): string[] => {
    const emails = new Set<string>();
    if (activeAdminEmail) emails.add(activeAdminEmail.toLowerCase().trim());
    if (typeof window !== "undefined") {
      try {
        const saved = JSON.parse(localStorage.getItem("unicodetrack_registered_admins") || "[]");
        if (Array.isArray(saved)) {
          saved.forEach((a: any) => {
            if (a?.email) emails.add(a.email.toLowerCase().trim());
          });
        }
      } catch {}
      try {
        const authUser = JSON.parse(sessionStorage.getItem("unicodetrack_authenticated_user") || "null");
        if (authUser?.role === "admin" && authUser?.email) {
          emails.add(authUser.email.toLowerCase().trim());
        }
      } catch {}
    }
    return Array.from(emails);
  };

  const isEmailTakenGlobally = (
    email: string,
    exclude?: { type: "student" | "lecturer" | "admin"; id?: string }
  ): { taken: boolean; existingRole?: string; message?: string } => {
    const norm = (email || "").trim().toLowerCase();
    if (!norm) return { taken: false };

    // 1. Check against students
    const studentMatch = masterStudents.find(
      (s) => s.email.trim().toLowerCase() === norm && !(exclude?.type === "student" && s.id === exclude.id)
    );
    if (studentMatch) {
      return {
        taken: true,
        existingRole: "Student",
        message: `A user with email "${norm}" is already registered as a student (${studentMatch.fullName || studentMatch.studentId}). Duplicate users cannot be created.`,
      };
    }

    // 2. Check against lecturers
    const lecturerMatch = masterLecturers.find(
      (l) => l.email.trim().toLowerCase() === norm && !(exclude?.type === "lecturer" && l.id === exclude.id)
    );
    if (lecturerMatch) {
      return {
        taken: true,
        existingRole: "Lecturer",
        message: `A user with email "${norm}" is already registered as a lecturer (${lecturerMatch.name}). Duplicate users cannot be created.`,
      };
    }

    // 3. Check against university administrators
    const adminEmails = getKnownAdminEmails();
    if (adminEmails.includes(norm) && !(exclude?.type === "admin")) {
      return {
        taken: true,
        existingRole: "University Administrator",
        message: `A user with email "${norm}" is already registered as a university administrator. Duplicate users cannot be created.`,
      };
    }

    return { taken: false };
  };

  // ==========================================
  // Lecturer Actions (Admin Only)
  // ==========================================
  const addLecturer = (data: {
    name: string;
    email: string;
    position: "Senior" | "Probationary";
    departmentId?: string;
    assignedCourses: string[];
  }) => {
    if (activeRole !== "admin") {
      return { success: false, error: "Access denied. Only university administrators can create lecturer accounts." };
    }
    const trimmedName = data.name.trim();
    const trimmedEmail = data.email.trim().toLowerCase();

    if (!trimmedName) return { success: false, error: "Lecturer Name is required" };
    if (!trimmedEmail) return { success: false, error: "Email Address is required" };

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return { success: false, error: "Please enter a valid institutional email" };
    }

    const check = isEmailTakenGlobally(trimmedEmail);
    if (check.taken) {
      return { success: false, error: check.message || `A user with email "${trimmedEmail}" already exists` };
    }

    const resolvedDeptId = data.departmentId || departments[0]?.id;
    if (!resolvedDeptId) {
      return { success: false, error: "Please create a department first. Every lecturer belongs to a department in their faculty." };
    }

    const newLecturer: Lecturer = {
      id: `lec-${Date.now()}`,
      name: trimmedName,
      email: trimmedEmail,
      position: data.position,
      departmentId: resolvedDeptId,
      assignedCourses: data.assignedCourses || [],
      status: "Pending First Login",
      hasChangedDefaultPassword: false,
      defaultPassword: "12345678",
      createdAt: new Date().toISOString().split("T")[0],
      adminEmail: effectiveAdminEmail,
    };

    const updatedLecturers = [newLecturer, ...masterLecturers];
    setMasterLecturers(updatedLecturers);
    const updatedActs = addActivity(
      "created lecturer account for",
      `${trimmedName} (${trimmedEmail})`,
      "lecturer"
    );
    persist(masterDepartments, masterCourses, updatedLecturers, masterStudents, updatedActs);

    syncAcademicRequest("POST", { entity: "lecturer", data: newLecturer }).then((ok) => {
      if (!ok) {
        setMasterLecturers((prev) => prev.filter((l) => l.id !== newLecturer.id));
      }
    });

    showToast(`Lecturer account created for ${trimmedName}!`, "success");
    return { success: true, lecturer: newLecturer };
  };

  const editLecturer = (id: string, updates: Partial<Lecturer>) => {
    if (activeRole !== "admin") {
      return { success: false, error: "Access denied. Only university administrators can edit lecturer accounts." };
    }
    const lec = masterLecturers.find((l) => l.id === id);
    if (!lec) return { success: false, error: "Lecturer not found" };

    if (updates.email) {
      const trimmedEmail = updates.email.trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(trimmedEmail)) {
        return { success: false, error: "Please enter a valid institutional email" };
      }
      const check = isEmailTakenGlobally(trimmedEmail, { type: "lecturer", id });
      if (check.taken) {
        return { success: false, error: check.message || `A user with email "${trimmedEmail}" already exists` };
      }
      updates.email = trimmedEmail;
    }

    if (updates.name) {
      updates.name = updates.name.trim();
    }

    const updatedLecturers = masterLecturers.map((l) => (l.id === id ? { ...l, ...updates } : l));
    setMasterLecturers(updatedLecturers);
    const updatedActs = addActivity("updated lecturer record", updates.name || lec.name, "lecturer");
    persist(masterDepartments, masterCourses, updatedLecturers, masterStudents, updatedActs);

    syncAcademicRequest("PATCH", { entity: "lecturer", id, updates });

    showToast("Lecturer details updated successfully", "success");
    return { success: true };
  };

  const toggleLecturerStatus = (id: string) => {
    if (activeRole !== "admin") return;
    const lec = masterLecturers.find((l) => l.id === id);
    if (!lec) return;
    const nextStatus: "Active" | "Deactivated" =
      lec.status === "Deactivated" ? "Active" : "Deactivated";
    const updatedLecturers: Lecturer[] = masterLecturers.map((l) =>
      l.id === id ? { ...l, status: nextStatus } : l
    );
    setMasterLecturers(updatedLecturers);
    const updatedActs = addActivity(
      `${nextStatus === "Deactivated" ? "deactivated" : "reactivated"} lecturer`,
      lec.name,
      "lecturer"
    );
    persist(masterDepartments, masterCourses, updatedLecturers, masterStudents, updatedActs);

    syncAcademicRequest("PATCH", { entity: "lecturer", id, updates: { status: nextStatus } });

    showToast(`Lecturer ${lec.name} is now ${nextStatus}`, nextStatus === "Active" ? "success" : "info");
  };

  const deleteLecturer = (id: string) => {
    if (activeRole !== "admin") return;
    const lec = masterLecturers.find((l) => l.id === id);
    const updatedLecturers = masterLecturers.filter((l) => l.id !== id);
    setMasterLecturers(updatedLecturers);
    const updatedActs = addActivity("removed lecturer account", lec?.name || id, "lecturer");
    persist(masterDepartments, masterCourses, updatedLecturers, masterStudents, updatedActs);

    syncAcademicRequest("DELETE", { entity: "lecturer", id });

    showToast(`Lecturer ${lec?.name} removed`, "info");
  };

  const changeLecturerPassword = (email: string, newPass: string, skipRemoteSync = false) => {
    const trimmedEmail = email.trim().toLowerCase();
    const lec = masterLecturers.find((l) => l.email.toLowerCase() === trimmedEmail);
    if (!lec) return false;

    const updatedLecturers: Lecturer[] = masterLecturers.map((l) =>
      l.email.toLowerCase() === trimmedEmail
        ? {
          ...l,
          hasChangedDefaultPassword: true,
          status: "Active" as const,
          defaultPassword: newPass,
        }
        : l
    );
    setMasterLecturers(updatedLecturers);
    const updatedActs = addActivity("completed first-login password change", trimmedEmail, "system");
    persist(masterDepartments, masterCourses, updatedLecturers, masterStudents, updatedActs);

    if (!skipRemoteSync) {
      fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, newPassword: newPass, role: "lecturer" }),
      }).catch(() => {});
    }

    showToast("Password updated successfully! Welcome to your dashboard.", "success");
    return true;
  };

  // Cross-tenant lookup so any lecturer can sign in from any admin workspace
  const findLecturerByEmail = (email: string) => {
    const normalized = email.trim().toLowerCase();
    return masterLecturers.find((l) => l.email.toLowerCase() === normalized);
  };

  // ==========================================
  // Student Actions (Admin Only)
  // ==========================================
  const addStudent = (data: {
    studentId?: string;
    fullName: string;
    email: string;
    departmentId: string;
    academicYear: 1 | 2 | 3 | 4;
    semester: 1 | 2;
    defaultPassword?: string;
  }) => {
    if (activeRole !== "admin") {
      return { success: false, error: "Access denied. Only university administrators can create student accounts." };
    }
    const trimmedId = (data.studentId || "").trim();
    const trimmedName = data.fullName.trim();
    const trimmedEmail = data.email.trim().toLowerCase();

    if (!trimmedId) {
      return { success: false, error: "Student ID / Reg No is required" };
    }

    if (masterStudents.some((s) => s.studentId && s.studentId.toLowerCase() === trimmedId.toLowerCase())) {
      return {
        success: false,
        error: `A student with Student ID "${trimmedId}" is already registered.`,
      };
    }

    if (!trimmedName) {
      return { success: false, error: "Full Name is required" };
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmedEmail || !emailRegex.test(trimmedEmail)) {
      return { success: false, error: "Please enter a valid university email address" };
    }

    const check = isEmailTakenGlobally(trimmedEmail);
    if (check.taken) {
      return {
        success: false,
        error: check.message || `A user with email "${trimmedEmail}" is already registered.`,
      };
    }

    if (!data.departmentId) {
      return { success: false, error: "Department selection is required" };
    }

    if (![1, 2, 3, 4].includes(data.academicYear)) {
      return { success: false, error: "Academic Year (Year 1 - Year 4) is required" };
    }

    if (![1, 2].includes(data.semester)) {
      return { success: false, error: "Semester (Semester 1 - Semester 2) is required" };
    }

    const assignedDefaultPassword = "12345678";

    const newStudent: Student = {
      id: `std-${Date.now().toString(36)}`,
      studentId: trimmedId,
      fullName: trimmedName,
      email: trimmedEmail,
      departmentId: data.departmentId,
      academicYear: data.academicYear,
      semester: data.semester,
      defaultPassword: assignedDefaultPassword,
      profilePhotoUrl: null,
      accountStatus: "active",
      mustChangePassword: true,
      createdAt: new Date().toISOString().split("T")[0],
      adminEmail: effectiveAdminEmail,
    };

    const updatedStudents = [newStudent, ...masterStudents];
    setMasterStudents(updatedStudents);
    const updatedActs = addActivity("registered new student account", `${trimmedName} (${trimmedId})`, "student");
    persist(masterDepartments, masterCourses, masterLecturers, updatedStudents, updatedActs);

    syncAcademicRequest("POST", { entity: "student", data: newStudent }).then((ok) => {
      if (!ok) {
        setMasterStudents((prev) => prev.filter((s) => s.id !== newStudent.id));
      }
    });

    showToast(`Student ${trimmedName} (${trimmedId}) created successfully!`, "success");

    return {
      success: true,
      student: {
        ...newStudent,
        defaultPassword: assignedDefaultPassword,
      },
    };
  };

  const editStudent = (
    id: string,
    updates: Partial<Omit<Student, "id" | "createdAt">>
  ) => {
    if (activeRole !== "admin") {
      return { success: false, error: "Access denied. Only university administrators can edit student records." };
    }
    const std = masterStudents.find((s) => s.id === id);
    if (!std) return { success: false, error: "Student not found" };

    if (updates.studentId) {
      const trimmedId = updates.studentId.trim();
      if (masterStudents.some((s) => s.id !== id && s.studentId && s.studentId.toLowerCase() === trimmedId.toLowerCase())) {
        return {
          success: false,
          error: `Student ID "${trimmedId}" is already used by another student.`,
        };
      }
      updates.studentId = trimmedId;
    }

    if (updates.email) {
      const trimmedEmail = updates.email.trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(trimmedEmail)) {
        return { success: false, error: "Please enter a valid university email address" };
      }
      const check = isEmailTakenGlobally(trimmedEmail, { type: "student", id });
      if (check.taken) {
        return {
          success: false,
          error: check.message || `Email "${trimmedEmail}" is already used by another user.`,
        };
      }
      updates.email = trimmedEmail;
    }

    if (updates.fullName) {
      updates.fullName = updates.fullName.trim();
    }

    const updatedStudents = masterStudents.map((s) =>
      s.id === id ? { ...s, ...updates } : s
    );
    setMasterStudents(updatedStudents);
    const updatedActs = addActivity(
      "updated student profile",
      updates.fullName || std.fullName,
      "student"
    );
    persist(masterDepartments, masterCourses, masterLecturers, updatedStudents, updatedActs);

    syncAcademicRequest("PATCH", { entity: "student", id: std.studentId || id, updates });

    showToast("Student details updated successfully", "success");
    return { success: true };
  };

  const toggleStudentStatus = (id: string) => {
    if (activeRole !== "admin") return;
    const std = masterStudents.find((s) => s.id === id);
    if (!std) return;
    const nextStatus: "active" | "inactive" =
      std.accountStatus === "active" ? "inactive" : "active";
    const updatedStudents = masterStudents.map((s) =>
      s.id === id ? { ...s, accountStatus: nextStatus } : s
    );
    setMasterStudents(updatedStudents);
    const updatedActs = addActivity(
      `${nextStatus === "inactive" ? "deactivated" : "reactivated"} student account`,
      std.fullName,
      "student"
    );
    persist(masterDepartments, masterCourses, masterLecturers, updatedStudents, updatedActs);

    syncAcademicRequest("PATCH", {
      entity: "student",
      id: std.studentId || id,
      updates: { accountStatus: nextStatus },
    });

    showToast(
      `Student ${std.fullName} is now ${nextStatus === "active" ? "Active" : "Deactivated"}`,
      nextStatus === "active" ? "success" : "info"
    );
  };

  const deleteStudent = (id: string) => {
    if (activeRole !== "admin") return;
    const std = masterStudents.find((s) => s.id === id);
    const updatedStudents = masterStudents.filter((s) => s.id !== id);
    setMasterStudents(updatedStudents);
    const updatedActs = addActivity(
      "removed student account",
      std?.fullName || id,
      "student"
    );
    persist(masterDepartments, masterCourses, masterLecturers, updatedStudents, updatedActs);

    syncAcademicRequest("DELETE", { entity: "student", id: std?.studentId || id });

    showToast(`Student ${std?.fullName || "record"} deleted`, "info");
  };

  // Cross-tenant lookup so any student can sign in from any admin workspace
  const findStudentByEmail = (email: string) => {
    return masterStudents.find((s) => s.email.toLowerCase() === email.trim().toLowerCase());
  };

  const changeStudentPassword = (email: string, newPass: string, skipRemoteSync = false) => {
    const trimmedEmail = email.trim().toLowerCase();
    const std = masterStudents.find((s) => s.email.toLowerCase() === trimmedEmail);
    if (!std) return false;

    const updatedStudents = masterStudents.map((s) =>
      s.email.toLowerCase() === trimmedEmail
        ? {
          ...s,
          mustChangePassword: false,
          defaultPassword: newPass,
        }
        : s
    );
    setMasterStudents(updatedStudents);
    const updatedActs = addActivity(
      "student updated account password",
      trimmedEmail,
      "student"
    );
    persist(masterDepartments, masterCourses, masterLecturers, updatedStudents, updatedActs);

    if (!skipRemoteSync) {
      fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, newPassword: newPass, role: "student" }),
      }).catch(() => {});
    }

    showToast("Password updated successfully!", "success");
    return true;
  };

  // ==========================================
  // Project Management (Scoped by Admin Faculty)
  // ==========================================
  const addProject = (
    data: Omit<Project, "id" | "createdAt">,
    initialProjectGroups?: ProjectGroup[]
  ) => {
    const trimmedTitle = data.title.trim();
    if (!trimmedTitle) {
      return { success: false, error: "Project Title is required" };
    }

    const newProject: Project = {
      ...data,
      id: `proj-${Date.now().toString(36)}`,
      createdAt: new Date().toISOString().split("T")[0],
      adminEmail: effectiveAdminEmail,
    };

    let nextGroups = groups;
    if (initialProjectGroups && initialProjectGroups.length > 0) {
      const preparedGroups: ProjectGroup[] = initialProjectGroups.map((g, idx) => ({
        ...g,
        id: g.id || `grp-${newProject.id}-${g.groupNumber || idx + 1}`,
        projectId: newProject.id,
        workspaceId: g.workspaceId || `ws-${newProject.id}-${g.groupNumber || idx + 1}`,
        createdAt: g.createdAt || new Date().toISOString(),
      }));
      nextGroups = [...preparedGroups, ...groups.filter((g) => g.projectId !== newProject.id)];
      setGroups(nextGroups);
    }

    const updatedProjects = [newProject, ...masterProjects];
    setMasterProjects(updatedProjects);
    const updatedActs = addActivity(
      `${data.status === "Published" ? "published" : "created draft for"} academic project`,
      data.title,
      "project"
    );
    persist(masterDepartments, masterCourses, masterLecturers, masterStudents, updatedActs, updatedProjects, nextGroups);

    // Save project and academic groups to Supabase database
    fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project: newProject,
        groups: initialProjectGroups?.map((g) => ({ ...g, projectId: newProject.id })),
      }),
    })
      .then(() => {
        try {
          if (typeof BroadcastChannel !== "undefined") {
            const bc = new BroadcastChannel("unicodetrack_projects_channel");
            bc.postMessage({ type: "projects_updated" });
            bc.close();
            if (newProject.status === "Published") {
              const nbc = new BroadcastChannel("unicodetrack_notifications_channel");
              nbc.postMessage({ type: "notifications_updated" });
              nbc.close();
            }
          }
        } catch {}
      })
      .catch((err) => {
        console.warn("Background sync to Supabase project table:", err);
      });

    showToast(
      `Project "${data.title}" ${data.status === "Published" ? "published successfully!" : "saved as draft."}`,
      "success"
    );
    return { success: true, project: newProject };
  };

  const editProject = (id: string, updates: Partial<Project>) => {
    const proj = masterProjects.find((p) => p.id === id);
    if (!proj) return { success: false, error: "Project not found" };

    const updatedProjects = masterProjects.map((p) => (p.id === id ? { ...p, ...updates } : p));
    setMasterProjects(updatedProjects);
    const updatedActs = addActivity("updated academic project", updates.title || proj.title, "project");
    persist(masterDepartments, masterCourses, masterLecturers, masterStudents, updatedActs, updatedProjects, groups);

    // Sync updates to Supabase via PUT /api/projects
    fetch("/api/projects", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, project: { ...proj, ...updates } }),
    }).catch(() => { });

    showToast("Project updated successfully", "success");
    return { success: true };
  };

  const publishProject = (id: string) => {
    const proj = masterProjects.find((p) => p.id === id);
    if (!proj) return;
    const updatedProjects: Project[] = masterProjects.map((p) =>
      p.id === id ? { ...p, status: "Published" as const } : p
    );
    setMasterProjects(updatedProjects);
    const updatedActs = addActivity("published academic project", proj.title, "project");
    persist(masterDepartments, masterCourses, masterLecturers, masterStudents, updatedActs, updatedProjects);

    // Sync published status to Supabase
    fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project: { ...proj, status: "Published" } }),
    })
      .then(() => {
        try {
          if (typeof BroadcastChannel !== "undefined") {
            const bc = new BroadcastChannel("unicodetrack_projects_channel");
            bc.postMessage({ type: "projects_updated" });
            bc.close();
            const nbc = new BroadcastChannel("unicodetrack_notifications_channel");
            nbc.postMessage({ type: "notifications_updated" });
            nbc.close();
          }
        } catch {}
      })
      .catch(() => {});

    showToast(`Project "${proj.title}" is now published and visible to students!`, "success");
  };

  const getProjectsForStudent = (studentEmail?: string): Project[] => {
    const email = (studentEmail || activeStudentEmail).toLowerCase().trim();
    const currentStudent = masterStudents.find((s) => s.email.toLowerCase() === email);
    const normStudentId = (currentStudent?.studentId || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const normStudentSysId = (currentStudent?.id || "").toLowerCase().replace(/[^a-z0-9]/g, "");

    // Projects where student is an assigned group member (match by email OR by index number / studentId OR full name)
    const normStudentName = (currentStudent?.fullName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const assignedProjectIds = new Set(
      groups
        .filter((g) =>
          g.members.some((m) => {
            const mEmail = (m.email || "").toLowerCase().trim();
            const mId = (m.studentId || "").toLowerCase().replace(/[^a-z0-9]/g, "");
            const mName = (m.fullName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
            const matchesEmail = email && mEmail === email;
            const matchesId =
              (normStudentId && mId && (mId === normStudentId || mId.endsWith(normStudentId) || normStudentId.endsWith(mId))) ||
              (normStudentSysId && mId && mId === normStudentSysId);
            const matchesName = Boolean(normStudentName && mName && normStudentName === mName);
            return matchesEmail || matchesId || matchesName;
          })
        )
        .map((g) => g.projectId)
    );

    // Also check studentAssignments for individual projects
    const individualAssignedProjectIds = new Set(
      studentAssignments
        .filter((a) => {
          const aEmail = (a.studentEmail || "").toLowerCase().trim();
          const aId = (a.studentId || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          const aName = (a.studentName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          const matchesEmail = email && aEmail === email;
          const matchesId =
            (normStudentId && aId && (aId === normStudentId || aId.endsWith(normStudentId) || normStudentId.endsWith(aId))) ||
            (normStudentSysId && aId && aId === normStudentSysId);
          const matchesName = Boolean(normStudentName && aName && normStudentName === aName);
          return matchesEmail || matchesId || matchesName;
        })
        .map((a) => a.projectId)
    );

    const studentYear = Number(currentStudent?.academicYear || 1);
    const studentSem = Number(currentStudent?.semester || 1);
    const studentDeptId = currentStudent?.departmentId;

    return projects.filter((p) => {
      // 1. Direct group or individual workspace assignment explicitly assigned to this student
      if (assignedProjectIds.has(p.id) || individualAssignedProjectIds.has(p.id)) {
        return true;
      }

      // 2. Published or Active projects strictly for this student's given batch and department
      if (p.status === "Published" || (p.status as any) === "Active") {
        const pYear = Number(p.academicYear || 1);
        const pSem = Number(p.semester || 1);

        // Strict batch check: project's batch must match student's exact batch
        const isSameBatch = pYear === studentYear && pSem === studentSem;
        if (!isSameBatch) return false;

        // Department check: normalize both department ID and name across departments
        const projDeptRaw =
          p.departmentId ||
          masterCourses.find((c) => c.code?.toLowerCase().trim() === p.courseCode?.toLowerCase().trim())?.departmentId;
        const normProjDept = normalizeDepartmentId(projDeptRaw, masterDepartments);
        const normStudentDept = normalizeDepartmentId(
          studentDeptId || (currentStudent as any)?.department,
          masterDepartments
        );
        if (normProjDept && normStudentDept && normProjDept !== normStudentDept) {
          return false;
        }

        return true;
      }

      return false;
    });
  };

  const getStudentAssignedGroup = (projectId: string, studentEmail?: string): ProjectGroup | undefined => {
    const email = (studentEmail || activeStudentEmail).toLowerCase().trim();
    const currentStudent =
      masterStudents.find((s) => email && s.email.toLowerCase() === email) ||
      masterStudents.find((s) => {
        if (!activeStudentId || !s.studentId) return false;
        const normS = s.studentId.toLowerCase().replace(/[^a-z0-9]/g, "");
        const normA = activeStudentId.toLowerCase().replace(/[^a-z0-9]/g, "");
        return normS === normA || normS.endsWith(normA) || normA.endsWith(normS);
      });

    const studentInfo = {
      studentId: currentStudent?.studentId || activeStudentId || "",
      fullName: currentStudent?.fullName || "",
      email: email || currentStudent?.email || "",
      id: currentStudent?.id || "",
    };

    // 1. Return strictly the group that this student is assigned to (by index number, email, or name)
    const exactGroup = groups.find(
      (g) =>
        g.projectId === projectId &&
        g.members &&
        g.members.some((m) => isStudentMemberMatch(m, studentInfo))
    );
    if (exactGroup) return exactGroup;

    // 2. Strict Security: If the project already has groups created, this student is NOT a member of any of them.
    // Under NO circumstance map or return another person's group (e.g. via hash/modulo)!
    const projGroups = groups.filter((g) => g.projectId === projectId);
    if (projGroups.length > 0) {
      return undefined;
    }

    // 3. Only if the project has NO groups at all yet, and student matches batch & dept:
    const proj = masterProjects.find((p) => p.id === projectId);
    if (proj && currentStudent) {
      const pYear = Number(proj.academicYear || 1);
      const pSem = Number(proj.semester || 1);
      const sYear = Number(currentStudent.academicYear || 1);
      const sSem = Number(currentStudent.semester || 1);
      const isSameBatch = pYear === sYear && pSem === sSem;
      const projDept =
        proj.departmentId ||
        masterCourses.find((c) => c.code?.toLowerCase().trim() === proj.courseCode?.toLowerCase().trim())?.departmentId;
      const isSameDept = !projDept || !currentStudent.departmentId || projDept === currentStudent.departmentId;

      if (isSameBatch && isSameDept) {
        // Auto-generate Group 01 workspace for student's cohort if no groups exist
        const defaultGroup: ProjectGroup = {
            id: `grp-${projectId}-1`,
            projectId: projectId,
            groupNumber: 1,
            groupName: "Group 01",
            workspaceId: `ws-${projectId}-1`,
            members: [
              {
                studentId: currentStudent.studentId || "TG/2024/001",
                fullName: currentStudent.fullName,
                email: currentStudent.email,
                department: currentStudent.departmentId,
                academicYear: sYear,
                semester: sSem,
                role: "Team Lead",
                commitsCount: 0,
              },
            ],
            repoStatus: "disconnected",
            totalCommits: 0,
            status: "active",
            progress: 0,
            proposalStatus: "approved",
            createdAt: new Date().toISOString().split("T")[0],
          };
          return defaultGroup;
        }
      }

    return undefined;
  };

  const getCoursesForStudent = (studentEmail?: string): Course[] => {
    const email = (studentEmail || activeStudentEmail).toLowerCase().trim();
    const currentStudent = masterStudents.find((s) => s.email.toLowerCase() === email) || masterStudents[0];
    if (!currentStudent) return courses;
    return courses.filter((c) => {
      const matchBatch =
        Number(c.academicYear || 1) === Number(currentStudent.academicYear || 1) &&
        Number(c.semester || 1) === Number(currentStudent.semester || 1);
      const matchDept = !c.departmentId || !currentStudent.departmentId || c.departmentId === currentStudent.departmentId;
      return matchBatch && matchDept;
    });
  };

  const archiveProject = (id: string) => {
    const proj = masterProjects.find((p) => p.id === id);
    if (!proj) return;
    const nextStatus = proj.status === "Archived" ? ("Published" as const) : ("Archived" as const);
    const updatedProjects: Project[] = masterProjects.map((p) =>
      p.id === id ? { ...p, status: nextStatus } : p
    );
    setMasterProjects(updatedProjects);
    const updatedActs = addActivity(
      `${nextStatus === "Archived" ? "archived" : "restored"} project`,
      proj.title,
      "project"
    );
    persist(masterDepartments, masterCourses, masterLecturers, masterStudents, updatedActs, updatedProjects);
    showToast(`Project "${proj.title}" is now ${nextStatus}`, "info");
  };

  const deleteProject = (id: string) => {
    const proj = masterProjects.find((p) => p.id === id);
    if (!proj) return;
    const updatedProjects = masterProjects.filter((p) => p.id !== id);
    setMasterProjects(updatedProjects);

    // Cascade delete associated groups from state and local storage
    const updatedGroups = groups.filter((g) => g.projectId !== id);
    setGroups(updatedGroups);

    const updatedActs = addActivity("removed project", proj?.title || id, "project");
    persist(
      masterDepartments,
      masterCourses,
      masterLecturers,
      masterStudents,
      updatedActs,
      updatedProjects,
      updatedGroups,
      timelineActivities
    );

    // Cascade delete from Supabase database
    fetch(`/api/projects?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => { });

    showToast(`Project "${proj?.title || "record"}" removed`, "info");
  };

  // Group & Workspace Actions
  const addGroup = (data: Omit<ProjectGroup, "id" | "createdAt">) => {
    const newGroup: ProjectGroup = {
      ...data,
      id: `grp-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString().split("T")[0],
    };
    const updatedGroups = [...groups, newGroup];
    setGroups(updatedGroups);

    // Timeline event
    const newTl: ProjectTimelineActivity = {
      id: `tl-${Date.now()}`,
      projectId: data.projectId,
      groupId: newGroup.id,
      groupNumber: data.groupNumber,
      type: "group_created",
      user: "Course Coordinator",
      userRole: "lecturer",
      action: "formed academic project group",
      target: `${data.groupName} (${data.members.length} members)`,
      timestamp: "Just now",
    };
    const updatedTimeline = [newTl, ...timelineActivities];
    setTimelineActivities(updatedTimeline);

    persist(undefined, undefined, undefined, undefined, undefined, undefined, updatedGroups, updatedTimeline);
    showToast(`Group "${data.groupName}" formed successfully!`, "success");
    return { success: true, group: newGroup };
  };

  const setProjectGroups = (projectId: string, newGroups: ProjectGroup[]) => {
    // Filter out existing groups for this project (safe idempotent replacement)
    const otherGroups = groups.filter((g) => g.projectId !== projectId);
    const updatedGroups = [...otherGroups, ...newGroups];
    setGroups(updatedGroups);

    // Add timeline event
    const newTl: ProjectTimelineActivity = {
      id: `tl-${Date.now()}`,
      projectId,
      type: "group_created",
      user: "Course Coordinator",
      userRole: "lecturer",
      action: `confirmed and initialized ${newGroups.length} shared group workspaces`,
      target: `${newGroups.length} academic groups`,
      timestamp: "Just now",
    };
    const updatedTimeline = [newTl, ...timelineActivities];
    setTimelineActivities(updatedTimeline);

    persist(undefined, undefined, undefined, undefined, undefined, undefined, updatedGroups, updatedTimeline);

    // Sync created/updated groups to Supabase database
    if (isSupabaseConfigured() && newGroups.length > 0) {
      fetch("/api/projects", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: projectId, project: { id: projectId }, groups: newGroups }),
      }).catch(() => {});
    }

    showToast(`${newGroups.length} group workspaces confirmed and initialized!`, "success");
  };

  const setProjectStudentAssignments = (projectId: string, newAssignments: ProjectStudentAssignment[]) => {
    const otherAssignments = studentAssignments.filter((a) => a.projectId !== projectId);
    const updated = [...otherAssignments, ...newAssignments];
    setStudentAssignments(updated);
    try {
      localStorage.setItem("unicodetrack_student_assignments_v1", JSON.stringify(updated));
    } catch { }

    // Mirror to personal ProjectGroup workspaces (1 student per group)
    const personalGroups: ProjectGroup[] = newAssignments.map((a, idx) => ({
      id: `grp-ind-${projectId}-${a.studentId}`,
      projectId,
      groupNumber: idx + 1,
      groupName: `${a.studentName} Personal Workspace`,
      workspaceId: a.workspaceId,
      members: [
        {
          studentId: a.studentId,
          fullName: a.studentName,
          email: a.studentEmail,
          department: a.departmentId || "Faculty of Computing",
          academicYear: a.academicYear || 4,
          semester: a.semester || 1,
          role: "Team Lead",
          commitsCount: a.totalCommits || 0,
        },
      ],
      repoStatus: a.repoStatus,
      totalCommits: a.totalCommits,
      status: a.status,
      progress: a.progress,
      proposalStatus: a.proposalStatus,
      createdAt: a.createdAt,
    }));

    if (isSupabaseConfigured() && newAssignments.length > 0) {
      fetch("/api/projects", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: projectId, project: { id: projectId }, assignments: newAssignments }),
      }).catch(() => {});
    }

    setProjectGroups(projectId, personalGroups);
    showToast(`${newAssignments.length} personal student workspaces initialized!`, "success");
  };

  const getStudentAssignment = (projectId: string, studentEmail?: string): ProjectStudentAssignment | undefined => {
    const email = (studentEmail || activeStudentEmail).toLowerCase().trim();
    const currentStudent = masterStudents.find((s) => s.email.toLowerCase() === email);
    const normStudentId = (currentStudent?.studentId || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const normStudentSysId = (currentStudent?.id || "").toLowerCase().replace(/[^a-z0-9]/g, "");

    return studentAssignments.find((a) => {
      if (a.projectId !== projectId) return false;
      const aEmail = (a.studentEmail || "").toLowerCase().trim();
      const aId = (a.studentId || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const matchesEmail = email && aEmail === email;
      const matchesId =
        (normStudentId && aId && (aId === normStudentId || aId.endsWith(normStudentId) || normStudentId.endsWith(aId))) ||
        (normStudentSysId && aId && aId === normStudentSysId);
      return matchesEmail || matchesId;
    });
  };

  const getAssignmentsForProject = (projectId: string): ProjectStudentAssignment[] => {
    return studentAssignments.filter((a) => a.projectId === projectId);
  };

  const updateGroup = (id: string, updates: Partial<ProjectGroup>) => {
    const grp = groups.find((g) => g.id === id);
    if (!grp) return { success: false };

    const updatedGroups = groups.map((g) => (g.id === id ? { ...g, ...updates } : g));
    setGroups(updatedGroups);
    persist(departments, courses, lecturers, students, activities, projects, updatedGroups, timelineActivities);
    return { success: true };
  };

  const addTimelineActivity = (activity: Omit<ProjectTimelineActivity, "id" | "timestamp">) => {
    const newAct: ProjectTimelineActivity = {
      ...activity,
      id: `tl-${Date.now()}`,
      timestamp: "Just now",
    };
    const updated = [newAct, ...timelineActivities.slice(0, 49)];
    setTimelineActivities(updated);
    persist(undefined, undefined, undefined, undefined, undefined, undefined, groups, updated);
  };

  const connectRepoToGroup = async (
    groupId: string,
    repoUrl: string,
    uploader?: { name: string; studentId?: string }
  ) => {
    let grp = groups.find((g) => g.id === groupId);
    const currentStudent = masterStudents.find(
      (s) => s.email.toLowerCase() === (activeStudentEmail || "").toLowerCase()
    );
    const uploaderName = uploader?.name || currentStudent?.fullName || (activeRole === "student" ? "Student" : "Lecturer");
    const uploaderStudentId = uploader?.studentId || currentStudent?.studentId || "";
    const now = new Date().toISOString();

    // If not found in groups, check if this is an individual student assignment
    if (!grp) {
      const assignment = studentAssignments.find((a) => a.id === groupId || a.workspaceId === groupId);
      if (assignment) {
        grp = {
          id: assignment.id,
          projectId: assignment.projectId,
          groupNumber: 1,
          groupName: `${assignment.studentName} Personal Workspace`,
          workspaceId: assignment.workspaceId,
          repoUrl: repoUrl,
          repoStatus: "connected",
          deliverables: [],
          members: [
            {
              studentId: assignment.studentId,
              fullName: assignment.studentName,
              email: assignment.studentEmail,
              department: assignment.departmentId || "Faculty of Computing",
              academicYear: assignment.academicYear || 1,
              semester: assignment.semester || 1,
              role: "Team Lead",
              commitsCount: 0,
            },
          ],
        } as any;
      }
    }

    if (!grp) return { success: false, error: "Group not found" };

    // ── STUDENT WORKSPACE ISOLATION ──────────────────────────────────────────
    // A student may only upload a repository to a group they are explicitly
    // listed as a member of.
    if (activeRole === "student") {
      const studentInfo = {
        studentId: uploaderStudentId || currentStudent?.studentId || activeStudentId || "",
        fullName: uploaderName || currentStudent?.fullName || "",
        email: activeStudentEmail || "",
        id: currentStudent?.id || "",
      };

      const isExplicitMember = (grp.members || []).some((m) => isStudentMemberMatch(m, studentInfo));

      // Also allow if the target is the student's own individual assignment workspace
      const isOwnAssignment = studentAssignments.some((a) => {
        if (a.id !== grp!.id && a.workspaceId !== grp!.workspaceId) return false;
        const normUploaderEmail = (activeStudentEmail || "").toLowerCase().trim();
        const normUploaderStudentId = (studentInfo.studentId || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const aEmail = (a.studentEmail || "").toLowerCase().trim();
        const aId = (a.studentId || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const matchesEmail = normUploaderEmail && aEmail === normUploaderEmail;
        const matchesId =
          normUploaderStudentId &&
          aId &&
          (aId === normUploaderStudentId ||
            aId.endsWith(normUploaderStudentId) ||
            normUploaderStudentId.endsWith(aId));
        return matchesEmail || matchesId;
      });

      if (!isExplicitMember && !isOwnAssignment) {
        return {
          success: false,
          error:
            "Access denied: You are not a member of this group. You can only upload a repository link to your own assigned group workspace.",
        };
      }
    }
    // ─────────────────────────────────────────────────────────────────────────

    try {
      const res = await fetch("/api/github/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl }),
      });
      const data = await res.json();

      if (!res.ok || !data?.success || !data?.repository?.isLive) {
        return {
          success: false,
          error: data?.error || "GitHub could not verify this repository. Check the full owner/repository URL and repository access.",
        };
      }

      const verifiedRepoUrl = data.repository.repoUrl;
      let repoName = verifiedRepoUrl.replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "");
      let repoOwner = repoName.split("/")[0] || "group";
      let defaultBranch = "main";
      let branches = data?.branches;
      let commits = data?.commits;
      let totalCommits = data?.totalCommits || 0;

      if (res.ok && data.success && data.repository) {
        repoName = data.repository.repoName || repoName;
        repoOwner = data.repository.repoOwner || repoOwner;
        defaultBranch = data.repository.defaultBranch || defaultBranch;
      }

      // Map real GitHub contributors to group members
      const contributors = Array.isArray(data?.contributors) ? data.contributors : [];
      const updatedMembers = (grp.members || []).map((m) => {
        const normName = m.fullName.toLowerCase();
        const normEmail = (m.email || "").toLowerCase().split("@")[0];
        const normId = (m.studentId || "").toLowerCase();
        const tokens = normName.split(/\s+/).filter((t: string) => t.length >= 3);

        const match = contributors.find((c: any) => {
          const login = c.login.toLowerCase();
          if (normEmail && (login === normEmail || login.includes(normEmail) || normEmail.includes(login))) return true;
          if (normId && login.includes(normId)) return true;
          return tokens.some((token: string) => login.includes(token));
        });

        return {
          ...m,
          commitsCount: match ? match.contributions : m.commitsCount || 0,
        };
      });

      const repoDeliverable: any = {
        id: `deliv-repo-${Date.now()}`,
        type: "repo",
        title: "GitHub Source Repository",
        repoUrl: verifiedRepoUrl,
        uploadedBy: uploaderName,
        uploadedByStudentId: uploaderStudentId,
        uploadedAt: now,
      };

      const existingDeliverables = (grp.deliverables || []).filter((d) => d.type !== "repo");

      const updatedGroups = groups.some((g) => g.id === groupId)
        ? groups.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  repoUrl: verifiedRepoUrl,
                  repoName: repoName,
                  repoOwner: repoOwner,
                  defaultBranch: defaultBranch,
                  repoStatus: "connected" as const,
                  repoUploadedBy: uploaderName,
                  repoUploadedByStudentId: uploaderStudentId,
                  repoUploadedAt: now,
                  deliverables: [...existingDeliverables, repoDeliverable],
                  lastSyncAt: now,
                  totalCommits: totalCommits,
                  branches: branches || g.branches,
                  commits: commits || g.commits,
                  members: updatedMembers.length > 0 ? updatedMembers : g.members,
                }
              : g
          )
        : [
            ...groups,
            {
              ...grp,
              repoUrl: verifiedRepoUrl,
              repoName: repoName,
              repoOwner: repoOwner,
              defaultBranch: defaultBranch,
              repoStatus: "connected" as const,
              repoUploadedBy: uploaderName,
              repoUploadedByStudentId: uploaderStudentId,
              repoUploadedAt: now,
              deliverables: [...existingDeliverables, repoDeliverable],
              lastSyncAt: now,
              totalCommits: totalCommits,
              branches: branches || grp.branches,
              commits: commits || grp.commits,
              members: updatedMembers.length > 0 ? updatedMembers : grp.members,
            },
          ];

      setGroups(updatedGroups);
      persist(masterDepartments, masterCourses, masterLecturers, masterStudents, masterActivities, masterProjects, updatedGroups, timelineActivities);

      // Save persistent dedicated backup in localStorage for guaranteed refresh safety
      try {
        localStorage.setItem(
          `unicodetrack_group_repo_${groupId}`,
          JSON.stringify({
            repoUrl: verifiedRepoUrl,
            repoName,
            repoOwner,
            defaultBranch,
            repoStatus: "connected",
            repoUploadedBy: uploaderName,
            repoUploadedByStudentId: uploaderStudentId,
            repoUploadedAt: now,
            totalCommits,
          })
        );
      } catch { }

      // Mirror update to studentAssignments if individual project
      setStudentAssignments((prev) => {
        const updated = prev.map((a) =>
          a.id === groupId || a.workspaceId === grp!.workspaceId || (a.projectId === grp!.projectId && a.studentId === uploaderStudentId)
            ? {
                ...a,
                repoUrl: verifiedRepoUrl,
                repoName: repoName,
                repoOwner: repoOwner,
                defaultBranch: defaultBranch,
                repoStatus: "connected" as const,
                lastSyncAt: now,
                totalCommits: totalCommits,
              }
            : a
        );
        try {
          localStorage.setItem("unicodetrack_student_assignments_v1", JSON.stringify(updated));
        } catch { }
        return updated;
      });

      // Synchronize with remote Supabase database via server route (bypasses client RLS gaps)
      const syncedGroupPayload = {
        ...grp,
        repoUrl: verifiedRepoUrl,
        repoName,
        repoOwner,
        defaultBranch,
        repoStatus: "connected" as const,
        lastSyncAt: now,
        totalCommits,
        members: updatedMembers.length > 0 ? updatedMembers : grp.members,
      };
      const matchedAssignment = studentAssignments.find(
        (a) =>
          a.id === groupId ||
          a.workspaceId === grp!.workspaceId ||
          (a.projectId === grp!.projectId && a.studentId === uploaderStudentId)
      );

      fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: grp.projectId,
          group: syncedGroupPayload,
          assignment: matchedAssignment
            ? {
                ...matchedAssignment,
                repoUrl: verifiedRepoUrl,
                repoName,
                repoOwner,
                defaultBranch,
                repoStatus: "connected",
                lastSyncAt: now,
                totalCommits,
              }
            : undefined,
        }),
      })
        .then(() => {
          try {
            if (typeof BroadcastChannel !== "undefined") {
              const bc = new BroadcastChannel("unicodetrack_projects_channel");
              bc.postMessage({ type: "projects_updated" });
              bc.close();
            }
          } catch {}
        })
        .catch(() => {});

      addTimelineActivity({
        projectId: grp.projectId,
        groupId: grp.id,
        groupNumber: grp.groupNumber,
        type: "repo_connected",
        user: uploaderName,
        userRole: activeRole === "student" ? "student" : "lecturer",
        action: `linked group GitHub repository (${uploaderName})`,
        target: verifiedRepoUrl,
      });

      showToast(`GitHub repository linked by ${uploaderName}!`, "success");
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Unable to verify the GitHub repository. It was not linked, so no placeholder activity will be shown.",
      };
    }
  };

  const submitGroupDeliverable = (
    groupId: string,
    deliverable: {
      type: "repo" | "proposal" | "er_diagram" | "final_report" | "other";
      title: string;
      fileName?: string;
      fileUrl?: string;
      repoUrl?: string;
      uploadedBy?: string;
      uploadedByStudentId?: string;
    }
  ) => {
    const grp = groups.find((g) => g.id === groupId);
    if (!grp) return { success: false, error: "Group not found" };

    const currentStudent = masterStudents.find(
      (s) => s.email.toLowerCase() === (activeStudentEmail || "").toLowerCase()
    );
    const uploaderName = deliverable.uploadedBy || currentStudent?.fullName || (activeRole === "student" ? "Student" : "Lecturer");
    const uploaderStudentId = deliverable.uploadedByStudentId || currentStudent?.studentId || activeStudentId || "";
    const now = new Date().toISOString();

    if (activeRole === "student") {
      const studentInfo = {
        studentId: uploaderStudentId || activeStudentId || "",
        fullName: uploaderName || "",
        email: activeStudentEmail || "",
        id: currentStudent?.id || "",
      };
      const isExplicitMember = (grp.members || []).some((m) => isStudentMemberMatch(m, studentInfo));
      if (!isExplicitMember) {
        return {
          success: false,
          error: "Access denied: You are not a member of this group. You can only submit deliverables to your own assigned group workspace.",
        };
      }
    }

    const newDeliverable: any = {
      id: `deliv-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      type: deliverable.type,
      title: deliverable.title,
      fileName: deliverable.fileName,
      fileUrl: deliverable.fileUrl,
      repoUrl: deliverable.repoUrl,
      uploadedBy: uploaderName,
      uploadedByStudentId: uploaderStudentId,
      uploadedAt: now,
    };

    const existingDeliverables = (grp.deliverables || []).filter((d) => d.type !== deliverable.type);
    const updatedDeliverables = [...existingDeliverables, newDeliverable];

    const updates: Partial<ProjectGroup> = {
      deliverables: updatedDeliverables,
    };

    if (deliverable.type === "repo" && deliverable.repoUrl) {
      const repoCleanName = deliverable.repoUrl.replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "");
      updates.repoUrl = deliverable.repoUrl;
      updates.repoName = repoCleanName;
      updates.repoUploadedBy = uploaderName;
      updates.repoUploadedByStudentId = uploaderStudentId;
      updates.repoUploadedAt = now;
      updates.repoStatus = "connected";

      // Isolated synchronous localStorage backup for foolproof refresh persistence
      try {
        localStorage.setItem(
          `unicodetrack_group_repo_${groupId}`,
          JSON.stringify({
            repoUrl: deliverable.repoUrl,
            repoName: repoCleanName,
            repoStatus: "connected",
            repoUploadedBy: uploaderName,
            repoUploadedByStudentId: uploaderStudentId,
            repoUploadedAt: now,
            totalCommits: 0,
          })
        );
      } catch { }

      // Update Supabase tables
      if (isSupabaseConfigured()) {
        try {
          const supabase = createClient();
          supabase
            .from("project_groups")
            .update({
              repo_url: deliverable.repoUrl,
              repo_name: repoCleanName,
              repo_status: "connected",
              last_sync_at: now,
            })
            .eq("id", groupId)
            .then(({ error }) => {
              if (error) {
                supabase
                  .from("student_groups")
                  .update({
                    repo_url: deliverable.repoUrl,
                    repo_name: repoCleanName,
                    repo_status: "connected",
                  })
                  .eq("id", groupId)
                  .then(() => {});
              }
            });

          supabase
            .from("project_student_assignments")
            .update({
              repo_url: deliverable.repoUrl,
              repo_name: repoCleanName,
              repo_status: "connected",
            })
            .eq("id", groupId)
            .then(() => {});
        } catch { }
      }
    } else if (deliverable.type === "proposal") {
      updates.proposalStatus = "submitted";
      updates.proposal = {
        id: `prop-${Date.now()}`,
        groupId: grp.id,
        title: deliverable.title,
        description: "Student proposal document submission",
        fileName: deliverable.fileName || "Project_Proposal.pdf",
        fileSize: "2.1 MB",
        submittedBy: uploaderName,
        submittedByEmail: currentStudent?.email || "",
        submittedAt: now,
        status: "submitted",
        version: (grp.proposal?.version || 0) + 1,
      };
    }

    const updatedGroups = groups.map((g) => (g.id === groupId ? { ...g, ...updates } : g));
    setGroups(updatedGroups);
    persist(masterDepartments, masterCourses, masterLecturers, masterStudents, masterActivities, masterProjects, updatedGroups, timelineActivities);

    addTimelineActivity({
      projectId: grp.projectId,
      groupId: grp.id,
      groupNumber: grp.groupNumber,
      type: deliverable.type === "proposal" ? "proposal_submitted" : "commit_pushed",
      user: uploaderName,
      userRole: activeRole === "student" ? "student" : "lecturer",
      action: `uploaded ${deliverable.title}`,
      target: deliverable.fileName || deliverable.repoUrl || deliverable.title,
    });

    showToast(`"${deliverable.title}" submitted by ${uploaderName}!`, "success");
    return { success: true };
  };

  const syncGroupRepo = async (groupId: string) => {
    const grp = groups.find((g) => g.id === groupId);
    if (!grp || !grp.repoUrl) return { success: false, error: "No repository connected" };

    try {
      const res = await fetch("/api/github/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl: grp.repoUrl, branch: grp.defaultBranch || "main" }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        return { success: false, error: data.error || "Sync failed" };
      }

      // Map real GitHub contributors to group members
      const contributors = Array.isArray(data?.contributors) ? data.contributors : [];
      const updatedMembers = (grp.members || []).map((m) => {
        const normName = m.fullName.toLowerCase();
        const normEmail = (m.email || "").toLowerCase().split("@")[0];
        const normId = (m.studentId || "").toLowerCase();
        const tokens = normName.split(/\s+/).filter((t: string) => t.length >= 3);

        const match = contributors.find((c: any) => {
          const login = c.login.toLowerCase();
          if (normEmail && (login === normEmail || login.includes(normEmail) || normEmail.includes(login))) return true;
          if (normId && login.includes(normId)) return true;
          return tokens.some((token: string) => login.includes(token));
        });

        return {
          ...m,
          commitsCount: match ? match.contributions : m.commitsCount || 0,
        };
      });

      const updatedGroups = groups.map((g) =>
        g.id === groupId
          ? {
            ...g,
            lastSyncAt: data.syncedAt,
            totalCommits: data.totalCommits || g.totalCommits,
            branches: data.branches || g.branches,
            commits: data.commits || g.commits,
            members: updatedMembers.length > 0 ? updatedMembers : g.members,
          }
          : g
      );
      setGroups(updatedGroups);
      persist(masterDepartments, masterCourses, masterLecturers, masterStudents, masterActivities, masterProjects, updatedGroups, timelineActivities);

      showToast(`Repository synced (${data.totalCommits} commits).`, "success");
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Sync network error" };
    }
  };

  const submitProposal = (
    groupId: string,
    data: {
      title: string;
      description: string;
      fileName: string;
      fileSize: string;
      submittedBy: string;
      submittedByEmail: string;
    }
  ) => {
    const grp = groups.find((g) => g.id === groupId);
    if (!grp) return { success: false };

    const currentVersion = grp.proposal?.version ? grp.proposal.version + 1 : 1;
    const newProposal: ProposalSubmission = {
      id: `prop-${Date.now()}`,
      groupId,
      title: data.title.trim(),
      description: data.description.trim(),
      fileName: data.fileName,
      fileSize: data.fileSize,
      submittedBy: data.submittedBy,
      submittedByEmail: data.submittedByEmail,
      submittedAt: new Date().toISOString(),
      status: "submitted",
      version: currentVersion,
    };

    const updatedGroups = groups.map((g) =>
      g.id === groupId
        ? {
          ...g,
          proposalStatus: "submitted" as const,
          proposal: newProposal,
          progress: Math.max(g.progress, 25),
        }
        : g
    );
    setGroups(updatedGroups);

    addTimelineActivity({
      projectId: grp.projectId,
      groupId: grp.id,
      groupNumber: grp.groupNumber,
      type: "proposal_submitted",
      user: data.submittedBy,
      userRole: "student",
      action: `submitted project proposal v${currentVersion}.0`,
      target: data.fileName,
    });

    showToast(`Proposal "${data.title}" submitted for lecturer review!`, "success");
    return { success: true, proposal: newProposal };
  };

  const reviewProposal = (
    groupId: string,
    decision: "approved" | "changes_requested",
    comments: string,
    rubricScore?: number
  ) => {
    const grp = groups.find((g) => g.id === groupId);
    if (!grp || !grp.proposal) return { success: false };

    const feedback: LecturerFeedback = {
      id: `fb-${Date.now()}`,
      lecturerName: currentLecturer?.name || "Lecturer",
      decision,
      comments: comments.trim(),
      reviewedAt: new Date().toISOString(),
      rubricScore: rubricScore || (decision === "approved" ? 90 : 65),
    };

    const nextStatus = decision === "approved" ? "approved" : "changes_requested";

    const updatedGroups = groups.map((g) =>
      g.id === groupId
        ? {
          ...g,
          proposalStatus: nextStatus as any,
          proposal: {
            ...g.proposal!,
            status: nextStatus as any,
            feedback,
          },
          progress: decision === "approved" ? Math.max(g.progress, 60) : g.progress,
        }
        : g
    );
    setGroups(updatedGroups);

    addTimelineActivity({
      projectId: grp.projectId,
      groupId: grp.id,
      groupNumber: grp.groupNumber,
      type: decision === "approved" ? "proposal_approved" : "feedback_given",
      user: currentLecturer?.name || "Lecturer",
      userRole: "lecturer",
      action: decision === "approved" ? "approved project proposal" : "requested proposal revisions",
      target: `${grp.proposal.fileName} (Score: ${feedback.rubricScore}/100)`,
    });

    showToast(
      decision === "approved"
        ? `Proposal approved! Group ${grp.groupNumber} can proceed to implementation.`
        : `Feedback sent to Group ${grp.groupNumber}. Revisions requested.`,
      decision === "approved" ? "success" : "info"
    );
    return { success: true };
  };

  // Evaluation & Rubrics Methods
  const getRubricForProject = (projectId: string): EvaluationRubric => {
    if (rubrics[projectId]) return rubrics[projectId];
    const defaultRubric: EvaluationRubric = {
      id: `rubric-${projectId}`,
      projectId,
      title: "Academic Capstone Project Evaluation Rubric",
      description: "Comprehensive assessment evaluating algorithmic correctness, code quality, error handling, and Git collaboration.",
      totalMarks: 100,
      criteria: [...DEFAULT_ACADEMIC_RUBRIC_CRITERIA],
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return defaultRubric;
  };

  const saveRubric = (projectId: string, rubric: EvaluationRubric) => {
    const nextRubrics = { ...rubrics, [projectId]: rubric };
    setRubrics(nextRubrics);
    try {
      localStorage.setItem("unicodetrack_rubrics_store", JSON.stringify(nextRubrics));
    } catch { }
    showToast("Evaluation rubric saved successfully", "success");
    return { success: true };
  };

  const getEvaluationForGroup = (groupId: string): ProjectEvaluation | undefined => {
    return evaluations.find((e) => e.groupId === groupId);
  };

  const saveEvaluation = (evaluation: ProjectEvaluation) => {
    setEvaluations((prev) => {
      const existingIndex = prev.findIndex(
        (e) => e.id === evaluation.id || (e.groupId === evaluation.groupId && e.version === evaluation.version)
      );
      let nextEvaluations: ProjectEvaluation[];
      if (existingIndex >= 0) {
        nextEvaluations = [...prev];
        nextEvaluations[existingIndex] = evaluation;
      } else {
        nextEvaluations = [evaluation, ...prev];
      }
      try {
        localStorage.setItem("unicodetrack_evaluations_store", JSON.stringify(nextEvaluations));
      } catch { }
      return nextEvaluations;
    });

    // Update group's evaluation status and score
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id === evaluation.groupId) {
          return {
            ...g,
            evaluationStatus: evaluation.status,
            latestEvaluationId: evaluation.id,
            evaluationScore: evaluation.totalScore,
            progress:
              evaluation.status === "published"
                ? 100
                : evaluation.status === "approved"
                  ? 90
                  : g.progress,
          };
        }
        return g;
      })
    );

    if (evaluation.groupId) {
      setStudentAssignments((prev) =>
        prev.map((a) => {
          if (a.projectId === evaluation.projectId && (a.id === evaluation.groupId || groups.some((g) => g.id === evaluation.groupId && g.workspaceId === a.workspaceId))) {
            return {
              ...a,
              evaluationStatus: evaluation.status,
              latestEvaluationId: evaluation.id,
              evaluationScore: evaluation.totalScore,
              progress: evaluation.status === "published" ? 100 : a.progress,
            };
          }
          return a;
        })
      );

      fetch("/api/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: evaluation.projectId,
          groupId: evaluation.groupId,
          evaluationScore: evaluation.totalScore,
          evaluationStatus: evaluation.status,
          evaluation,
        }),
      }).catch(() => {});
    }

    return { success: true };
  };

  const updateEvaluationCriterionScore = (
    evaluationId: string,
    criterionId: string,
    lecturerScore: number,
    lecturerNotes?: string
  ) => {
    const evaluation = evaluations.find((e) => e.id === evaluationId);
    if (!evaluation) return { success: false };

    const updatedCriterionScores = evaluation.criterionScores.map((c) => {
      if (c.criterionId === criterionId) {
        const bounded = Math.max(0, Math.min(c.maxMarks, lecturerScore));
        return {
          ...c,
          lecturerScore: bounded,
          finalScore: bounded,
          percentage: Math.round((bounded / c.maxMarks) * 100),
          explanation: lecturerNotes ? `${c.explanation}\n[Lecturer Note]: ${lecturerNotes}` : c.explanation,
        };
      }
      return c;
    });

    const newTotalScore =
      Math.round(updatedCriterionScores.reduce((acc, c) => acc + c.finalScore, 0) * 10) / 10;
    const newPercentage = Math.round((newTotalScore / evaluation.maxScore) * 100);

    const updatedEvaluation: ProjectEvaluation = {
      ...evaluation,
      criterionScores: updatedCriterionScores,
      totalScore: newTotalScore,
      percentage: newPercentage,
      status: evaluation.status === "not_evaluated" ? "in_review" : evaluation.status,
      updatedAt: new Date().toISOString(),
    };

    saveEvaluation(updatedEvaluation);
    return { success: true };
  };

  const approveEvaluation = (evaluationId: string, lecturerComments?: string) => {
    const evaluation = evaluations.find((e) => e.id === evaluationId);
    if (!evaluation) return { success: false };

    const updated: ProjectEvaluation = {
      ...evaluation,
      status: "approved",
      lecturerComments: lecturerComments || evaluation.lecturerComments,
      updatedAt: new Date().toISOString(),
    };
    saveEvaluation(updated);

    addTimelineActivity({
      projectId: evaluation.projectId,
      groupId: evaluation.groupId,
      groupNumber: evaluation.groupNumber,
      type: "feedback_given",
      user: currentLecturer?.name || "Lecturer",
      userRole: "lecturer",
      action: "approved academic project evaluation",
      target: `Score: ${evaluation.totalScore}/${evaluation.maxScore} (${evaluation.percentage}%)`,
    });

    showToast(`Evaluation for ${evaluation.groupName || "Group"} approved! Ready for publication.`, "success");
    return { success: true };
  };

  const publishEvaluation = (evaluationId: string) => {
    const evaluation = evaluations.find((e) => e.id === evaluationId);
    if (!evaluation) return { success: false };

    const now = new Date().toISOString();
    const updated: ProjectEvaluation = {
      ...evaluation,
      status: "published",
      publishedAt: now,
      updatedAt: now,
    };
    saveEvaluation(updated);

    addTimelineActivity({
      projectId: evaluation.projectId,
      groupId: evaluation.groupId,
      groupNumber: evaluation.groupNumber,
      type: "feedback_given",
      user: currentLecturer?.name || "Lecturer",
      userRole: "lecturer",
      action: "published final grades and feedback to group workspace",
      target: `Final Grade: ${evaluation.totalScore}/${evaluation.maxScore} (${evaluation.percentage}%)`,
    });

    showToast(`Official marks published! Group members can now view feedback in workspace.`, "success");
    return { success: true };
  };

  const finalizeProjectEvaluations = (projectId: string, finalizedEvaluations: ProjectEvaluation[]) => {
    const evalMap = new Map<string, ProjectEvaluation>();
    for (const ev of evaluations) {
      evalMap.set(`${ev.projectId}::${ev.groupId}::${ev.version || 1}`, ev);
    }
    for (const ev of finalizedEvaluations) {
      evalMap.set(`${ev.projectId}::${ev.groupId}::${ev.version || 1}`, {
        ...ev,
        status: "published",
      });
    }
    const nextEvaluations = Array.from(evalMap.values());
    setEvaluations(nextEvaluations);
    try {
      localStorage.setItem("unicodetrack_evaluations_store", JSON.stringify(nextEvaluations));
    } catch { }

    const scoreByGroupId = new Map<string, ProjectEvaluation>(
      finalizedEvaluations.map((ev) => [ev.groupId, ev])
    );

    const updatedGroups = groups.map((g) => {
      const matched = scoreByGroupId.get(g.id);
      if (g.projectId === projectId && matched) {
        return {
          ...g,
          evaluationStatus: "published" as const,
          latestEvaluationId: matched.id,
          evaluationScore: matched.totalScore,
          status: "completed" as const,
          progress: 100,
        };
      }
      return g;
    });
    setGroups(updatedGroups);

    const updatedAssignments = studentAssignments.map((a) => {
      if (a.projectId !== projectId) return a;
      const mirrorGroup = updatedGroups.find((g) => g.projectId === projectId && g.workspaceId === a.workspaceId);
      const matched = scoreByGroupId.get(a.id) || (mirrorGroup ? scoreByGroupId.get(mirrorGroup.id) : undefined);
      if (matched) {
        return {
          ...a,
          evaluationStatus: "published" as const,
          latestEvaluationId: matched.id,
          evaluationScore: matched.totalScore,
          status: "completed" as const,
          progress: 100,
        };
      }
      return a;
    });
    setStudentAssignments(updatedAssignments);
    try {
      localStorage.setItem("unicodetrack_student_assignments_v1", JSON.stringify(updatedAssignments));
    } catch { }

    const updatedProjects: Project[] = masterProjects.map((p) =>
      p.id === projectId ? { ...p, status: "Archived", isPast: true } : p
    );
    setMasterProjects(updatedProjects);
    const finalizedProj = masterProjects.find((p) => p.id === projectId);
    const updatedActs = addActivity(
      "finalized project marks and moved to Past projects",
      finalizedProj?.title || projectId,
      "project"
    );
    persist(
      masterDepartments,
      masterCourses,
      masterLecturers,
      masterStudents,
      updatedActs,
      updatedProjects,
      updatedGroups
    );

    if (typeof BroadcastChannel !== "undefined") {
      try {
        const bc = new BroadcastChannel("unicodetrack_projects_channel");
        bc.postMessage({ type: "projects_updated", projectId });
        bc.close();
      } catch { }
    }
  };

  // ER Diagram & Database Methods
  const getERSubmissionForGroup = (groupId: string): ERDiagramSubmission | undefined => {
    return erSubmissions.find((s) => s.groupId === groupId);
  };

  const submitERDiagram = (
    groupId: string,
    data: {
      fileName: string;
      fileSize: string;
      fileType: "pdf" | "png" | "jpg" | "jpeg";
      fileUrl: string;
      versionNote?: string;
      submittedByName: string;
      submittedByEmail: string;
    }
  ) => {
    const group = groups.find((g) => g.id === groupId);
    const existing = erSubmissions.find((s) => s.groupId === groupId);
    const newVersion = existing ? existing.version + 1 : 1;

    const submission: ERDiagramSubmission = {
      id: `er-sub-${groupId}-${Date.now()}`,
      projectId: group?.projectId || "proj-1",
      groupId,
      groupNumber: group?.groupNumber,
      groupName: group?.groupName,
      submittedByName: data.submittedByName,
      submittedByEmail: data.submittedByEmail,
      fileName: data.fileName,
      fileSize: data.fileSize,
      fileType: data.fileType,
      fileUrl: data.fileUrl,
      version: newVersion,
      versionNote: data.versionNote,
      status: "submitted",
      submittedAt: new Date().toISOString(),
    };

    const nextSubmissions = [submission, ...erSubmissions.filter((s) => s.groupId !== groupId)];
    setERSubmissions(nextSubmissions);

    try {
      localStorage.setItem("unicodetrack_er_submissions_store", JSON.stringify(nextSubmissions));
    } catch { }

    addTimelineActivity({
      projectId: submission.projectId,
      groupId: submission.groupId,
      groupNumber: submission.groupNumber,
      type: "proposal_submitted",
      user: data.submittedByName,
      userRole: "student",
      action: "submitted ER diagram and database specification",
      target: `${data.fileName} (v${newVersion})`,
    });

    showToast(`ER diagram v${newVersion} uploaded successfully!`, "success");
    return { success: true, submission };
  };

  const saveERAnalysis = (submissionId: string, analysis: ERDiagramAIAnalysis) => {
    const nextSubmissions = erSubmissions.map((s) =>
      s.id === submissionId
        ? {
          ...s,
          status: "reviewed" as const,
          aiAnalysis: analysis,
        }
        : s
    );
    setERSubmissions(nextSubmissions);
    try {
      localStorage.setItem("unicodetrack_er_submissions_store", JSON.stringify(nextSubmissions));
    } catch { }
    return { success: true };
  };

  const saveERFeedback = (submissionId: string, feedback: ERLecturerFeedback) => {
    const nextSubmissions = erSubmissions.map((s) =>
      s.id === submissionId
        ? {
          ...s,
          status:
            feedback.status === "resubmission_requested"
              ? ("resubmission_requested" as const)
              : ("approved" as const),
          lecturerFeedback: feedback,
        }
        : s
    );
    setERSubmissions(nextSubmissions);
    try {
      localStorage.setItem("unicodetrack_er_submissions_store", JSON.stringify(nextSubmissions));
    } catch { }
    showToast("ER diagram evaluation saved successfully", "success");
    return { success: true };
  };

  const publishERFeedback = (submissionId: string) => {
    const nextSubmissions = erSubmissions.map((s) => {
      if (s.id === submissionId && s.lecturerFeedback) {
        return {
          ...s,
          status: "published" as const,
          lecturerFeedback: {
            ...s.lecturerFeedback,
            isPublished: true,
            status: "published" as const,
            publishedAt: new Date().toISOString(),
          },
        };
      }
      return s;
    });
    setERSubmissions(nextSubmissions);
    try {
      localStorage.setItem("unicodetrack_er_submissions_store", JSON.stringify(nextSubmissions));
    } catch { }

    const targetSub = erSubmissions.find((s) => s.id === submissionId);
    if (targetSub) {
      addTimelineActivity({
        projectId: targetSub.projectId,
        groupId: targetSub.groupId,
        groupNumber: targetSub.groupNumber,
        type: "feedback_given",
        user: currentLecturer?.name || "Lecturer",
        userRole: "lecturer",
        action: "published ER diagram assessment and marks to workspace",
        target: `${targetSub.fileName} (Score: ${targetSub.lecturerFeedback?.approvedMarks || 85}/100)`,
      });
    }

    showToast("ER diagram evaluation published to student group workspace!", "success");
    return { success: true };
  };

  return (
    <AdminDataContext.Provider
      value={{
        departments,
        courses,
        lecturers,
        students,
        activities,
        projects,
        addDepartment,
        editDepartment,
        deleteDepartment,
        addCourse,
        editCourse,
        deleteCourse,
        addLecturer,
        editLecturer,
        toggleLecturerStatus,
        deleteLecturer,
        changeLecturerPassword,
        findLecturerByEmail,
        addStudent,
        editStudent,
        toggleStudentStatus,
        deleteStudent,
        findStudentByEmail,
        changeStudentPassword,
        isEmailTakenGlobally,
        addProject,
        editProject,
        publishProject,
        archiveProject,
        deleteProject,
        getProjectsForStudent,
        getCoursesForStudent,
        getStudentAssignedGroup,
        groups,
        addGroup,
        setProjectGroups,
        updateGroup,
        studentAssignments,
        setProjectStudentAssignments,
        getStudentAssignment,
        getAssignmentsForProject,
        connectRepoToGroup,
        submitGroupDeliverable,
        syncGroupRepo,
        submitProposal,
        reviewProposal,
        timelineActivities,
        addTimelineActivity,
        rubrics,
        getRubricForProject,
        saveRubric,
        evaluations,
        getEvaluationForGroup,
        saveEvaluation,
        updateEvaluationCriterionScore,
        approveEvaluation,
        publishEvaluation,
        finalizeProjectEvaluations,
        erSubmissions,
        getERSubmissionForGroup,
        submitERDiagram,
        saveERAnalysis,
        saveERFeedback,
        publishERFeedback,
        activeRole,
        setActiveRole,
        activeAdminEmail,
        setActiveAdminEmail,
        activeLecturerEmail,
        setActiveLecturerEmail,
        activeStudentEmail,
        setActiveStudentEmail,
        activeStudentId,
        setActiveStudentId,
        effectiveAdminEmail,
        toast,
        showToast,
        dismissToast,
      }}
    >
      {children}
    </AdminDataContext.Provider>
  );
}

export function useAdminData() {
  const context = useContext(AdminDataContext);
  if (!context) {
    throw new Error("useAdminData must be used within an AdminDataProvider");
  }
  return context;
}
