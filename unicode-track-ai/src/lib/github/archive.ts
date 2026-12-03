import fs from "fs";
import path from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import { getGitHubHeaders, parseGitHubUrl } from "@/services/github/client";

const execFileAsync = promisify(execFile);

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  "dist",
  "build",
  "out",
  ".turbo",
  "coverage",
  ".vscode",
  ".idea",
  "__pycache__",
  ".venv",
  "venv",
]);

export interface DownloadedRepoWorkspace {
  rootTmpDir: string;
  workDir: string;
  filePaths: string[];
  cleanup: () => Promise<void>;
}

async function extractZipArchive(zipPath: string, destDir: string): Promise<void> {
  try {
    await execFileAsync("tar", ["-xf", zipPath, "-C", destDir], {
      timeout: 30_000,
      windowsHide: true,
    });
    return;
  } catch {
    if (process.platform === "win32") {
      await execFileAsync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`,
        ],
        { timeout: 45_000, windowsHide: true }
      );
      return;
    }
    await execFileAsync("unzip", ["-q", zipPath, "-d", destDir], {
      timeout: 30_000,
    });
  }
}

async function walkWorkspaceFiles(baseDir: string, currentDir = baseDir, acc: string[] = []): Promise<string[]> {
  const entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(/* turbopackIgnore: true */ currentDir, entry.name);
    if (entry.isDirectory()) {
      await walkWorkspaceFiles(baseDir, fullPath, acc);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, fullPath).replace(/\\/g, "/");
      acc.push(rel);
    }
  }
  return acc;
}

/**
 * Downloads the full GitHub repository branch archive in a single request and extracts it cleanly.
 */
export async function downloadGitHubRepoToTemp(
  repoUrl: string,
  branch?: string
): Promise<DownloadedRepoWorkspace> {
  const parsed = parseGitHubUrl(repoUrl);
  if (!parsed) {
    throw new Error("Invalid GitHub repository URL.");
  }

  const token = process.env.GITHUB_TOKEN || process.env.GITHUB_ACCESS_TOKEN;
  const hasToken = Boolean(token && !token.includes("placeholder") && !token.startsWith("your-"));
  const cleanBranch = branch?.trim() || "main";

  const candidateUrls = hasToken
    ? [
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball/${encodeURIComponent(cleanBranch)}`,
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball`,
      ]
    : [
        `https://codeload.github.com/${parsed.owner}/${parsed.repo}/zip/refs/heads/${encodeURIComponent(cleanBranch)}`,
        `https://codeload.github.com/${parsed.owner}/${parsed.repo}/zip/HEAD`,
        `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball/${encodeURIComponent(cleanBranch)}`,
      ];

  let zipBuffer: Buffer | null = null;
  let lastError = "Failed to download repository archive from GitHub.";

  for (const url of candidateUrls) {
    try {
      const headers = url.includes("api.github.com")
        ? getGitHubHeaders()
        : { "User-Agent": "UniCodeTrack-AI-Docker-Runner" };
      const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(12_000) });
      if (res.ok) {
        const arr = await res.arrayBuffer();
        zipBuffer = Buffer.from(arr);
        break;
      }
      lastError = `GitHub returned HTTP ${res.status} downloading repository archive.`;
    } catch (err: any) {
      lastError = err?.message || lastError;
    }
  }

  if (!zipBuffer || zipBuffer.length === 0) {
    throw new Error(lastError);
  }

  const rootTmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "unicodetrack-repo-"));
  const zipPath = path.join(/* turbopackIgnore: true */ rootTmpDir, "repo.zip");
  const extractDir = path.join(/* turbopackIgnore: true */ rootTmpDir, "extracted");
  await Promise.all([
    fs.promises.mkdir(extractDir, { recursive: true }),
    fs.promises.writeFile(zipPath, zipBuffer),
  ]);

  await extractZipArchive(zipPath, extractDir);

  // Unwrap single GitHub top-level folder (owner-repo-sha/)
  const topEntries = await fs.promises.readdir(extractDir, { withFileTypes: true });
  let workDir = extractDir;
  if (topEntries.length === 1 && topEntries[0].isDirectory()) {
    workDir = path.join(/* turbopackIgnore: true */ extractDir, topEntries[0].name);
  }

  const filePaths = await walkWorkspaceFiles(workDir);
  filePaths.sort((a, b) => a.localeCompare(b));

  return {
    rootTmpDir,
    workDir,
    filePaths,
    cleanup: async () => {
      try {
        await fs.promises.rm(rootTmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
    },
  };
}
