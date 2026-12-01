export interface DepartmentLike {
  id: string;
  name: string;
}

/**
 * Normalizes a department ID or name to a canonical department ID when available,
 * or a trimmed lowercase identifier for consistent comparison.
 */
export function normalizeDepartmentId(
  value: string | undefined | null,
  departments: DepartmentLike[] = []
): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (lower === "all" || lower === "all departments") return "all";

  const matched = departments.find(
    (d) =>
      d.id.trim().toLowerCase() === lower ||
      d.name.trim().toLowerCase() === lower
  );
  return matched ? matched.id : lower;
}

/**
 * Normalizes a batch string such as "1.1", "Batch 1.1", or "Year 1, Sem 1".
 */
export function normalizeBatch(value: string | undefined | null): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (lower === "all" || lower === "all batches") return "all";
  const match = raw.match(/(\d+)\s*\.\s*(\d+)/);
  if (match) return `${match[1]}.${match[2]}`;
  return lower;
}

/**
 * Checks whether a student belongs to the target department, batch, and institution.
 */
export function matchesStudentTarget(params: {
  studentBatch: string;
  studentDeptId?: string;
  studentAdminEmail?: string;
  targetBatch?: string;
  targetDeptId?: string;
  targetDeptName?: string;
  targetAdminEmail?: string;
  departments?: DepartmentLike[];
}): boolean {
  const {
    studentBatch,
    studentDeptId,
    studentAdminEmail,
    targetBatch,
    targetDeptId,
    targetDeptName,
    targetAdminEmail,
    departments = [],
  } = params;

  if (
    studentAdminEmail &&
    targetAdminEmail &&
    studentAdminEmail.trim().toLowerCase() !== targetAdminEmail.trim().toLowerCase()
  ) {
    return false;
  }

  const normTargetBatch = normalizeBatch(targetBatch);
  const normStudentBatch = normalizeBatch(studentBatch);
  if (normTargetBatch && normTargetBatch !== "all" && normStudentBatch) {
    if (normTargetBatch.includes("year")) {
      const studentYear = normStudentBatch.split(".")[0];
      if (!normTargetBatch.includes(`year ${studentYear}`)) {
        return false;
      }
    } else if (normTargetBatch !== normStudentBatch) {
      return false;
    }
  }

  const normStudentDept = normalizeDepartmentId(studentDeptId, departments);
  const normTargetDept = normalizeDepartmentId(
    targetDeptId || targetDeptName,
    departments
  );

  if (normTargetDept && normTargetDept !== "all" && normStudentDept) {
    if (normTargetDept !== normStudentDept) {
      return false;
    }
  }

  return true;
}
