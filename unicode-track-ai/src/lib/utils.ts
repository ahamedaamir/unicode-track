export function cn(...inputs: (string | undefined | null | false)[]): string {
  return inputs.filter(Boolean).join(" ");
}

export function formatNumber(num: number): string {
  return new Intl.NumberFormat().format(num);
}

/**
 * Sorts group-like items in numeric ascending order (Group 1, Group 2, ..., Group 10, ...).
 */
export function sortGroupsAscending<T extends { groupNumber?: number; groupName?: string }>(
  items: readonly T[]
): T[] {
  return [...items].sort(
    (a, b) =>
      (Number(a.groupNumber) || 0) - (Number(b.groupNumber) || 0) ||
      (a.groupName || "").localeCompare(b.groupName || "", undefined, { numeric: true })
  );
}
