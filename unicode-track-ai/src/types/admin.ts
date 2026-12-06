import { ProjectDatabaseDesignConfig } from "./er-diagram";

export interface Department {
  id: string;
  name: string;
  createdAt: string;
  adminEmail?: string;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  departmentId?: string;
  departmentName?: string;
  academicYear?: 1 | 2 | 3 | 4;
  semester?: 1 | 2;
  createdAt: string;
  adminEmail?: string;
}

export interface Lecturer {
  id: string;
  name: string;
  email: string;
  position: "Senior" | "Probationary";
  departmentId?: string;
  assignedCourses: string[]; // Course codes, e.g. ["ICT2142", "CS492"]
  status: "Active" | "Pending First Login" | "Deactivated";
  hasChangedDefaultPassword: boolean;
  defaultPassword: string;
  createdAt: string;
  adminEmail?: string;
}

export interface Student {
  id: string;
  studentId?: string;
  fullName: string;
  email: string;
  departmentId: string;
  academicYear: 1 | 2 | 3 | 4;
  semester: 1 | 2;
  defaultPassword?: string;
  profilePhotoUrl?: string | null;
  accountStatus: "active" | "inactive";
  mustChangePassword?: boolean;
  createdAt: string;
  adminEmail?: string;
}

export interface DeliverableScheduleWindow {
  required: boolean;
  startAt?: string;
  endAt?: string;
}

export interface ProjectDeliverableSchedules {
  proposal?: DeliverableScheduleWindow;
  repo?: DeliverableScheduleWindow;
  er?: DeliverableScheduleWindow;
  report?: DeliverableScheduleWindow;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  type: "Individual Project" | "Group Project";
  projectType?: "individual" | "group" | "Individual Project" | "Group Project";
  departmentId: string;
  courseCode: string;
  courseId?: string;
  academicYear: 1 | 2 | 3 | 4;
  semester: 1 | 2;
  /** ISO date-time when students may begin work on the project. */
  startAt?: string;
  /** ISO date-time when the project closes. `deadline` is retained for legacy views. */
  finishAt?: string;
  deadline?: string;
  instructions?: string;
  requirements?: string;
  proposalRequired?: boolean;
  erDiagramRequired?: boolean;
  erDiagramDeadline?: string;
  databaseRequired?: boolean;
  databaseRequirements?: string;
  githubRequired?: boolean;
  finalReportRequired?: boolean;
  additionalRequirements?: string;
  assignmentSourceType?: "pdf" | "image" | "text" | "none";
  assignmentFilePath?: string;
  assignmentFileName?: string;
  assignmentFileSize?: string;
  assignmentText?: string;
  assignmentProcessingStatus?: "pending" | "processing" | "completed" | "error" | "not_uploaded";
  requirementsSource?: "pdf" | "ai" | "manual";
  requirementsContent?: string;
  requirementsPdfName?: string;
  requirementsPdfSize?: string;
  projectDescriptionPdfUrl?: string;
  projectDescriptionFileName?: string;
  projectDescriptionFileSize?: string;
  projectDescriptionText?: string;
  summaryEnglish?: string;
  summarySinhala?: string;
  summaryTamil?: string;
  status: "Draft" | "Published" | "Archived";
  isPast?: boolean;
  lecturerId?: string;
  lecturerName?: string;
  groupCount?: number;
  assignedStudentCount?: number;
  databaseDesignConfig?: ProjectDatabaseDesignConfig;
  deliverableSchedules?: ProjectDeliverableSchedules;
  createdAt: string;
  adminEmail?: string;
}

export interface ActivityLog {
  id: string;
  user: string;
  action: string;
  target: string;
  time: string;
  type: "department" | "course" | "lecturer" | "student" | "project" | "system";
  adminEmail?: string;
}
