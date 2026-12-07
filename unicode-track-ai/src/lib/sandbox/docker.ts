import { execFile, spawn } from "child_process";
import { promisify } from "util";
import path from "path";
import fs from "fs";

const execFileAsync = promisify(execFile);

export const RUNNER_IMAGE_NAME = "unicodetrack-runner:latest";
export const RUNNER_IMAGE_VERSION = "2.0";
export const CONTAINER_NAME_PREFIX = "unicodetrack-eval-";
export const MAVEN_CACHE_VOLUME = "unicodetrack-m2-cache";
export const NPM_CACHE_VOLUME = "unicodetrack-npm-cache";
export const NODE_MODULES_CACHE_VOLUME = "unicodetrack-nm-cache";

export interface LocalDockerStatus {
  online: boolean;
  serverVersion?: string;
  imageReady: boolean;
  message: string;
}

const IMAGE_READY_GLOBAL_KEY = "__unicodeTrackRunnerImageVersion";

function getCachedRunnerImageReady(): boolean {
  return (globalThis as any)[IMAGE_READY_GLOBAL_KEY] === RUNNER_IMAGE_VERSION;
}

function setCachedRunnerImageReady(ready: boolean): void {
  (globalThis as any)[IMAGE_READY_GLOBAL_KEY] = ready ? RUNNER_IMAGE_VERSION : null;
}

/**
 * Checks whether local Docker Desktop is running and reachable on this PC.
 */
export async function checkLocalDockerStatus(): Promise<LocalDockerStatus> {
  try {
    const { stdout } = await execFileAsync(
      "docker",
      ["info", "--format", "{{.ServerVersion}}"],
      { timeout: 4000, windowsHide: true }
    );
    const serverVersion = stdout.trim();
    if (!serverVersion) {
      setCachedRunnerImageReady(false);
      return {
        online: false,
        imageReady: false,
        message: "Local Docker is currently offline. Please open Docker Desktop.",
      };
    }

    let imageReady = getCachedRunnerImageReady();
    if (!imageReady) {
      try {
        const { stdout: verOut } = await execFileAsync(
          "docker",
          ["image", "inspect", RUNNER_IMAGE_NAME, "--format", '{{ index .Config.Labels "org.unicodetrack.runner.version" }}'],
          {
            timeout: 3000,
            windowsHide: true,
          }
        );
        imageReady = verOut.trim() === RUNNER_IMAGE_VERSION;
        setCachedRunnerImageReady(imageReady);
      } catch {
        imageReady = false;
        setCachedRunnerImageReady(false);
      }
    }

    return {
      online: true,
      serverVersion,
      imageReady,
      message: imageReady
        ? `Local Docker Desktop v${serverVersion} is online.`
        : `Local Docker Desktop v${serverVersion} is online (runner image v${RUNNER_IMAGE_VERSION} will build on first run).`,
    };
  } catch {
    setCachedRunnerImageReady(false);
    return {
      online: false,
      imageReady: false,
      message: "Local Docker is currently offline. Please open Docker Desktop to run projects.",
    };
  }
}

/**
 * Ensures the unicodetrack-runner:latest image exists locally, building it from docker/runner.Dockerfile if absent.
 */
export async function ensureRunnerImage(): Promise<void> {
  if (getCachedRunnerImageReady()) {
    return;
  }

  try {
    const { stdout: verOut } = await execFileAsync(
      "docker",
      ["image", "inspect", RUNNER_IMAGE_NAME, "--format", '{{ index .Config.Labels "org.unicodetrack.runner.version" }}'],
      {
        timeout: 3000,
        windowsHide: true,
      }
    );
    if (verOut.trim() === RUNNER_IMAGE_VERSION) {
      setCachedRunnerImageReady(true);
      return;
    }
  } catch {
    // Build/upgrade image from docker/runner.Dockerfile
  }

  const dockerDir = path.resolve(process.cwd(), "docker");
  const dockerfilePath = path.join(/* turbopackIgnore: true */ dockerDir, "runner.Dockerfile");
  if (!fs.existsSync(dockerfilePath)) {
    throw new Error("Missing docker/runner.Dockerfile for building the local sandbox image.");
  }

  await execFileAsync(
    "docker",
    ["build", "-t", RUNNER_IMAGE_NAME, "-f", dockerfilePath, dockerDir],
    {
      timeout: 600_000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    }
  );
  setCachedRunnerImageReady(true);
}

/**
 * Normalizes a Windows or POSIX host path for Docker -v bind mounting.
 */
export function toDockerMountPath(hostPath: string): string {
  return path.resolve(hostPath).replace(/\\/g, "/");
}

/**
 * Stops and removes a single evaluation sandbox container if its name matches our prefix.
 */
export async function stopSandboxContainer(containerIdOrName: string): Promise<boolean> {
  const clean = String(containerIdOrName || "").trim();
  if (!clean || !clean.startsWith(CONTAINER_NAME_PREFIX)) {
    return false;
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(clean)) {
    return false;
  }
  try {
    await execFileAsync("docker", ["rm", "-f", clean], {
      timeout: 6000,
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Cleans up old evaluation containers so local PC memory stays free.
 */
export async function cleanupOldEvalContainers(keepName?: string): Promise<void> {
  try {
    const { stdout } = await execFileAsync(
      "docker",
      ["ps", "-a", "--filter", `name=${CONTAINER_NAME_PREFIX}`, "--format", "{{.Names}}"],
      { timeout: 4000, windowsHide: true }
    );
    const names = stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((n) => n && n.startsWith(CONTAINER_NAME_PREFIX) && n !== keepName);

    for (const name of names) {
      await stopSandboxContainer(name);
    }
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Executes a short-lived CLI docker run command with optional stdin and timeout.
 */
export async function runDockerCliContainer(options: {
  workDir: string;
  shellCommand: string;
  stdin?: string;
  timeoutMs?: number;
  allowNetwork?: boolean;
  mountMavenCache?: boolean;
  mountNpmCache?: boolean;
  mountNodeModulesCache?: boolean;
  cpus?: number;
  memory?: string;
}): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean; durationSec: string }> {
  const mountPath = toDockerMountPath(options.workDir);
  const timeoutMs = options.timeoutMs ?? 20_000;
  const cpus = options.cpus ?? 1;
  const memory = options.memory ?? "768m";
  const cliContainerName = `${CONTAINER_NAME_PREFIX}cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const args = [
    "run",
    "--rm",
    "-i",
    "--name",
    cliContainerName,
    `--cpus=${cpus}`,
    `--memory=${memory}`,
    "--pids-limit=256",
    ...(options.allowNetwork ? [] : ["--network=none"]),
    "-v",
    `${mountPath}:/workspace`,
    ...(options.mountMavenCache ? ["-v", `${MAVEN_CACHE_VOLUME}:/root/.m2`] : []),
    ...(options.mountNpmCache ? ["-v", `${NPM_CACHE_VOLUME}:/root/.npm`] : []),
    ...(options.mountNodeModulesCache ? ["-v", `${NODE_MODULES_CACHE_VOLUME}:/opt/ut-nm-cache`] : []),
    "-w",
    "/workspace",
    RUNNER_IMAGE_NAME,
    "bash",
    "-lc",
    options.shellCommand,
  ];

  const startHr = process.hrtime.bigint();
  let stdout = "";
  let stderr = "";
  let exitCode = 0;
  let timedOut = false;

  await new Promise<void>((resolve) => {
    const child = spawn("docker", args, { windowsHide: true });
    const timer = setTimeout(() => {
      timedOut = true;
      void stopSandboxContainer(cliContainerName);
      child.kill("SIGKILL");
    }, timeoutMs);

    child.stdout?.on("data", (d) => {
      if (stdout.length < 512_000) stdout += d.toString("utf8");
    });
    child.stderr?.on("data", (d) => {
      if (stderr.length < 512_000) stderr += d.toString("utf8");
    });

    if (options.stdin && child.stdin) {
      child.stdin.write(options.stdin);
    }
    child.stdin?.end();

    child.on("close", (code) => {
      clearTimeout(timer);
      exitCode = typeof code === "number" ? code : timedOut ? 124 : 1;
      resolve();
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      stderr += err.message;
      exitCode = 1;
      resolve();
    });
  });

  if (timedOut) {
    stderr += `\n[TIMEOUT] Execution exceeded ${Math.round(timeoutMs / 1000)}s limit inside container.`;
  }

  const endHr = process.hrtime.bigint();
  const durationSec = (Number(endHr - startHr) / 1e9).toFixed(3);
  return { stdout, stderr, exitCode, timedOut, durationSec };
}

/**
 * Starts a detached long-running Docker container (GUI noVNC or Web Preview) and resolves its mapped localhost port.
 */
export async function startDetachedDockerContainer(options: {
  containerName: string;
  workDir: string;
  containerPort: number;
  shellCommand: string;
  mountMavenCache?: boolean;
  mountNpmCache?: boolean;
  mountNodeModulesCache?: boolean;
  cpus?: number;
  memory?: string;
}): Promise<{ hostPort: number; containerId: string }> {
  const mountPath = toDockerMountPath(options.workDir);
  const cpus = options.cpus ?? 1.5;
  const memory = options.memory ?? "1024m";
  const args = [
    "run",
    "-d",
    "--name",
    options.containerName,
    `--cpus=${cpus}`,
    `--memory=${memory}`,
    "--pids-limit=256",
    "-p",
    `127.0.0.1:0:${options.containerPort}`,
    "-v",
    `${mountPath}:/workspace`,
    ...(options.mountMavenCache ? ["-v", `${MAVEN_CACHE_VOLUME}:/root/.m2`] : []),
    ...(options.mountNpmCache ? ["-v", `${NPM_CACHE_VOLUME}:/root/.npm`] : []),
    ...(options.mountNodeModulesCache ? ["-v", `${NODE_MODULES_CACHE_VOLUME}:/opt/ut-nm-cache`] : []),
    "-w",
    "/workspace",
    RUNNER_IMAGE_NAME,
    "bash",
    "-lc",
    options.shellCommand,
  ];

  const { stdout } = await execFileAsync("docker", args, {
    timeout: 15_000,
    windowsHide: true,
  });
  const containerId = stdout.trim();

  try {
    const portOut = await execFileAsync(
      "docker",
      ["port", options.containerName, String(options.containerPort)],
      { timeout: 5000, windowsHide: true }
    );
    const match = portOut.stdout.match(/:(\d+)/);
    if (!match) {
      throw new Error(`Could not determine mapped host port for ${options.containerName}.`);
    }

    return {
      hostPort: Number(match[1]),
      containerId,
    };
  } catch (err) {
    await stopSandboxContainer(options.containerName);
    throw err;
  }
}
