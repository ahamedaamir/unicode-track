"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAdminData } from "@/context/AdminDataContext";
import { Project, Student } from "@/types/admin";
import { ProjectGroup, ProjectStudentAssignment } from "@/types/project";
import { DEFAULT_ER_DIAGRAM_RUBRIC } from "@/types/er-diagram";
import { Upload, FileText, Trash2, CheckCircle2, Mic } from "lucide-react";
import { VoiceProjectAssistantModal } from "@/components/projects/VoiceProjectAssistantModal";
import { VoiceAssistantFieldUpdates } from "@/services/ai/voice-project-assistant";

const BATCHES = ["1.1", "1.2", "2.1", "2.2", "3.1", "3.2", "4.1", "4.2"] as const;

const DELIVERABLES: [string, string][] = [
  ["proposal", "Project proposal"],
  ["repo", "GitHub repo link"],
  ["er", "ER diagram"],
  ["report", "Final report"],
];

interface CreateProjectPrototypeFormProps {
  onBackToProjects?: () => void;
  standalone?: boolean;
}

export function CreateProjectPrototypeForm({
  onBackToProjects,
  standalone = false,
}: CreateProjectPrototypeFormProps) {
  const router = useRouter();
  const {
    courses: contextCourses,
    departments: contextDepartments,
    students,
    lecturers,
    activeLecturerEmail,
    addProject,
    setProjectGroups,
    setProjectStudentAssignments,
    showToast,
  } = useAdminData();

  // State matching prototype F
  const [step, setStep] = useState<number>(0);
  const [title, setTitle] = useState("");
  const [dept, setDept] = useState("");
  const [course, setCourse] = useState("");
  const [batch, setBatch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [type, setType] = useState<"group" | "individual">("group");
  const [descPdfName, setDescPdfName] = useState("");
  const [descPdfSize, setDescPdfSize] = useState("");
  const [descPdfDataUrl, setDescPdfDataUrl] = useState("");

  const handleDescPdfUpload = (file: File) => {
    setDescPdfName(file.name);
    const sizeStr =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;
    setDescPdfSize(sizeStr);

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      if (result) {
        setDescPdfDataUrl(result);
      }
    };
    reader.readAsDataURL(file);
  };

  const [pdfName, setPdfName] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [extractedGroups, setExtractedGroups] = useState<any[] | null>(null);
  const [extractionWarnings, setExtractionWarnings] = useState<string[]>([]);
  const [extractionError, setExtractionError] = useState<string | null>(null);

  const handlePdfUpload = async (file: File) => {
    setPdfName(file.name);
    setPdfFile(file);
    setIsExtractingPdf(true);
    setExtractionError(null);
    setExtractionWarnings([]);
    setExtractedGroups(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("registeredStudents", JSON.stringify(students));

      const res = await fetch("/api/ai/extract-groups", {
        method: "POST",
        body: formData,
      });

      const json = await res.json();
      if (json.success && json.data && json.data.groups && json.data.groups.length > 0) {
        setExtractedGroups(json.data.groups);
        if (json.data.warnings && json.data.warnings.length > 0) {
          setExtractionWarnings(json.data.warnings);
        }
      } else {
        setExtractionError(
          json.error || "No groups could be identified in this file. Please ensure the PDF or image clearly displays the group allocations and student index numbers."
        );
      }
    } catch (err: any) {
      setExtractionError(err?.message || "Failed to extract student groups with AI.");
    } finally {
      setIsExtractingPdf(false);
    }
  };

  // Dynamic courses linked strictly to selected Department AND selected Batch
  const courses = React.useMemo(() => {
    if (!dept || !batch) {
      return [];
    }
    const matchingDept = contextDepartments.find(
      (d) => d.name.toLowerCase() === dept.toLowerCase()
    );
    if (!matchingDept) return [];

    const [yearStr, semStr] = batch.split(".");
    const targetYear = Number(yearStr) || 1;
    const targetSem = Number(semStr) || 1;

    const deptCourses = contextCourses.filter(
      (c) =>
        c.departmentId === matchingDept.id &&
        Number(c.academicYear || 1) === targetYear &&
        Number(c.semester || 1) === targetSem
    );
    return deptCourses.map((c) => ({
      c: c.code,
      n: c.name,
      departmentId: c.departmentId,
      academicYear: c.academicYear,
      semester: c.semester,
    }));
  }, [contextCourses, contextDepartments, dept, batch]);

  const currentLecturer =
    lecturers.find((l) => l.email === activeLecturerEmail) || lecturers[0];

  const [reqs, setReqs] = useState<{ t: string; m: string }[]>([
    { t: "", m: "" },
  ]);

  const [d, setD] = useState<{
    proposal: { on: boolean; f: string; t: string };
    repo: { on: boolean; f: string; t: string };
    er: { on: boolean; f: string; t: string };
    report: { on: boolean; f: string; t: string };
  }>({
    proposal: { on: false, f: "", t: "" },
    repo: { on: true, f: "", t: "" },
    er: { on: false, f: "", t: "" },
    report: { on: false, f: "", t: "" },
  });

  const [isVoiceAssistantOpen, setIsVoiceAssistantOpen] = useState(false);
  const [highlightedUpload, setHighlightedUpload] = useState<"materials" | "group_pdf" | null>(null);
  const materialsUploadRef = useRef<HTMLDivElement | null>(null);
  const groupUploadRef = useRef<HTMLDivElement | null>(null);

  const handleHighlightUpload = (target: "materials" | "group_pdf") => {
    setStep(target === "materials" ? 0 : 1);
    setHighlightedUpload(target);
    setTimeout(() => {
      const el = target === "materials" ? materialsUploadRef.current : groupUploadRef.current;
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    setTimeout(() => {
      setHighlightedUpload((prev) => (prev === target ? null : prev));
    }, 3200);
  };

  // Draggable Floating Mic Button
  const [btnPos, setBtnPos] = useState<{ x: number; y: number } | null>(null);
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef<{ x: number; y: number; mouseX: number; mouseY: number }>({
    x: 0,
    y: 0,
    mouseX: 0,
    mouseY: 0,
  });
  const hasMovedRef = useRef(false);

  // Set initial position on client mount and keep clamped on window resize
  useEffect(() => {
    if (typeof window === "undefined") return;

    const clampX = (x: number) => Math.max(16, Math.min(window.innerWidth - 72, x));
    const clampY = (y: number) => Math.max(16, Math.min(window.innerHeight - 72, y));

    setBtnPos((prev) => {
      if (prev) {
        return { x: clampX(prev.x), y: clampY(prev.y) };
      }
      return {
        x: Math.max(20, window.innerWidth - 84),
        y: Math.max(20, window.innerHeight - 130),
      };
    });

    const handleResize = () => {
      setBtnPos((prev) => {
        if (!prev) return null;
        return { x: clampX(prev.x), y: clampY(prev.y) };
      });
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Global mouse & touch listeners for dragging
  useEffect(() => {
    const handleMove = (e: MouseEvent | TouchEvent) => {
      if (!isDraggingRef.current) return;
      const clientX = "touches" in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = "touches" in e ? e.touches[0].clientY : (e as MouseEvent).clientY;

      const deltaX = clientX - dragStartRef.current.mouseX;
      const deltaY = clientY - dragStartRef.current.mouseY;

      if (Math.hypot(deltaX, deltaY) > 5) {
        hasMovedRef.current = true;
      }

      const nextX = Math.max(16, Math.min(window.innerWidth - 72, dragStartRef.current.x + deltaX));
      const nextY = Math.max(16, Math.min(window.innerHeight - 72, dragStartRef.current.y + deltaY));

      setBtnPos({ x: nextX, y: nextY });
    };

    const handleEnd = () => {
      isDraggingRef.current = false;
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleEnd);
    window.addEventListener("touchmove", handleMove, { passive: false });
    window.addEventListener("touchend", handleEnd);

    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleEnd);
      window.removeEventListener("touchmove", handleMove);
      window.removeEventListener("touchend", handleEnd);
    };
  }, []);

  const handlePointerDown = (clientX: number, clientY: number) => {
    if (!btnPos) return;
    isDraggingRef.current = true;
    hasMovedRef.current = false;
    dragStartRef.current = {
      x: btnPos.x,
      y: btnPos.y,
      mouseX: clientX,
      mouseY: clientY,
    };
  };

  const handleFloatingButtonClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!hasMovedRef.current) {
      setIsVoiceAssistantOpen(true);
    }
  };

  const handleApplyVoiceFields = (
    updates: VoiceAssistantFieldUpdates,
    suggestedStep?: number
  ) => {
    setErr("");
    if (updates.title !== undefined) setTitle(updates.title);
    if (updates.dept !== undefined) setDept(updates.dept);
    if (updates.batch !== undefined) setBatch(updates.batch);
    if (updates.course !== undefined) setCourse(updates.course);
    if (updates.type !== undefined) setType(updates.type);
    if (updates.from !== undefined) setFrom(updates.from);
    if (updates.to !== undefined) setTo(updates.to);
    if (updates.reqs !== undefined) {
      setReqs(updates.reqs.length > 0 ? updates.reqs : [{ t: "", m: "" }]);
    }
    if (updates.deliverables !== undefined) {
      setD((prev) => ({
        proposal: updates.deliverables?.proposal
          ? {
            on: updates.deliverables.proposal.on,
            f: updates.deliverables.proposal.f ?? prev.proposal.f,
            t: updates.deliverables.proposal.t ?? prev.proposal.t,
          }
          : prev.proposal,
        repo: updates.deliverables?.repo
          ? {
            on: updates.deliverables.repo.on,
            f: updates.deliverables.repo.f ?? prev.repo.f,
            t: updates.deliverables.repo.t ?? prev.repo.t,
          }
          : prev.repo,
        er: updates.deliverables?.er
          ? {
            on: updates.deliverables.er.on,
            f: updates.deliverables.er.f ?? prev.er.f,
            t: updates.deliverables.er.t ?? prev.er.t,
          }
          : prev.er,
        report: updates.deliverables?.report
          ? {
            on: updates.deliverables.report.on,
            f: updates.deliverables.report.f ?? prev.report.f,
            t: updates.deliverables.report.t ?? prev.report.t,
          }
          : prev.report,
      }));
    }
    if (typeof suggestedStep === "number" && suggestedStep >= 0 && suggestedStep <= 3) {
      setStep(suggestedStep);
    }
  };

  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [isPublishing, setIsPublishing] = useState(false);

  const reqTot = () => reqs.reduce((a, r) => a + (+r.m || 0), 0);

  const resetForm = () => {
    setStep(0);
    setTitle("");
    setDept("");
    setCourse("");
    setBatch("");
    setFrom("");
    setTo("");
    setType("group");
    setDescPdfName("");
    setDescPdfSize("");
    setDescPdfDataUrl("");
    setPdfName("");
    setPdfFile(null);
    setExtractedGroups(null);
    setExtractionWarnings([]);
    setExtractionError(null);
    setIsExtractingPdf(false);
    setReqs([{ t: "", m: "" }]);
    setD({
      proposal: { on: false, f: "", t: "" },
      repo: { on: true, f: "", t: "" },
      er: { on: false, f: "", t: "" },
      report: { on: false, f: "", t: "" },
    });
    setDone(false);
    setErr("");
  };

  const handleBackNavigation = () => {
    if (onBackToProjects) {
      onBackToProjects();
    } else {
      router.push("/dashboard/projects");
    }
  };

  const stepErr = (n: number) => {
    const e: string[] = [];
    if (n === 0) {
      if (!title.trim()) e.push("a title");
      if (!dept) e.push("a department");
      if (!batch) e.push("a batch");
      if (!course) e.push("a course for the selected department and batch");
    }
    if (n === 1) {
      if (!from || !to) e.push("start and end dates");
      if (type === "group" && !pdfName) e.push("the group PDF");
    }
    if (n === 2) {
      const f = reqs.filter((r) => r.t.trim() || r.m !== "");
      if (!f.length) e.push("at least one requirement");
      else if (f.some((r) => !r.t.trim() || !(+r.m > 0)))
        e.push("a title and marks for every requirement");
      else if (reqTot() !== 100) e.push(`marks that total 100 (now ${reqTot()})`);
    }
    if (n === 3) {
      DELIVERABLES.forEach(([k, nm]) => {
        const item = d[k as keyof typeof d];
        if (item.on && (!item.f || !item.t)) {
          e.push(`dates for ${nm.toLowerCase()}`);
        } else if (item.on && item.f && item.t && new Date(item.t).getTime() <= new Date(item.f).getTime()) {
          e.push(`a due date/time after the opening time for ${nm.toLowerCase()}`);
        }
      });
    }
    return e;
  };

  const nextS = () => {
    const e = stepErr(step);
    if (e.length) {
      setErr("Please add " + e.join(", ") + ".");
      return;
    }
    setErr("");
    setStep((prev) => prev + 1);
  };

  const backS = () => {
    setErr("");
    setStep((prev) => prev - 1);
  };

  const publishP = async (): Promise<{ ok: boolean; error?: string }> => {
    for (let i = 0; i < 4; i++) {
      const e = stepErr(i);
      if (e.length) {
        const msg = "Please add " + e.join(", ") + ".";
        setStep(i);
        setErr(msg);
        return { ok: false, error: msg };
      }
    }
    setErr("");
    setIsPublishing(true);

    try {
      const [yearStr, semStr] = batch.split(".");
      const academicYear = (Number(yearStr) || 2) as 1 | 2 | 3 | 4;
      const semester = (Number(semStr) || 1) as 1 | 2;

      const matchingDept = contextDepartments.find(
        (dp) => dp.name.toLowerCase() === dept.toLowerCase()
      );

      const requirementsContent = reqs
        .filter((r) => r.t.trim())
        .map((r, i) => `${i + 1}. ${r.t.trim()} (${r.m}%)`)
        .join("\n");

      // Requirements for students without marks percentages:
      const cleanRequirements = reqs
        .filter((r) => r.t.trim())
        .map((r, i) => `${i + 1}. ${r.t.trim()}`)
        .join("\n");

      const projectPayload: Omit<Project, "id"> = {
        title: title.trim(),
        description: `${title.trim()} — academic project for ${course} (${dept}), Batch ${batch}.`,
        academicYear,
        semester,
        departmentId: matchingDept?.id || "dept-1",
        courseCode: course,
        startAt: from ? new Date(from).toISOString() : undefined,
        finishAt: to ? new Date(to).toISOString() : undefined,
        deadline: to ? new Date(to).toISOString() : new Date(Date.now() + 14 * 86400000).toISOString(),
        type: type === "group" ? "Group Project" : "Individual Project",
        projectType: type === "group" ? "group" : "individual",
        status: "Published",
        createdAt: new Date().toISOString().split("T")[0],
        requirements: cleanRequirements,
        requirementsContent: requirementsContent,
        requirementsSource: "manual",
        projectDescriptionPdfUrl: descPdfDataUrl || undefined,
        projectDescriptionFileName: descPdfName || undefined,
        projectDescriptionFileSize: descPdfSize || undefined,
        requirementsPdfName: descPdfName || undefined,
        requirementsPdfSize: descPdfSize || undefined,
        lecturerId: currentLecturer?.id || "faculty",
        lecturerName: currentLecturer?.name || "Lecturer",
        proposalRequired: Boolean(d.proposal.on),
        erDiagramRequired: Boolean(d.er.on),
        erDiagramDeadline: d.er.t ? new Date(d.er.t).toISOString() : undefined,
        databaseRequired: Boolean(d.er.on),
        databaseRequirements: d.er.on
          ? "Normalized relational database design (3NF), ER diagram, and DDL schema."
          : undefined,
        githubRequired: Boolean(d.repo.on),
        finalReportRequired: Boolean(d.report.on),
        deliverableSchedules: {
          proposal: {
            required: Boolean(d.proposal.on),
            startAt: d.proposal.f ? new Date(d.proposal.f).toISOString() : undefined,
            endAt: d.proposal.t ? new Date(d.proposal.t).toISOString() : undefined,
          },
          repo: {
            required: Boolean(d.repo.on),
            startAt: d.repo.f ? new Date(d.repo.f).toISOString() : undefined,
            endAt: d.repo.t ? new Date(d.repo.t).toISOString() : undefined,
          },
          er: {
            required: Boolean(d.er.on),
            startAt: d.er.f ? new Date(d.er.f).toISOString() : undefined,
            endAt: d.er.t ? new Date(d.er.t).toISOString() : undefined,
          },
          report: {
            required: Boolean(d.report.on),
            startAt: d.report.f ? new Date(d.report.f).toISOString() : undefined,
            endAt: d.report.t ? new Date(d.report.t).toISOString() : undefined,
          },
        },
        assignmentFileName: pdfName || descPdfName || undefined,
        assignmentSourceType: pdfName ? (/\.(png|jpe?g|webp|bmp)$/i.test(pdfName) ? "image" : "pdf") : (descPdfName ? "pdf" : "text"),
        databaseDesignConfig: d.er.on
          ? {
            enabled: true,
            isRequired: true,
            deadline: d.er.t ? new Date(d.er.t).toISOString() : to,
            expectedDesignDescription: "System relational entities, cardinalities, and constraints.",
            expectedEntities: ["Entities", "Attributes", "Keys"],
            expectedRelationships: ["1:N relationships", "Foreign keys"],
            rubricCriteria: DEFAULT_ER_DIAGRAM_RUBRIC,
          }
          : undefined,
      };

      const result = addProject(projectPayload);
      if (!result.success || !result.project) {
        throw new Error(result.error || "Failed to create project record.");
      }

      const newProjectId = result.project.id;

      // If group project: seed initial group workspaces using real groups extracted from PDF by AI
      if (type === "group" && setProjectGroups) {
        let groupsToUse = extractedGroups;

        // If extraction is still pending or wasn't triggered
        if ((!groupsToUse || groupsToUse.length === 0) && pdfFile) {
          try {
            const formData = new FormData();
            formData.append("file", pdfFile);
            formData.append("registeredStudents", JSON.stringify(students));
            const res = await fetch("/api/ai/extract-groups", {
              method: "POST",
              body: formData,
            });
            const json = await res.json();
            if (json.success && json.data && json.data.groups && json.data.groups.length > 0) {
              groupsToUse = json.data.groups;
            }
          } catch (e) {
            console.warn("PDF extraction fallback error:", e);
          }
        }

        if (groupsToUse && groupsToUse.length > 0) {
          const initialGroups: ProjectGroup[] = groupsToUse.map((eg, idx) => {
            const gNum = eg.group_number || idx + 1;
            const assignedMembers = (eg.members || []).map((m: any, mIdx: number) => {
              const matched = m.matchedStudent;
              const studentIdentity = matched?.studentId || m.student_id || matched?.id || `ST-${gNum}-${mIdx + 1}`;
              const studentName = matched?.fullName || m.full_name || "Student";
              const studentEmail = matched?.email || m.email || "";

              return {
                studentId: studentIdentity,
                fullName: studentName,
                email: studentEmail,
                department: dept,
                academicYear,
                semester,
                role: mIdx === 0 ? ("Team Lead" as const) : ("Member" as const),
                commitsCount: 0,
              };
            });

            return {
              id: `grp-${newProjectId}-${gNum}`,
              projectId: newProjectId,
              groupNumber: gNum,
              groupName: eg.group_name || `Group ${gNum}`,
              workspaceId: `ws-${newProjectId}-${gNum}`,
              members: assignedMembers,
              repoStatus: "disconnected",
              totalCommits: 0,
              status: "active",
              progress: 0,
              proposalStatus: d.proposal.on ? "submitted" : "approved",
              createdAt: new Date().toISOString().split("T")[0],
            };
          });

          setProjectGroups(newProjectId, initialGroups);
        } else {
          // Fallback only if no PDF uploaded or extraction yielded no groups
          const matchingStudents = students.filter(
            (s) =>
              (!matchingDept || s.departmentId === matchingDept.id) &&
              s.academicYear === academicYear &&
              s.semester === semester
          );
          if (matchingStudents.length > 0) {
            const groupCount = Math.max(1, Math.min(6, Math.ceil(matchingStudents.length / 4)));
            const initialGroups: ProjectGroup[] = Array.from({ length: groupCount }, (_, idx) => {
              const gNum = idx + 1;
              const assignedMembers = matchingStudents
                .filter((_, sIdx) => sIdx % groupCount === idx)
                .map((s, mIdx) => ({
                  studentId: s.studentId || s.id,
                  fullName: s.fullName,
                  email: s.email,
                  department: dept,
                  academicYear,
                  semester,
                  role: mIdx === 0 ? ("Team Lead" as const) : ("Member" as const),
                  commitsCount: 0,
                }));

              return {
                id: `grp-${newProjectId}-${gNum}`,
                projectId: newProjectId,
                groupNumber: gNum,
                groupName: `Group ${gNum}`,
                workspaceId: `ws-${newProjectId}-${gNum}`,
                members: assignedMembers,
                repoStatus: "disconnected",
                totalCommits: 0,
                status: "active",
                progress: 0,
                proposalStatus: d.proposal.on ? "submitted" : "approved",
                createdAt: new Date().toISOString().split("T")[0],
              };
            });
            setProjectGroups(newProjectId, initialGroups);
          }
        }
      }

      // If individual project: seed personal workspaces with real students
      if (type === "individual" && setProjectStudentAssignments) {
        const eligibleStudents = students.filter(
          (s) =>
            (!matchingDept || s.departmentId === matchingDept.id) &&
            s.academicYear === academicYear &&
            s.semester === semester
        );

        const assignments: ProjectStudentAssignment[] = eligibleStudents.map((s) => ({
          id: `asgn-${newProjectId}-${s.studentId || s.id}`,
          projectId: newProjectId,
          studentId: s.studentId || s.id,
          studentEmail: s.email,
          studentName: s.fullName,
          departmentId: s.departmentId || matchingDept?.id || "",
          academicYear,
          semester,
          workspaceId: `ws-ind-${newProjectId}-${(s.studentId || s.id).replace(/[^a-zA-Z0-9]/g, "").toLowerCase()}`,
          repoStatus: "disconnected",
          totalCommits: 0,
          status: "active",
          progress: 0,
          proposalStatus: d.proposal.on ? "submitted" : "approved",
          createdAt: new Date().toISOString().split("T")[0],
        }));

        setProjectStudentAssignments(newProjectId, assignments);
      }

      showToast("Project successfully published to cohort!", "success");
      setDone(true);
      return { ok: true };
    } catch (publishErr) {
      const msg = publishErr instanceof Error ? publishErr.message : "Failed to publish project";
      setErr(msg);
      return { ok: false, error: msg };
    } finally {
      setIsPublishing(false);
    }
  };

  // 1. Completion View
  if (done) {
    return (
      <div className="max-w-[1100px] mx-auto py-2 px-2.5 sm:px-4">
        <div className="crumb">
          <a onClick={handleBackNavigation}>Projects</a> / <span>Create project</span>
        </div>
        <h1 className="text-[22px] font-bold tracking-tight text-foreground mb-1">
          Project published
        </h1>
        <p className="text-muted-foreground text-sm mb-4">
          Students in the selected batch can now see it.
        </p>

        <div className="proj-card space-y-4">
          <b className="text-foreground text-base">{title}</b>
          <p className="text-muted-foreground text-sm">
            {course} · Batch {batch} · {type === "group" ? "Group" : "Individual"} project
          </p>
          <div className="proj-row mt-4">
            <button className="proj-btn p" onClick={handleBackNavigation}>
              Back to projects
            </button>
            <button className="proj-btn" onClick={resetForm}>
              Create another
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Step 1: Details
  const renderStep0 = () => (
    <>
      <div className="proj-sec">Project title</div>
      <input
        className="proj-in text-base py-3 px-3.5 bg-muted border border-border text-foreground rounded-[10px] focus:outline-none focus:border-accent"
        placeholder="e.g. Faculty Management System"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />

      <div className="proj-sec">1. Select Academic Department *</div>
      <div className="proj-grid">
        {contextDepartments.length === 0 ? (
          <div className="col-span-full p-4 rounded-xl border border-warning/40 bg-warning/10 text-warning text-xs space-y-1">
            <p className="font-semibold">No academic departments created yet.</p>
            <p className="text-[11px] text-muted-foreground">
              An administrator must create an academic department in Department Management before creating projects.
            </p>
          </div>
        ) : (
          contextDepartments.map((dItem) => (
            <div
              key={dItem.id}
              className={`proj-card proj-tile bg-card border border-border text-foreground hover:border-accent rounded-[16px] transition-all cursor-pointer ${dept.toLowerCase() === dItem.name.toLowerCase() ? "on border-accent bg-accent/10" : ""
                }`}
              onClick={() => {
                setDept(dItem.name);
                setCourse("");
              }}
            >
              <b className="text-foreground block text-base font-semibold">{dItem.name}</b>
              <span className="text-muted-foreground text-xs block mt-0.5 font-mono">Academic Department</span>
            </div>
          ))
        )}
      </div>

      <div className="proj-sec">2. Select Target Batch *</div>
      <div className="chips">
        {BATCHES.map((b) => (
          <div
            key={b}
            className={`chip bg-muted border border-border text-muted-foreground hover:border-accent cursor-pointer ${batch === b ? "on bg-accent text-background border-accent font-bold" : ""
              }`}
            onClick={() => {
              setBatch(b);
              setCourse("");
            }}
          >
            Batch {b} (Year {b.split(".")[0]}, Sem {b.split(".")[1]})
          </div>
        ))}
      </div>

      <div className="proj-sec">3. Select Course (Curriculum Courses for {dept ? dept : "Department"} · {batch ? `Batch ${batch}` : "Batch"}) *</div>
      <div className="proj-grid">
        {!dept ? (
          <div className="col-span-full p-4 rounded-xl border border-border bg-card text-muted-foreground text-xs">
            Step 1: Please select an academic department above first.
          </div>
        ) : !batch ? (
          <div className="col-span-full p-4 rounded-xl border border-border bg-card text-muted-foreground text-xs">
            Step 2: Please select a batch above to view available curriculum courses for {dept}.
          </div>
        ) : courses.length === 0 ? (
          <div className="col-span-full p-4 rounded-xl border border-warning/40 bg-warning/10 text-warning text-xs space-y-1">
            <p className="font-semibold">No courses found for {dept} in Batch {batch}.</p>
            <p className="text-[11px] text-muted-foreground">
              Please create curriculum courses for this department and batch under Course Management in Course Catalog.
            </p>
          </div>
        ) : (
          courses.map((cItem) => (
            <div
              key={cItem.c}
              className={`proj-card proj-tile bg-card border border-border text-foreground hover:border-accent rounded-[16px] transition-all cursor-pointer ${course === cItem.c ? "on border-accent bg-accent/10" : ""
                }`}
              onClick={() => setCourse(cItem.c)}
            >
              <b className="text-foreground block text-base font-semibold font-mono">{cItem.c}</b>
              <span className="text-muted-foreground text-xs block mt-0.5">{cItem.n}</span>
            </div>
          ))
        )}
      </div>

      <div className="proj-sec">Project Description & Specification PDF (Optional)</div>
      <div
        ref={materialsUploadRef}
        className={`p-4 rounded-xl border bg-card/60 space-y-3 transition-all ${
          highlightedUpload === "materials"
            ? "border-accent ring-2 ring-accent/50 shadow-lg shadow-accent/15"
            : "border-border"
        }`}
      >

        {descPdfName ? (
          <div className="p-3 rounded-xl bg-accent/10 border border-accent/20 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-lg bg-accent/20 text-accent shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-foreground truncate">{descPdfName}</p>
                <p className="text-[11px] text-muted-foreground font-mono">{descPdfSize || "PDF Document"} · Ready for student download</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDescPdfName("");
                setDescPdfSize("");
                setDescPdfDataUrl("");
              }}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
              title="Remove specification file"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <label className="proj-card block border-dashed border-2 border-border/80 hover:border-accent text-center p-5 cursor-pointer rounded-xl transition-colors bg-muted/20">
            <input
              type="file"
              accept=".pdf,.doc,.docx,.txt,.md,.rtf"
              hidden
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  handleDescPdfUpload(e.target.files[0]);
                }
              }}
            />
            <Upload className="w-5 h-5 text-muted-foreground mx-auto mb-1.5 text-accent" />
            <b className="text-foreground text-xs block">Upload Project Specification Document</b>
            <span className="text-muted-foreground text-[11px] block mt-0.5">
              PDF, Word (.docx/.doc), or Text file
            </span>
          </label>
        )}
      </div>
    </>
  );

  // 3. Step 2: Schedule & Type
  const renderStep1 = () => (
    <>
      <div className="proj-sec">Project type</div>
      <div className="proj-grid">
        <div
          className={`proj-card proj-tile bg-card border border-border text-foreground hover:border-accent rounded-[16px] transition-all cursor-pointer ${type === "group" ? "on border-accent bg-accent/10" : ""
            }`}
          onClick={() => setType("group")}
        >
          <b className="text-foreground block text-base font-semibold">Group project</b>
          <span className="text-muted-foreground text-xs block mt-0.5">Students work in groups, one repo per group</span>
        </div>
        <div
          className={`proj-card proj-tile bg-card border border-border text-foreground hover:border-accent rounded-[16px] transition-all cursor-pointer ${type === "individual" ? "on border-accent bg-accent/10" : ""
            }`}
          onClick={() => setType("individual")}
        >
          <b className="text-foreground block text-base font-semibold">Individual project</b>
          <span className="text-muted-foreground text-xs block mt-0.5">Each student submits their own work</span>
        </div>
      </div>

      {type === "group" && (
        <div
          ref={groupUploadRef}
          className={`rounded-2xl transition-all ${
            highlightedUpload === "group_pdf"
              ? "p-2 ring-2 ring-accent/60 bg-accent/5 shadow-lg shadow-accent/15"
              : ""
          }`}
        >
          <div className="proj-sec">Groups</div>
          <label className="proj-card proj-tile block border-dashed text-center p-6 cursor-pointer hover:border-accent rounded-[16px]">
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,image/*"
              hidden
              disabled={isExtractingPdf}
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  handlePdfUpload(e.target.files[0]);
                }
              }}
            />
            <b className="text-foreground">{pdfName || "Upload group list (PDF or Image)"}</b>
            <br />
            <span className="text-muted-foreground text-xs">
              {isExtractingPdf
                ? "Scanning and extracting groups with AI..."
                : pdfName
                  ? "Click to replace PDF or Image"
                  : "Click to choose a PDF or Image file (PNG, JPG, WEBP)"}
            </span>
          </label>

          {isExtractingPdf && (
            <div className="p-4 rounded-[12px] bg-accent/10 border border-accent/30 text-accent flex items-center gap-3 animate-pulse">
              <span className="w-2.5 h-2.5 rounded-full bg-accent animate-ping" />
              <div className="text-xs">
                <p className="font-semibold">AI is reading and scanning the group roster / image table...</p>
                <p className="text-muted-foreground text-[11px]">Extracting student groups, IDs, and team members.</p>
              </div>
            </div>
          )}

          {extractionError && (
            <div className="p-3.5 rounded-[12px] bg-red-950/40 border border-red-500/30 text-red-300 text-xs">
              <b>Extraction Notice:</b> {extractionError}
            </div>
          )}

          {extractedGroups && extractedGroups.length > 0 && (
            <div className="p-4 rounded-[14px] bg-card border border-emerald-500/30 text-foreground space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-emerald-400 font-bold text-sm">✓ AI Auto-Extracted</span>
                  <span className="text-xs text-muted-foreground">
                    ({extractedGroups.length} groups, {extractedGroups.reduce((acc, g) => acc + (g.members?.length || 0), 0)} students)
                  </span>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded">
                  {pdfName}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                {extractedGroups.map((g, gIdx) => (
                  <div key={gIdx} className="p-2.5 rounded-[8px] bg-muted/40 border border-border text-xs">
                    <p className="font-semibold text-accent">{g.group_name || `Group ${g.group_number || gIdx + 1}`}</p>
                    <p className="text-[11px] text-muted-foreground">{g.members?.length || 0} members</p>
                    <div className="mt-1 space-y-0.5 max-h-16 overflow-y-auto text-[10.5px]">
                      {(g.members || []).map((m: any, mIdx: number) => (
                        <div key={mIdx} className="truncate text-foreground/80">
                          {m.student_id ? `${m.student_id} - ` : ""}{m.full_name}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="proj-sec">Project duration</div>
      <div className="proj-two">
        <div className="proj-card">
          <label className="proj-label">Starts</label>
          <input
            className="proj-in"
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="proj-card">
          <label className="proj-label">Ends</label>
          <input
            className="proj-in"
            type="datetime-local"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </div>
    </>
  );

  // 4. Step 3: Requirements
  const renderStep2 = () => (
    <>
      <div className="proj-sec">What will you evaluate, and for how many marks?</div>
      {reqs.map((r, i) => (
        <div key={i} className="proj-card proj-row mb-2.5">
          <div className="proj-ic">{i + 1}</div>
          <input
            className="proj-in flex-1"
            placeholder={`Requirement ${i + 1}`}
            value={r.t}
            onChange={(e) => {
              const updated = [...reqs];
              updated[i].t = e.target.value;
              setReqs(updated);
            }}
          />
          <input
            className="proj-in w-24"
            type="number"
            min="0"
            max="100"
            placeholder="Marks"
            value={r.m}
            onChange={(e) => {
              const updated = [...reqs];
              updated[i].m = e.target.value;
              setReqs(updated);
            }}
          />
          {reqs.length > 1 && (
            <button
              className="proj-btn"
              title="Remove"
              onClick={() => {
                const updated = reqs.filter((_, idx) => idx !== i);
                setReqs(updated);
              }}
            >
              ✕
            </button>
          )}
        </div>
      ))}

      <div
        className="proj-card proj-tile text-center border-dashed cursor-pointer py-3 rounded-[16px] hover:border-accent"
        onClick={() => setReqs([...reqs, { t: "", m: "" }])}
      >
        <b className="text-foreground">+ Add requirement</b>
      </div>

      <div className="proj-card proj-row mt-3">
        <b className="text-foreground">Total marks</b>
        <span className="proj-sp"></span>
        <b
          className="text-xl font-mono tabular-nums"
          style={{
            color: reqTot() === 100 ? "var(--success)" : "var(--warning)",
          }}
        >
          {reqTot()} / 100
        </b>
      </div>
    </>
  );

  // 5. Step 4: Deliverables
  const renderStep3 = () => (
    <>
      <div className="proj-sec">Required deliverables</div>
      {DELIVERABLES.map(([k, n]) => {
        const item = d[k as keyof typeof d];
        const initials = n
          .split(" ")
          .map((w) => w[0])
          .join("")
          .slice(0, 2)
          .toUpperCase();

        return (
          <div key={k} className="proj-card mb-3">
            <div className="proj-row">
              <div className="proj-ic">{initials}</div>
              <div>
                <b className="text-foreground">{n}</b>
                <br />
                <span className={`proj-tag ${item.on ? "ok" : "no"}`}>
                  {item.on ? "Required" : "Not required"}
                </span>
              </div>
              <span className="proj-sp"></span>
              <div className="seg s">
                <button
                  type="button"
                  className={item.on ? "on" : ""}
                  onClick={() =>
                    setD((prev) => ({
                      ...prev,
                      [k]: { ...prev[k as keyof typeof d], on: true },
                    }))
                  }
                >
                  Yes
                </button>
                <button
                  type="button"
                  className={!item.on ? "on" : ""}
                  onClick={() =>
                    setD((prev) => ({
                      ...prev,
                      [k]: { ...prev[k as keyof typeof d], on: false },
                    }))
                  }
                >
                  No
                </button>
              </div>
            </div>

            {item.on && (
              <div className="proj-two mt-3.5 pt-3 border-t border-border">
                <div>
                  <label className="proj-label">Opens</label>
                  <input
                    className="proj-in"
                    type="datetime-local"
                    value={item.f}
                    onChange={(e) => {
                      const val = e.target.value;
                      setD((prev) => ({
                        ...prev,
                        [k]: { ...prev[k as keyof typeof d], f: val },
                      }));
                    }}
                  />
                </div>
                <div>
                  <label className="proj-label">Due</label>
                  <input
                    className="proj-in"
                    type="datetime-local"
                    value={item.t}
                    onChange={(e) => {
                      const val = e.target.value;
                      setD((prev) => ({
                        ...prev,
                        [k]: { ...prev[k as keyof typeof d], t: val },
                      }));
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}
    </>
  );

  return (
    <div className="max-w-[1100px] mx-auto py-2 px-2.5 sm:px-4 relative pb-48">
      {/* Breadcrumb matching prototype */}
      <div className="crumb">
        <a onClick={handleBackNavigation}>Projects</a> / <span>Create project</span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-foreground mb-1">
            Create project
          </h1>
          <p className="text-muted-foreground text-sm">Step {step + 1} of 4</p>
        </div>
      </div>

      {/* Step Chips matching prototype */}
      <div className="chips">
        {["Details", "Schedule", "Requirements", "Deliverables"].map((n, i) => (
          <div
            key={n}
            className={`chip bg-muted border border-border text-muted-foreground ${i === step ? "on bg-accent text-background border-accent font-bold" : ""
              }`}
            style={{ cursor: "default" }}
          >
            {i + 1}. {n}
          </div>
        ))}
      </div>

      {/* Step Body */}
      {step === 0 && renderStep0()}
      {step === 1 && renderStep1()}
      {step === 2 && renderStep2()}
      {step === 3 && renderStep3()}

      {/* Bottom Actions */}
      <div className="proj-row mt-6">
        <span className="proj-err">{err}</span>
        <span className="proj-sp"></span>
        {step === 0 ? (
          <button className="proj-btn" onClick={handleBackNavigation}>
            Cancel
          </button>
        ) : (
          <button className="proj-btn" onClick={backS}>
            Back
          </button>
        )}
        {step < 3 ? (
          <button className="proj-btn p" onClick={nextS}>
            Next
          </button>
        ) : (
          <button
            className="proj-btn p"
            disabled={isPublishing}
            onClick={publishP}
          >
            {isPublishing ? "Publishing..." : "Publish project"}
          </button>
        )}
      </div>

      {/* Draggable Rounded Floating AI Voice Assistant Button */}
      {!isVoiceAssistantOpen && btnPos && (
        <div
          style={{
            position: "fixed",
            left: `${btnPos.x}px`,
            top: `${btnPos.y}px`,
            zIndex: 40,
            touchAction: "none",
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            handlePointerDown(e.clientX, e.clientY);
          }}
          onTouchStart={(e) => {
            handlePointerDown(e.touches[0].clientX, e.touches[0].clientY);
          }}
          onClick={handleFloatingButtonClick}
          className="group"
        >
          <button
            type="button"
            className="relative w-14 h-14 rounded-full bg-accent text-background shadow-2xl shadow-accent/40 flex items-center justify-center cursor-grab active:cursor-grabbing hover:scale-110 active:scale-95 transition-all ring-4 ring-accent/30 select-none"
            title="AI Voice Assistant (click to open, drag anywhere on page)"
            aria-label="Open AI Voice Assistant"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-background animate-pulse absolute top-2 right-2 pointer-events-none" />
            <Mic className="w-6 h-6 text-background pointer-events-none group-hover:scale-110 transition-transform" />
          </button>
        </div>
      )}

      {/* Voice Assistant Modal */}
      <VoiceProjectAssistantModal
        isOpen={isVoiceAssistantOpen}
        onClose={() => setIsVoiceAssistantOpen(false)}
        currentFormData={{
          title,
          dept,
          batch,
          course,
          type,
          from,
          to,
          reqs,
          deliverables: d,
          hasGroupPdf: Boolean(pdfName),
          hasMaterialsPdf: Boolean(descPdfName),
        }}
        groupPdfName={pdfName}
        materialsPdfName={descPdfName}
        isExtractingGroupPdf={isExtractingPdf}
        onHighlightUpload={handleHighlightUpload}
        availableDepartments={contextDepartments.map((dp) => dp.name)}
        availableBatches={Array.from(BATCHES)}
        availableCourses={contextCourses.map((c) => ({
          code: c.code,
          name: c.name,
          departmentName: contextDepartments.find((dp) => dp.id === c.departmentId)?.name,
          academicYear: c.academicYear,
          semester: c.semester,
        }))}
        currentStep={step}
        onApplyFields={handleApplyVoiceFields}
        onNextStep={nextS}
        onPrevStep={backS}
        onPublishProject={publishP}
        isPublishing={isPublishing}
      />
    </div>
  );
}
