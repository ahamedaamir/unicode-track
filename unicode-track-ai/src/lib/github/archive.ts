import dns from "dns";
import fs from "fs";
import path from "path";
import os from "os";
import { execFile, spawn } from "child_process";
import { promisify } from "util";
import { getGitHubHeaders, parseGitHubUrl } from "@/services/github/client";

try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // ignore in non-Node runtimes
}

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
  "target",
]);

const SKIP_NON_RUNNABLE_EXTS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".mp4",
  ".mov",
  ".avi",
  ".mkv",
  ".webm",
  ".mp3",
  ".wav",
  ".psd",
  ".ai",
  ".sketch",
  ".fig",
  ".exe",
  ".dmg",
  ".iso",
]);

const SOURCE_OR_CONFIG_EXT_RE =
  /\.(java|c|cc|cpp|cxx|h|hpp|py|js|mjs|cjs|ts|tsx|jsx|html|htm|css|scss|json|xml|yml|yaml|sql|properties|txt|md|sh|bat|gradle|kts|toml|ini|cfg|env|svg)$/i;

const REPO_CACHE_ROOT = path.join(os.tmpdir(), "unicodetrack-repo-cache");
const CACHE_FRESH_MS = 60_000;
const CACHE_FALLBACK_MAX_MS = 10 * 60_000;
const CACHE_MAX_AGE_MS = 2 * 60 * 60_000;

interface RepoCacheMeta {
  commitSha?: string;
  branch?: string;
  fetchedAt: number;
  filePaths: string[];
}

export interface DownloadedRepoWorkspace {
  rootTmpDir: string;
  workDir: string;
  filePaths: string[];
  cleanup: () => Promise<void>;
}

const inFlightDownloads: Map<string, Promise<RepoCacheMeta>> =
  (globalThis as any).__unicodeTrackInFlightRepoDownloads ||
  ((globalThis as any).__unicodeTrackInFlightRepoDownloads = new Map());

function createTimedAbortSignal(timeoutMs: number, parentSignal?: AbortSignal): {
  signal: AbortSignal;
  dispose: () => void;
} {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(parentSignal?.reason);

  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener("abort", onParentAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    controller.abort(new Error(`Operation timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer);
      parentSignal?.removeEventListener("abort", onParentAbort);
    },
  };
}

function shouldIncludeTreeBlob(filePath: string, sizeBytes: number): boolean {
  const parts = filePath.split("/");
  for (let i = 0; i < parts.length - 1; i++) {
    if (IGNORED_DIRS.has(parts[i])) return false;
  }
  const lower = filePath.toLowerCase();
  const ext = lower.includes(".") ? "." + lower.split(".").pop() : "";
  if (SKIP_NON_RUNNABLE_EXTS.has(ext)) return false;

  if (ext === ".jar") return sizeBytes <= 15 * 1024 * 1024;
  if (ext === ".zip" || ext === ".tar" || ext === ".gz" || ext === ".rar" || ext === ".7z") {
    return sizeBytes <= 256 * 1024;
  }
  if (SOURCE_OR_CONFIG_EXT_RE.test(lower)) {
    return sizeBytes <= 8 * 1024 * 1024;
  }
  // Keep small images/icons/fonts/data files needed at runtime, skip oversized media blobs
  return sizeBytes <= 512 * 1024;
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

async function walkWorkspaceFiles(baseDir: string, currentDir = baseDir): Promise<string[]> {
  const entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
  const files: string[] = [];
  const subdirs: string[] = [];

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(/* turbopackIgnore: true */ currentDir, entry.name);
    if (entry.isDirectory()) {
      subdirs.push(fullPath);
    } else if (entry.isFile()) {
      files.push(path.relative(baseDir, fullPath).replace(/\\/g, "/"));
    }
  }

  if (subdirs.length > 0) {
    const nested = await Promise.all(subdirs.map((d) => walkWorkspaceFiles(baseDir, d)));
    for (const arr of nested) {
      files.push(...arr);
    }
  }

  return files;
}

function runGitProcess(
  args: string[],
  timeoutMs: number,
  parentSignal?: AbortSignal
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (parentSignal?.aborted) {
      reject(new Error("Aborted"));
      return;
    }

    const child = spawn("git", args, {
      windowsHide: true,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GCM_INTERACTIVE: "never",
      },
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      parentSignal?.removeEventListener("abort", onAbort);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      reject(err);
    };

    const onAbort = () => fail(new Error("Git clone aborted"));
    parentSignal?.addEventListener("abort", onAbort, { once: true });

    const timer = setTimeout(() => {
      fail(new Error(`Git clone timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout?.on("data", (d) => {
      if (stdout.length < 256_000) stdout += d.toString("utf8");
    });
    child.stderr?.on("data", (d) => {
      if (stderr.length < 256_000) stderr += d.toString("utf8");
    });

    child.on("error", (err) => fail(err));
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(stderr.trim() || `git exited with code ${code}`));
      }
    });
  });
}

async function cloneWithGit(
  normalizedUrl: string,
  destDir: string,
  branch?: string,
  token?: string,
  signal?: AbortSignal
): Promise<{ commitSha?: string }> {
  const runAttempt = async (targetBranch?: string, authToken?: string) => {
    await fs.promises.rm(destDir, { recursive: true, force: true }).catch(() => {});
    const args: string[] = ["-c", "credential.helper="];
    if (authToken) {
      const basicAuth = Buffer.from(`x-access-token:${authToken}`).toString("base64");
      args.push("-c", `http.extraheader=Authorization: Basic ${basicAuth}`);
    }
    args.push("clone", "--depth", "1", "--single-branch", "--no-tags");
    if (targetBranch) {
      args.push("--branch", targetBranch);
    }
    args.push(`${normalizedUrl}.git`, destDir);
    await runGitProcess(args, 45_000, signal);
  };

  const tryWithAuth = async (authToken?: string) => {
    try {
      await runAttempt(branch, authToken);
    } catch (err: any) {
      if (signal?.aborted) throw err;
      const msg = String(err?.message || "");
      const branchMissing =
        Boolean(branch) &&
        (/Remote branch .* not found/i.test(msg) || /couldn't find remote ref/i.test(msg));
      if (branchMissing) {
        await runAttempt(undefined, authToken);
      } else {
        throw err;
      }
    }
  };

  try {
    await tryWithAuth(token);
  } catch (err: any) {
    if (signal?.aborted) throw err;
    const msg = String(err?.message || "");
    if (
      token &&
      /Authentication failed|401|403|could not read Username|terminal prompts disabled/i.test(msg)
    ) {
      await tryWithAuth(undefined);
    } else {
      throw err;
    }
  }

  let commitSha: string | undefined;
  try {
    const rev = await runGitProcess(["-C", destDir, "rev-parse", "HEAD"], 3000, signal);
    commitSha = rev.stdout.trim() || undefined;
  } catch {
    // ignore sha lookup error
  }

  await fs.promises.rm(path.join(/* turbopackIgnore: true */ destDir, ".git"), {
    recursive: true,
    force: true,
  }).catch(() => {});

  return { commitSha };
}

/**
 * Fetches the recursive tree from api.github.com and downloads only runnable source/config/runtime blobs
 * concurrently via GitHub's git/blobs endpoint, skipping bloated PDFs/videos/archives.
 */
async function downloadViaGitHubTreeAndBlobs(
  owner: string,
  repo: string,
  destDir: string,
  branch?: string,
  hasToken = false,
  signal?: AbortSignal
): Promise<{ commitSha?: string; filePaths: string[] }> {
  const refCandidates = branch ? [branch, "HEAD"] : ["HEAD"];
  let treeData: any = null;
  let treeErr = "Failed to fetch repository tree.";

  for (const ref of refCandidates) {
    if (signal?.aborted) throw new Error("Tree fetch aborted");
    const { signal: reqSignal, dispose } = createTimedAbortSignal(10_000, signal);
    try {
      const res = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
        {
          headers: getGitHubHeaders(),
          cache: "no-store",
          signal: reqSignal,
        }
      );
      if (res.ok) {
        treeData = await res.json();
        dispose();
        break;
      }
      treeErr = `GitHub tree API returned HTTP ${res.status}.`;
    } catch (err: any) {
      treeErr = err?.cause?.message || err?.message || treeErr;
    } finally {
      dispose();
    }
  }

  if (!treeData || !Array.isArray(treeData.tree)) {
    throw new Error(treeErr);
  }
  if (treeData.truncated) {
    throw new Error("Repository tree truncated; falling back to full archive.");
  }

  const wanted = (treeData.tree as Array<{ path: string; type: string; sha: string; size?: number }>).filter(
    (item) => item.type === "blob" && shouldIncludeTreeBlob(item.path, item.size || 0)
  );

  if (wanted.length === 0) {
    throw new Error("No runnable files found in repository tree.");
  }
  if (!hasToken && wanted.length > 30) {
    throw new Error("Unauthenticated rate limit safeguard; falling back to archive.");
  }
  if (wanted.length > 450) {
    throw new Error("Large file count; falling back to archive.");
  }

  const totalWantedBytes = wanted.reduce((sum, item) => sum + (item.size || 0), 0);
  if (totalWantedBytes > 16 * 1024 * 1024) {
    throw new Error("Filtered runnable files exceed 16MB; falling back to archive.");
  }

  // Group paths by blob SHA so duplicate files are fetched only once
  const shaToPaths = new Map<string, string[]>();
  const emptyPaths: string[] = [];

  for (const item of wanted) {
    if (!item.size) {
      emptyPaths.push(item.path);
      continue;
    }
    const list = shaToPaths.get(item.sha);
    if (list) {
      list.push(item.path);
    } else {
      shaToPaths.set(item.sha, [item.path]);
    }
  }

  await fs.promises.mkdir(destDir, { recursive: true });
  const ensuredDirs = new Set<string>([destDir]);
  const writeRepoFile = async (relPath: string, data: Buffer) => {
    const safeRel = relPath
      .replace(/\\/g, "/")
      .split("/")
      .filter((seg) => seg && seg !== "." && seg !== "..")
      .join("/");
    if (!safeRel) return;
    const fullPath = path.join(/* turbopackIgnore: true */ destDir, safeRel);
    const parent = path.dirname(fullPath);
    if (!ensuredDirs.has(parent)) {
      await fs.promises.mkdir(parent, { recursive: true });
      ensuredDirs.add(parent);
    }
    await fs.promises.writeFile(fullPath, data);
  };

  if (emptyPaths.length > 0) {
    await Promise.all(emptyPaths.map((p) => writeRepoFile(p, Buffer.alloc(0))));
  }

  const uniqueShas = Array.from(shaToPaths.entries());
  const rawHeaders = {
    ...getGitHubHeaders(),
    Accept: "application/vnd.github.raw",
  };

  let cursor = 0;
  const concurrency = Math.min(16, Math.max(1, uniqueShas.length));
  const worker = async () => {
    while (true) {
      if (signal?.aborted) throw new Error("Blob download aborted");
      const idx = cursor++;
      if (idx >= uniqueShas.length) break;
      const [sha, paths] = uniqueShas[idx];

      let buf: Buffer | null = null;
      let lastErr: any = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (signal?.aborted) throw new Error("Blob download aborted");
        const { signal: reqSignal, dispose } = createTimedAbortSignal(12_000, signal);
        try {
          const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/blobs/${sha}`, {
            headers: rawHeaders,
            cache: "no-store",
            signal: reqSignal,
          });
          if (!res.ok) {
            throw new Error(`GitHub blob API returned HTTP ${res.status}`);
          }
          buf = Buffer.from(await res.arrayBuffer());
          dispose();
          break;
        } catch (err) {
          dispose();
          lastErr = err;
        }
      }

      if (!buf) {
        throw lastErr || new Error(`Failed to fetch blob ${sha}`);
      }

      await Promise.all(paths.map((p) => writeRepoFile(p, buf!)));
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const filePaths = wanted.map((item) => item.path).sort((a, b) => a.localeCompare(b));
  return { commitSha: typeof treeData.sha === "string" ? treeData.sha : undefined, filePaths };
}

async function downloadZipToDir(
  owner: string,
  repo: string,
  destDir: string,
  extractStageDir: string,
  branch?: string,
  hasToken = false,
  signal?: AbortSignal
): Promise<{ commitSha?: string }> {
  const rawCandidates = branch
    ? hasToken
      ? [
          `https://api.github.com/repos/${owner}/${repo}/zipball/${encodeURIComponent(branch)}`,
          `https://codeload.github.com/${owner}/${repo}/zip/refs/heads/${encodeURIComponent(branch)}`,
          `https://api.github.com/repos/${owner}/${repo}/zipball`,
        ]
      : [
          `https://codeload.github.com/${owner}/${repo}/zip/refs/heads/${encodeURIComponent(branch)}`,
          `https://api.github.com/repos/${owner}/${repo}/zipball/${encodeURIComponent(branch)}`,
          `https://codeload.github.com/${owner}/${repo}/zip/HEAD`,
        ]
    : hasToken
    ? [
        `https://api.github.com/repos/${owner}/${repo}/zipball`,
        `https://codeload.github.com/${owner}/${repo}/zip/HEAD`,
      ]
    : [
        `https://codeload.github.com/${owner}/${repo}/zip/HEAD`,
        `https://api.github.com/repos/${owner}/${repo}/zipball`,
      ];

  const candidateUrls = Array.from(new Set(rawCandidates));
  let zipBuffer: Buffer | null = null;
  let lastError = "Failed to download repository archive from GitHub.";

  for (const url of candidateUrls) {
    if (signal?.aborted) throw new Error("Zip download aborted");
    const headers = url.includes("api.github.com")
      ? getGitHubHeaders()
      : { "User-Agent": "UniCodeTrack-AI-Docker-Runner" };

    const { signal: reqSignal, dispose } = createTimedAbortSignal(35_000, signal);
    try {
      const res = await fetch(url, { headers, cache: "no-store", signal: reqSignal });
      if (res.ok) {
        const arr = await res.arrayBuffer();
        zipBuffer = Buffer.from(arr);
        dispose();
        break;
      }
      lastError = `GitHub returned HTTP ${res.status} downloading repository archive.`;
    } catch (err: any) {
      if (signal?.aborted) {
        dispose();
        throw err;
      }
      lastError = err?.cause?.message || err?.message || lastError;
    } finally {
      dispose();
    }
  }

  if (!zipBuffer || zipBuffer.length === 0) {
    throw new Error(lastError);
  }

  await fs.promises.mkdir(extractStageDir, { recursive: true });
  const zipPath = path.join(/* turbopackIgnore: true */ extractStageDir, "repo.zip");
  const unpackedDir = path.join(/* turbopackIgnore: true */ extractStageDir, "unpacked");
  await Promise.all([
    fs.promises.mkdir(unpackedDir, { recursive: true }),
    fs.promises.writeFile(zipPath, zipBuffer),
  ]);

  await extractZipArchive(zipPath, unpackedDir);

  const topEntries = await fs.promises.readdir(unpackedDir, { withFileTypes: true });
  let sourceDir = unpackedDir;
  let commitSha: string | undefined;
  if (topEntries.length === 1 && topEntries[0].isDirectory()) {
    const folderName = topEntries[0].name;
    sourceDir = path.join(/* turbopackIgnore: true */ unpackedDir, folderName);
    const shaMatch = folderName.match(/-([0-9a-f]{7,40})$/i);
    if (shaMatch) commitSha = shaMatch[1];
  }

  await fs.promises.rm(destDir, { recursive: true, force: true }).catch(() => {});
  await fs.promises.rename(sourceDir, destDir).catch(async () => {
    await fs.promises.cp(sourceDir, destDir, { recursive: true });
  });

  return { commitSha };
}

async function fetchRemoteHeadSha(
  owner: string,
  repo: string,
  branch?: string
): Promise<string | undefined> {
  const ref = encodeURIComponent(branch || "HEAD");
  const { signal, dispose } = createTimedAbortSignal(2500);
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${ref}`, {
      headers: {
        ...getGitHubHeaders(),
        Accept: "application/vnd.github.sha",
      },
      cache: "no-store",
      signal,
    });
    if (!res.ok) return undefined;
    const sha = (await res.text()).trim();
    return /^[0-9a-f]{7,40}$/i.test(sha) ? sha : undefined;
  } catch {
    return undefined;
  } finally {
    dispose();
  }
}

function shaMatches(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  return a.startsWith(b) || b.startsWith(a);
}

async function pruneOldCacheEntries(): Promise<void> {
  try {
    const entries = await fs.promises.readdir(REPO_CACHE_ROOT, { withFileTypes: true });
    const now = Date.now();
    await Promise.all(
      entries.map(async (entry) => {
        if (!entry.isDirectory()) return;
        const full = path.join(/* turbopackIgnore: true */ REPO_CACHE_ROOT, entry.name);
        try {
          const stat = await fs.promises.stat(full);
          if (now - stat.mtimeMs > CACHE_MAX_AGE_MS) {
            await fs.promises.rm(full, { recursive: true, force: true });
          }
        } catch {
          // ignore
        }
      })
    );
  } catch {
    // ignore
  }
}

async function ensureRepoInCache(
  repoUrl: string,
  branch?: string,
  hintCommitSha?: string
): Promise<{ cacheFilesDir: string; meta: RepoCacheMeta }> {
  const parsed = parseGitHubUrl(repoUrl);
  if (!parsed) {
    throw new Error("Invalid GitHub repository URL.");
  }

  const token = process.env.GITHUB_TOKEN || process.env.GITHUB_ACCESS_TOKEN;
  const hasToken = Boolean(token && !token.includes("placeholder") && !token.startsWith("your-"));
  const cleanBranch = branch?.trim() || undefined;
  const cacheKey = `${parsed.owner}__${parsed.repo}__${(cleanBranch || "HEAD").replace(/[^a-zA-Z0-9_.-]/g, "_")}`;

  const cacheEntryDir = path.join(/* turbopackIgnore: true */ REPO_CACHE_ROOT, cacheKey);
  const cacheFilesDir = path.join(/* turbopackIgnore: true */ cacheEntryDir, "files");
  const metaPath = path.join(/* turbopackIgnore: true */ cacheEntryDir, "meta.json");

  // Check reusable cache first
  try {
    const [rawMeta, dirStat] = await Promise.all([
      fs.promises.readFile(metaPath, "utf8"),
      fs.promises.stat(cacheFilesDir),
    ]);
    if (dirStat.isDirectory()) {
      const meta = JSON.parse(rawMeta) as RepoCacheMeta;
      const ageMs = Date.now() - (meta.fetchedAt || 0);

      if (hintCommitSha && shaMatches(meta.commitSha, hintCommitSha)) {
        return { cacheFilesDir, meta };
      }
      if (!hintCommitSha && ageMs < CACHE_FRESH_MS) {
        return { cacheFilesDir, meta };
      }
      const remoteSha = await fetchRemoteHeadSha(parsed.owner, parsed.repo, cleanBranch);
      if (remoteSha && shaMatches(meta.commitSha, remoteSha)) {
        meta.fetchedAt = Date.now();
        await fs.promises.writeFile(metaPath, JSON.stringify(meta), "utf8").catch(() => {});
        return { cacheFilesDir, meta };
      }
      if (!remoteSha && !hintCommitSha && ageMs < CACHE_FALLBACK_MAX_MS) {
        return { cacheFilesDir, meta };
      }
    }
  } catch {
    // cache miss
  }

  const existingFlight = inFlightDownloads.get(cacheKey);
  if (existingFlight) {
    const meta = await existingFlight;
    return { cacheFilesDir, meta };
  }

  const downloadPromise = (async (): Promise<RepoCacheMeta> => {
    await fs.promises.mkdir(REPO_CACHE_ROOT, { recursive: true });
    const stageRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), "unicodetrack-stage-"));
    const treeDest = path.join(/* turbopackIgnore: true */ stageRoot, "tree");
    const gitDest = path.join(/* turbopackIgnore: true */ stageRoot, "git");
    const zipDest = path.join(/* turbopackIgnore: true */ stageRoot, "zip");
    const zipStage = path.join(/* turbopackIgnore: true */ stageRoot, "zip-stage");

    const raceController = new AbortController();

    try {
      // Primary fast path: filtered GitHub Tree + Blobs API (skips multi-MB PDFs/videos/node_modules)
      let won: { winnerDir: string; commitSha?: string; filePaths?: string[] } | null = null;
      let treeFailureMsg = "";

      if (hasToken) {
        try {
          const treeRes = await downloadViaGitHubTreeAndBlobs(
            parsed.owner,
            parsed.repo,
            treeDest,
            cleanBranch,
            hasToken,
            raceController.signal
          );
          won = {
            winnerDir: treeDest,
            commitSha: hintCommitSha || treeRes.commitSha,
            filePaths: treeRes.filePaths,
          };
        } catch (err: any) {
          treeFailureMsg = err?.message || String(err);
        }
      }

      if (!won) {
        const racers: Array<Promise<{ winnerDir: string; commitSha?: string; filePaths?: string[] }>> = [
          cloneWithGit(
            parsed.normalizedUrl,
            gitDest,
            cleanBranch,
            hasToken ? token : undefined,
            raceController.signal
          ).then((res) => ({ winnerDir: gitDest, commitSha: res.commitSha })),
          downloadZipToDir(
            parsed.owner,
            parsed.repo,
            zipDest,
            zipStage,
            cleanBranch,
            hasToken,
            raceController.signal
          ).then((res) => ({ winnerDir: zipDest, commitSha: res.commitSha })),
        ];

        if (!hasToken) {
          racers.push(
            downloadViaGitHubTreeAndBlobs(
              parsed.owner,
              parsed.repo,
              treeDest,
              cleanBranch,
              false,
              raceController.signal
            ).then((res) => ({
              winnerDir: treeDest,
              commitSha: hintCommitSha || res.commitSha,
              filePaths: res.filePaths,
            }))
          );
        }

        try {
          won = await Promise.any(racers);
        } catch (aggErr: any) {
          const errors = Array.isArray(aggErr?.errors) ? aggErr.errors : [aggErr];
          const msg = [treeFailureMsg, ...errors.map((e: any) => e?.message || String(e))]
            .filter(Boolean)
            .join(" | ");
          throw new Error(msg || "Failed to download repository from GitHub.");
        } finally {
          raceController.abort();
        }
      }

      const filePaths = won.filePaths || (await walkWorkspaceFiles(won.winnerDir)).sort((a, b) => a.localeCompare(b));

      await fs.promises.mkdir(cacheEntryDir, { recursive: true });
      const tmpCacheFiles = path.join(/* turbopackIgnore: true */ cacheEntryDir, `files_new_${Date.now()}`);
      await fs.promises.rename(won.winnerDir, tmpCacheFiles).catch(async () => {
        await fs.promises.cp(won.winnerDir, tmpCacheFiles, { recursive: true });
      });

      const oldBackup = path.join(/* turbopackIgnore: true */ cacheEntryDir, `files_old_${Date.now()}`);
      const hadExisting = await fs.promises
        .stat(cacheFilesDir)
        .then(() => true)
        .catch(() => false);
      if (hadExisting) {
        await fs.promises.rename(cacheFilesDir, oldBackup).catch(async () => {
          await fs.promises.rm(cacheFilesDir, { recursive: true, force: true });
        });
      }
      await fs.promises.rename(tmpCacheFiles, cacheFilesDir);
      if (hadExisting) {
        await fs.promises.rm(oldBackup, { recursive: true, force: true }).catch(() => {});
      }

      const meta: RepoCacheMeta = {
        commitSha: won.commitSha || hintCommitSha,
        branch: cleanBranch,
        fetchedAt: Date.now(),
        filePaths,
      };
      await fs.promises.writeFile(metaPath, JSON.stringify(meta), "utf8");
      void pruneOldCacheEntries();
      return meta;
    } finally {
      await fs.promises.rm(stageRoot, { recursive: true, force: true }).catch(() => {});
    }
  })();

  inFlightDownloads.set(cacheKey, downloadPromise);
  try {
    const meta = await downloadPromise;
    return { cacheFilesDir, meta };
  } finally {
    inFlightDownloads.delete(cacheKey);
  }
}

/**
 * Warms the local repository cache in the background without creating a run workspace.
 */
export async function prefetchGitHubRepoToCache(
  repoUrl: string,
  branch?: string,
  commitSha?: string
): Promise<void> {
  await ensureRepoInCache(repoUrl, branch, commitSha);
}

/**
 * Downloads (or retrieves from SHA-verified local cache) a GitHub repository into an isolated temp workspace.
 */
export async function downloadGitHubRepoToTemp(
  repoUrl: string,
  branch?: string,
  commitSha?: string
): Promise<DownloadedRepoWorkspace> {
  const { cacheFilesDir, meta } = await ensureRepoInCache(repoUrl, branch, commitSha);

  const rootTmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "unicodetrack-repo-"));
  const workDir = path.join(/* turbopackIgnore: true */ rootTmpDir, "repo");
  const cleanup = async () => {
    try {
      await fs.promises.rm(rootTmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failure
    }
  };

  try {
    await fs.promises.cp(cacheFilesDir, workDir, { recursive: true });
    return {
      rootTmpDir,
      workDir,
      filePaths: meta.filePaths,
      cleanup,
    };
  } catch (err) {
    await cleanup();
    throw err;
  }
}
