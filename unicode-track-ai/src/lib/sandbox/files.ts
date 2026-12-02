import fs from "fs";
import path from "path";

export interface SandboxInputFile {
  name?: string;
  path?: string;
  content: string;
}

export interface WrittenSandboxFiles {
  relativePaths: string[];
  absolutePaths: string[];
  includeDirs: string[];
}

/**
 * Normalizes a relative file path safely inside the sandbox root,
 * preserving subdirectories while stripping traversal segments.
 */
export function sanitizeRelativeSandboxPath(rawName: string, fallback: string): string {
  const normalized = String(rawName || "")
    .replace(/\\/g, "/")
    .split("/")
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== "." && seg !== "..");

  return normalized.length > 0 ? normalized.join("/") : fallback;
}

/**
 * Writes single or multi-file submissions into a sandbox directory,
 * creating subdirectories as needed and collecting unique directory paths.
 */
export async function writeSandboxFiles(
  sandboxDir: string,
  fileList: SandboxInputFile[],
  fallbackName: string
): Promise<WrittenSandboxFiles> {
  const relativePaths: string[] = [];
  const absolutePaths: string[] = [];
  const dirSet = new Set<string>([sandboxDir]);

  for (const file of fileList) {
    const safeRel = sanitizeRelativeSandboxPath(file.name || file.path || "", fallbackName);
    const fullPath = path.resolve(sandboxDir, safeRel);
    const resolvedRoot = path.resolve(sandboxDir);

    if (!fullPath.startsWith(resolvedRoot + path.sep) && fullPath !== resolvedRoot) {
      continue;
    }

    const parentDir = path.dirname(fullPath);
    await fs.promises.mkdir(parentDir, { recursive: true });
    await fs.promises.writeFile(fullPath, file.content, "utf8");

    relativePaths.push(safeRel);
    absolutePaths.push(fullPath);
    dirSet.add(parentDir);
  }

  return {
    relativePaths,
    absolutePaths,
    includeDirs: Array.from(dirSet),
  };
}
