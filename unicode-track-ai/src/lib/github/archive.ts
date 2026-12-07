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
 * Clones a GitHub repository shallowly using `git clone --depth 1 --single-branch`.
 * Uses github.com directly over HTTPS, avoiding codeload.github.com stalls/timeouts.
 */
async function tryGitShallowClone(
  normalizedUrl: string,
  destDir: string,
  branch?: string,
  token?: string
): Promise<{ ok: boolean; error?: string }> {
  const gitEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
  };

  const runAttempt = async (targetBranch?: string, authToken?: string) => {
    await fs.promises.rm(destDir, { recursive: true, force: true }).catch(() => {});
    const args: string[] = ["-c", "credential.helper="];
    if (authToken) {
      const basicAuth = Buffer.from(`x-access-token:${authToken}`).toString("base64");
      args.push("-c", `http.extraheader=Authorization: Basic ${basicAuth}`);
    }
    args.push("clone", "--depth", "1", "--single-branch");
    if (targetBranch) {
      args.push("--branch", targetBranch);
    }
    args.push(`${normalizedUrl}.git`, destDir);

    await execFileAsync("git", args, {
      timeout: 90_000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
      env: gitEnv,
    });
  };

  const tryWithAuthMode = async (authToken?: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      await runAttempt(branch, authToken);
      return { ok: true };
    } catch (err: any) {
      const msg = String(err?.stderr || err?.message || "");
      const branchMissing =
        Boolean(branch) &&
        (/Remote branch .* not found/i.test(msg) || /couldn't find remote ref/i.test(msg));
      if (branchMissing) {
        try {
          await runAttempt(undefined, authToken);
          return { ok: true };
        } catch (fallbackErr: any) {
          return { ok: false, error: String(fallbackErr?.stderr || fallbackErr?.message || msg) };
        }
      }
      return { ok: false, error: msg };
    }
  };

  const primary = await tryWithAuthMode(token);
  if (primary.ok) {
    await fs.promises.rm(path.join(/* turbopackIgnore: true */ destDir, ".git"), {
      recursive: true,
      force: true,
    }).catch(() => {});
    return { ok: true };
  }

  // If token-authenticated clone failed with an auth error on a public repo, retry anonymously
  if (
    token &&
    /Authentication failed|401|403|could not read Username|terminal prompts disabled/i.test(primary.error || "")
  ) {
    const anon = await tryWithAuthMode(undefined);
    if (anon.ok) {
      await fs.promises.rm(path.join(/* turbopackIgnore: true */ destDir, ".git"), {
        recursive: true,
        force: true,
      }).catch(() => {});
      return { ok: true };
    }
    return anon;
  }

  return primary;
}

/**
 * Downloads the full GitHub repository branch archive cleanly into a temp workspace.
 * Prefers shallow `git clone --depth 1` and falls back to GitHub zipball endpoints.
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
  const cleanBranch = branch?.trim() || undefined;

  const rootTmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "unicodetrack-repo-"));
  const cleanup = async () => {
    try {
      await fs.promises.rm(rootTmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failure
    }
  };

  try {
    // 1. Primary path: shallow git clone (fast, handles default branch cleanly, avoids codeload stalls)
    const gitWorkDir = path.join(/* turbopackIgnore: true */ rootTmpDir, "repo");
    const gitResult = await tryGitShallowClone(
      parsed.normalizedUrl,
      gitWorkDir,
      cleanBranch,
      hasToken ? token : undefined
    );

    if (gitResult.ok) {
      const filePaths = await walkWorkspaceFiles(gitWorkDir);
      filePaths.sort((a, b) => a.localeCompare(b));
      return {
        rootTmpDir,
        workDir: gitWorkDir,
        filePaths,
        cleanup,
      };
    }

    // 2. Fallback path: GitHub zipball / codeload archive with generous timeout
    await fs.promises.rm(gitWorkDir, { recursive: true, force: true }).catch(() => {});

    const rawCandidates = cleanBranch
      ? hasToken
        ? [
            `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball/${encodeURIComponent(cleanBranch)}`,
            `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball`,
            `https://codeload.github.com/${parsed.owner}/${parsed.repo}/zip/refs/heads/${encodeURIComponent(cleanBranch)}`,
            `https://codeload.github.com/${parsed.owner}/${parsed.repo}/zip/HEAD`,
          ]
        : [
            `https://codeload.github.com/${parsed.owner}/${parsed.repo}/zip/refs/heads/${encodeURIComponent(cleanBranch)}`,
            `https://codeload.github.com/${parsed.owner}/${parsed.repo}/zip/HEAD`,
            `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball/${encodeURIComponent(cleanBranch)}`,
            `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball`,
          ]
      : hasToken
      ? [
          `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball`,
          `https://codeload.github.com/${parsed.owner}/${parsed.repo}/zip/HEAD`,
        ]
      : [
          `https://codeload.github.com/${parsed.owner}/${parsed.repo}/zip/HEAD`,
          `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball`,
        ];

    const candidateUrls = Array.from(new Set(rawCandidates));
    let zipBuffer: Buffer | null = null;
    let lastError = gitResult.error || "Failed to download repository archive from GitHub.";

    for (const url of candidateUrls) {
      try {
        const headers = url.includes("api.github.com")
          ? getGitHubHeaders()
          : { "User-Agent": "UniCodeTrack-AI-Docker-Runner" };
        const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(45_000) });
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
      cleanup,
    };
  } catch (err) {
    await cleanup();
    throw err;
  }
}
