import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import {
  checkLocalDockerStatus,
  cleanupOldEvalContainers,
  CONTAINER_NAME_PREFIX,
  ensureRunnerImage,
  runDockerCliContainer,
  startDetachedDockerContainer,
  stopSandboxContainer,
} from "@/lib/sandbox/docker";
import { downloadGitHubRepoToTemp } from "@/lib/github/archive";
import { detectProjectRunPlan, DetectedRunPlan } from "@/services/ai/detect-entrypoint";
import { writeSandboxFiles } from "@/lib/sandbox/files";

const execFileAsync = promisify(execFile);

const globalCleanupMap: Map<string, () => Promise<void>> =
  (globalThis as any).__unicodeTrackContainerCleanups ||
  ((globalThis as any).__unicodeTrackContainerCleanups = new Map());

function shellQuote(val: string): string {
  return `'${val.replace(/'/g, `'\\''`)}'`;
}

async function waitForHttpReady(url: string, timeoutMs = 15_000, probeTimeoutMs = 2500): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(probeTimeoutMs) });
      if (res.ok || res.status < 500) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function findReferencedDbInfo(workDir: string, filePaths: string[]): Promise<{ dbNames: string[]; users: Array<{ user: string; pass: string }> }> {
  const dbNames = new Set<string>();
  const users: Array<{ user: string; pass: string }> = [];

  for (const rel of filePaths) {
    const lower = rel.toLowerCase();
    if (!lower.endsWith(".sql") && !lower.includes("database") && !lower.includes("config") && !lower.includes("db")) {
      continue;
    }
    try {
      const content = await fs.promises.readFile(path.join(/* turbopackIgnore: true */ workDir, rel), "utf8");
      const urlMatches = content.matchAll(/jdbc:mysql:\/\/[^/\s"']+\/([a-zA-Z0-9_]+)/gi);
      for (const m of urlMatches) dbNames.add(m[1]);
      const createDbMatches = content.matchAll(/CREATE\s+DATABASE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-zA-Z0-9_]+)`?/gi);
      for (const m of createDbMatches) dbNames.add(m[1]);
      const useDbMatches = content.matchAll(/\bUSE\s+`?([a-zA-Z0-9_]+)`?/gi);
      for (const m of useDbMatches) dbNames.add(m[1]);

      const userMatch = content.match(/(?:USER|USERNAME|DB_USER)\s*=\s*"([^"]+)"/i);
      const passMatch = content.match(/(?:PASS|PASSWORD|DB_PASS|DB_PASSWORD)\s*=\s*"([^"]*)"/i);
      if (userMatch?.[1]) {
        users.push({ user: userMatch[1], pass: passMatch?.[1] ?? "" });
      }
    } catch {
      // ignore
    }
  }

  return { dbNames: Array.from(dbNames), users };
}

function buildMariaDbStartupSnippet(
  sqlFiles: string[],
  dbNames: string[],
  users: Array<{ user: string; pass: string }>
): string {
  const dbSetupSql: string[] = [];
  for (const db of dbNames) {
    dbSetupSql.push(`CREATE DATABASE IF NOT EXISTS \\\`${db}\\\`;`);
  }
  dbSetupSql.push(
    `ALTER USER IF EXISTS 'root'@'localhost' IDENTIFIED BY '';`,
    `CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED BY '';`,
    `GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION;`,
    `GRANT ALL PRIVILEGES ON *.* TO 'root'@'localhost' WITH GRANT OPTION;`
  );
  for (const u of users) {
    if (u.user && u.user !== "root") {
      dbSetupSql.push(
        `CREATE USER IF NOT EXISTS '${u.user.replace(/'/g, "")}'@'localhost' IDENTIFIED BY '${u.pass.replace(/'/g, "")}';`,
        `CREATE USER IF NOT EXISTS '${u.user.replace(/'/g, "")}'@'127.0.0.1' IDENTIFIED BY '${u.pass.replace(/'/g, "")}';`,
        `GRANT ALL PRIVILEGES ON *.* TO '${u.user.replace(/'/g, "")}'@'localhost' WITH GRANT OPTION;`,
        `GRANT ALL PRIVILEGES ON *.* TO '${u.user.replace(/'/g, "")}'@'127.0.0.1' WITH GRANT OPTION;`
      );
    }
  }
  dbSetupSql.push("FLUSH PRIVILEGES;");

  const imports = sqlFiles
    .slice(0, 6)
    .map((f) => {
      const targetDb = dbNames[0] ? shellQuote(dbNames[0]) : "";
      return `(mariadb -u root ${targetDb} < ${shellQuote(`/workspace/${f}`)} || mysql -u root ${targetDb} < ${shellQuote(`/workspace/${f}`)}) || true`;
    })
    .join("\n");

  return [
    "mkdir -p /run/mysqld /var/lib/mysql && chown -R mysql:mysql /run/mysqld /var/lib/mysql",
    "if [ ! -d /var/lib/mysql/mysql ]; then (mariadb-install-db --user=mysql --datadir=/var/lib/mysql >/tmp/mariadb_init.log 2>&1 || mysql_install_db --user=mysql --datadir=/var/lib/mysql >/tmp/mariadb_init.log 2>&1 || true); fi",
    "mariadbd --user=mysql --datadir=/var/lib/mysql --bind-address=127.0.0.1 --port=3306 --daemonize >/tmp/mariadb.log 2>&1 || service mariadb start >/tmp/mariadb.log 2>&1 || true",
    "for i in $(seq 1 25); do (mariadb-admin ping -h 127.0.0.1 --silent || mysqladmin ping -h 127.0.0.1 --silent) && break; sleep 0.3; done || true",
    `(mariadb -u root -e "${dbSetupSql.join(" ")}" || mysql -u root -e "${dbSetupSql.join(" ")}") || true`,
    imports,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildCompileAndRunCommands(plan: DetectedRunPlan, workDir: string, filePaths: string[]) {
  const srcRoot = plan.sourceRoot && plan.sourceRoot !== "." ? plan.sourceRoot : ".";
  const pomFiles = filePaths
    .filter((p) => path.posix.basename(p).toLowerCase() === "pom.xml")
    .sort((a, b) => a.split("/").length - b.split("/").length);
  const pomPath = pomFiles[0];
  const hasPom = Boolean(pomPath);
  const pomDir = pomPath ? path.posix.dirname(pomPath) : ".";
  const mvnDir = pomDir && pomDir !== "." ? `/workspace/${pomDir}` : "/workspace";

  if (plan.language === "java") {
    const srcJavaFiles = filePaths.filter((p) => {
      const lower = p.toLowerCase();
      if (!lower.endsWith(".java")) return false;
      if (srcRoot === ".") return !lower.startsWith("scratch/");
      return p.startsWith(srcRoot + "/") || p === plan.entryFilePath;
    });
    const fallbackJavaFiles = filePaths.filter((p) => p.toLowerCase().endsWith(".java"));
    const selectedJava = srcJavaFiles.length > 0 ? srcJavaFiles : fallbackJavaFiles;
    const jarList = plan.jarFiles.map((j) => `/workspace/${j}`).join(":");
    const cpFlag = jarList ? `/workspace/.ut_out:${jarList}` : "/workspace/.ut_out";

    // Write manifest argfile safely inside build step for arbitrary number of files
    const argLines = selectedJava.map((f) => `/workspace/${f}`).join("\n");
    fs.writeFileSync(path.join(/* turbopackIgnore: true */ workDir, ".ut_sources.txt"), argLines, "utf8");

    const compileCmd =
      hasPom && plan.jarFiles.length === 0
        ? `cd ${shellQuote(mvnDir)} && mvn -B -T 1C -Dmaven.artifact.threads=8 -DskipTests compile && (mvn -B -q -Dmaven.artifact.threads=8 dependency:build-classpath -DincludeScope=runtime -Dmdep.outputFile=/workspace/.ut_mvn_cp.txt || true)`
        : `mkdir -p /workspace/.ut_out && javac -encoding UTF-8 -d /workspace/.ut_out ${
            jarList ? `-cp ${shellQuote(jarList)} ` : ""
          }@/workspace/.ut_sources.txt`;

    // Resolve Java main class cleanly if Gemini returned a file path
    let mainClass = plan.entrypoint;
    if (mainClass.endsWith(".java")) {
      try {
        const content = fs.readFileSync(
          path.join(/* turbopackIgnore: true */ workDir, plan.entryFilePath || mainClass),
          "utf8"
        );
        const pkg = content.match(/^\s*package\s+([A-Za-z0-9_.]+)\s*;/m)?.[1];
        const cls = path.posix.basename(mainClass, ".java");
        mainClass = pkg ? `${pkg}.${cls}` : cls;
      } catch {
        mainClass = path.posix.basename(mainClass, ".java");
      }
    }

    const runCmd =
      hasPom && plan.jarFiles.length === 0
        ? `cd ${shellQuote(mvnDir)} && if [ -f /workspace/.ut_mvn_cp.txt ]; then CP=${shellQuote(`${mvnDir}/target/classes`)}$([ -s /workspace/.ut_mvn_cp.txt ] && printf ":%s" "$(cat /workspace/.ut_mvn_cp.txt)") && java -Dfile.encoding=UTF-8 -cp "$CP" ${shellQuote(mainClass)}; else mvn -B -q exec:java -Dexec.mainClass=${shellQuote(mainClass)}; fi`
        : `java -Dfile.encoding=UTF-8 -cp ${shellQuote(cpFlag)} ${shellQuote(mainClass)}`;

    const displayCmd =
      hasPom && plan.jarFiles.length === 0
        ? `mvn -B -DskipTests compile && java -cp target/classes:... ${mainClass}`
        : `${compileCmd} && ${runCmd}`;

    return { compileCmd, runCmd, displayCmd, isMaven: hasPom && plan.jarFiles.length === 0 };
  }

  if (plan.language === "c" || plan.language === "cpp") {
    const isCpp = plan.language === "cpp";
    const compiler = isCpp ? "g++" : "gcc";
    const srcExt = isCpp ? /\.(cpp|cc|cxx|c)$/i : /\.c$/i;
    const sourceFiles = filePaths.filter((p) => {
      if (!srcExt.test(p)) return false;
      if (srcRoot === ".") return !p.toLowerCase().startsWith("scratch/");
      return p.startsWith(srcRoot + "/");
    });
    const allDirs = Array.from(
      new Set(
        filePaths
          .filter((p) => /\.(c|h|cpp|hpp|cc)$/i.test(p))
          .map((p) => `/workspace/${path.posix.dirname(p)}`)
          .map((d) => (d.endsWith("/.") ? "/workspace" : d))
      )
    );
    const incFlags = ["-I/workspace", ...allDirs.map((d) => `-I${shellQuote(d)}`)].join(" ");
    const filesArgs = (sourceFiles.length > 0 ? sourceFiles : [plan.entryFilePath])
      .map((f) => shellQuote(`/workspace/${f}`))
      .join(" ");
    const stdFlag = isCpp ? "-std=c++17" : "-std=c11";
    const compileCmd = `${compiler} -O2 ${stdFlag} -Wall -Wextra -Wno-unused-parameter ${incFlags} -o /workspace/.ut_bin ${filesArgs}`;
    const runCmd = "/workspace/.ut_bin";
    return { compileCmd, runCmd, displayCmd: `${compileCmd} && ${runCmd}` };
  }

  if (plan.language === "python") {
    const reqTxt = filePaths.find((p) => path.posix.basename(p).toLowerCase() === "requirements.txt");
    const entryDir = path.posix.dirname(plan.entryFilePath);
    const pyPath = entryDir && entryDir !== "." ? `/workspace:/workspace/${entryDir}` : "/workspace";
    const compileCmd = reqTxt ? `pip install --no-cache-dir -q -r ${shellQuote(`/workspace/${reqTxt}`)} || true` : "true";
    const runCmd = `PYTHONPATH=${shellQuote(pyPath)} python3 -u ${shellQuote(`/workspace/${plan.entryFilePath}`)}`;
    return { compileCmd, runCmd, displayCmd: `python3 -u ${plan.entryFilePath}` };
  }

  if (plan.language === "node" || plan.language === "web") {
    const pkgFiles = filePaths
      .filter((p) => !p.includes("node_modules/") && path.posix.basename(p).toLowerCase() === "package.json")
      .sort((a, b) => a.split("/").length - b.split("/").length);
    const pkgPath = pkgFiles[0];

    if (pkgPath) {
      const pkgDir = path.posix.dirname(pkgPath);
      const appDir = pkgDir && pkgDir !== "." ? `/workspace/${pkgDir}` : "/workspace";
      let pkgJson: any = {};
      try {
        const raw = fs.readFileSync(path.join(/* turbopackIgnore: true */ workDir, pkgPath), "utf8");
        pkgJson = JSON.parse(raw);
      } catch {
        // ignore invalid package.json and fall back to npm start
      }

      const allDeps = { ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) };
      const scripts = pkgJson.scripts || {};
      const hasNext = Boolean(allDeps.next);
      const hasVite = Boolean(allDeps.vite);
      const hasCra = Boolean(allDeps["react-scripts"]);
      const port = hasVite ? 5173 : hasNext || hasCra ? 3000 : plan.exposedPort || 3000;

      const compileCmd = `cd ${shellQuote(appDir)} && npm install --no-audit --no-fund --prefer-offline`;
      let runCmd = `cd ${shellQuote(appDir)} && PORT=${port} HOST=0.0.0.0 npm start`;
      let displayRun = "npm start";

      if (plan.runtimeMode === "cli") {
        const entryPath = plan.entryFilePath && !plan.entryFilePath.endsWith("package.json") ? plan.entryFilePath : "index.js";
        runCmd = `cd ${shellQuote(appDir)} && node ${shellQuote(`/workspace/${entryPath}`)}`;
        displayRun = `node ${entryPath}`;
      } else if (hasNext) {
        if (scripts.dev || !scripts.start) {
          runCmd = `cd ${shellQuote(appDir)} && NEXT_TELEMETRY_DISABLED=1 PORT=${port} HOSTNAME=0.0.0.0 npx --no-install next dev -H 0.0.0.0 -p ${port}`;
          displayRun = `npx next dev -H 0.0.0.0 -p ${port}`;
        } else {
          runCmd = `cd ${shellQuote(appDir)} && NEXT_TELEMETRY_DISABLED=1 npm run build && PORT=${port} HOSTNAME=0.0.0.0 npx --no-install next start -H 0.0.0.0 -p ${port}`;
          displayRun = `npm run build && npx next start -H 0.0.0.0 -p ${port}`;
        }
      } else if (hasVite) {
        runCmd = `cd ${shellQuote(appDir)} && HOST=0.0.0.0 npx --no-install vite --host 0.0.0.0 --port ${port} --strictPort`;
        displayRun = `npx vite --host 0.0.0.0 --port ${port}`;
      } else if (hasCra) {
        runCmd = `cd ${shellQuote(appDir)} && BROWSER=none CI=true HOST=0.0.0.0 PORT=${port} npm start`;
        displayRun = `BROWSER=none HOST=0.0.0.0 PORT=${port} npm start`;
      } else if (scripts.start) {
        runCmd = `cd ${shellQuote(appDir)} && BROWSER=none HOST=0.0.0.0 HOSTNAME=0.0.0.0 PORT=${port} npm start`;
        displayRun = "npm start";
      } else if (scripts.dev) {
        runCmd = `cd ${shellQuote(appDir)} && BROWSER=none HOST=0.0.0.0 HOSTNAME=0.0.0.0 PORT=${port} npm run dev`;
        displayRun = "npm run dev";
      } else {
        const fallbackEntry = filePaths.find((p) => /^(server|app|index)\.(js|mjs|cjs)$/i.test(path.posix.basename(p))) || "index.js";
        runCmd = `cd ${shellQuote(appDir)} && PORT=${port} HOST=0.0.0.0 node ${shellQuote(`/workspace/${fallbackEntry}`)}`;
        displayRun = `node ${fallbackEntry}`;
      }

      return {
        compileCmd,
        runCmd,
        displayCmd: `npm install && ${displayRun}`,
        isMaven: false,
        isNodeOrWeb: true,
        effectivePort: port,
      };
    }

    const htmlFiles = filePaths
      .filter((p) => !p.includes("node_modules/") && path.posix.basename(p).toLowerCase() === "index.html")
      .sort((a, b) => a.split("/").length - b.split("/").length);
    const htmlDir = htmlFiles[0] ? path.posix.dirname(htmlFiles[0]) : ".";
    const webDir = htmlDir && htmlDir !== "." ? `/workspace/${htmlDir}` : "/workspace";
    const port = 8080;
    const runCmd = `cd ${shellQuote(webDir)} && python3 -m http.server ${port} --bind 0.0.0.0`;
    return {
      compileCmd: "true",
      runCmd,
      displayCmd: runCmd,
      isMaven: false,
      isNodeOrWeb: true,
      effectivePort: port,
    };
  }

  return { compileCmd: "true", runCmd: "echo 'Unsupported project type for execution'", displayCmd: "unsupported" };
}

export async function POST(req: NextRequest) {
  let workspaceCleanup: (() => Promise<void>) | null = null;
  let keepWorkspace = false;

  try {
    // 1. Check local Docker Desktop status FIRST
    const dockerStatus = await checkLocalDockerStatus();
    if (!dockerStatus.online) {
      return NextResponse.json(
        {
          success: false,
          dockerOffline: true,
          status: "docker_offline",
          error: "Local Docker is currently offline",
          details: dockerStatus.message,
        },
        { status: 503 }
      );
    }

    const body = await req.json();
    const { repoUrl, branch, stdin = "", previousContainerId, files: inlineFiles } = body;

    if (previousContainerId) {
      await stopSandboxContainer(previousContainerId);
    }
    await cleanupOldEvalContainers();

    // 2. Ensure unicodetrack-runner image exists (auto-builds if missing)
    await ensureRunnerImage();

    // 3. Download full GitHub repo (or use inline files fallback)
    let workDir = "";
    let filePaths: string[] = [];

    if (repoUrl && typeof repoUrl === "string") {
      const downloaded = await downloadGitHubRepoToTemp(repoUrl, branch);
      workDir = downloaded.workDir;
      filePaths = downloaded.filePaths;
      workspaceCleanup = downloaded.cleanup;
    } else if (Array.isArray(inlineFiles) && inlineFiles.length > 0) {
      const tmpRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), "unicodetrack-inline-"));
      workDir = tmpRoot;
      const written = await writeSandboxFiles(tmpRoot, inlineFiles, "Main.java");
      filePaths = written.relativePaths;
      workspaceCleanup = async () => {
        await fs.promises.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
      };
    } else {
      return NextResponse.json(
        { success: false, error: "A GitHub repository URL or source files are required." },
        { status: 400 }
      );
    }

    // 4. Gemini AI smart project & entrypoint detection
    const plan = await detectProjectRunPlan(workDir, filePaths);
    if (plan.language === "unknown") {
      return NextResponse.json({
        success: false,
        status: "unsupported",
        plan,
        error: "Could not identify a runnable language entrypoint in this repository.",
      });
    }

    const {
      compileCmd,
      runCmd,
      displayCmd,
      isMaven = false,
      isNodeOrWeb = false,
      effectivePort,
    } = buildCompileAndRunCommands(plan, workDir, filePaths);
    const dbInfo = plan.needsDatabase
      ? await findReferencedDbInfo(workDir, filePaths)
      : { dbNames: [], users: [] };

    // 5. Execute in Local Docker based on runtimeMode
    if (plan.runtimeMode === "cli") {
      const dbInit = plan.needsDatabase
        ? buildMariaDbStartupSnippet(plan.sqlFiles, dbInfo.dbNames, dbInfo.users)
        : "";
      const fullCmd = [dbInit, compileCmd, runCmd].filter(Boolean).join(" && ");
      const needsNetForBuild = isMaven || isNodeOrWeb || (plan.language === "python" && compileCmd !== "true");

      const execRes = await runDockerCliContainer({
        workDir,
        shellCommand: fullCmd,
        stdin,
        timeoutMs: isMaven || isNodeOrWeb ? 300_000 : needsNetForBuild ? 60_000 : 25_000,
        allowNetwork: needsNetForBuild,
        mountMavenCache: isMaven,
        mountNpmCache: isNodeOrWeb,
        cpus: isMaven || isNodeOrWeb ? 2 : 1,
        memory: isMaven || isNodeOrWeb ? "2048m" : "768m",
      });

      return NextResponse.json({
        success: execRes.exitCode === 0,
        mode: "cli",
        status: execRes.timedOut ? "build_timeout" : execRes.exitCode === 0 ? "success" : "runtime_error",
        plan,
        command: displayCmd,
        stdout: execRes.stdout,
        stderr: execRes.stderr,
        exitCode: execRes.exitCode,
        executionTimeSeconds: execRes.durationSec,
      });
    }

    // Phase A for GUI / Web: Verify compilation / dependency install cleanly BEFORE launching detached GUI/Web container
    if (compileCmd && compileCmd !== "true") {
      const isHeavyBuild = isMaven || isNodeOrWeb;
      const compileRes = await runDockerCliContainer({
        workDir,
        shellCommand: compileCmd,
        timeoutMs: isHeavyBuild ? 300_000 : 45_000,
        allowNetwork: isHeavyBuild || plan.language === "python",
        mountMavenCache: isMaven,
        mountNpmCache: isNodeOrWeb,
        cpus: isHeavyBuild ? 2 : 1,
        memory: isHeavyBuild ? "2048m" : "768m",
      });
      if (compileRes.exitCode !== 0) {
        return NextResponse.json({
          success: false,
          mode: plan.runtimeMode,
          status: compileRes.timedOut ? "build_timeout" : "compilation_error",
          plan,
          command: displayCmd,
          stdout: compileRes.stdout,
          stderr: compileRes.stderr,
          error: compileRes.stderr || compileRes.stdout || "Build or dependency install failed.",
          exitCode: compileRes.exitCode,
        });
      }
    }

    // Phase B: Launch Detached GUI (noVNC) or Web Server Container
    const containerName = `${CONTAINER_NAME_PREFIX}${Date.now().toString(36)}`;
    const dbInit = plan.needsDatabase
      ? buildMariaDbStartupSnippet(plan.sqlFiles, dbInfo.dbNames, dbInfo.users)
      : "";

    if (plan.runtimeMode === "gui") {
      const guiScript = `
set -e
Xvfb :99 -screen 0 1280x800x24 -ac >/tmp/xvfb.log 2>&1 &
export DISPLAY=:99
sleep 0.6
openbox >/tmp/openbox.log 2>&1 &
x11vnc -display :99 -forever -shared -nopw -rfbport 5900 -q >/tmp/vnc.log 2>&1 &
websockify --web=/usr/share/novnc 6080 localhost:5900 >/tmp/novnc.log 2>&1 &
${dbInit}
(${runCmd}) >/tmp/app.log 2>&1 &
APP_PID=$!
sleep 1
echo "[GUI Container Started] App PID: $APP_PID"
tail -f /tmp/app.log
`;
      const { hostPort } = await startDetachedDockerContainer({
        containerName,
        workDir,
        containerPort: 6080,
        shellCommand: guiScript,
        mountMavenCache: isMaven,
      });

      const ready = await waitForHttpReady(`http://127.0.0.1:${hostPort}/vnc.html`, 25_000);
      if (!ready) {
        const logs = await execFileAsync("docker", ["logs", "--tail", "40", containerName]).catch(() => ({
          stdout: "",
          stderr: "",
        }));
        await stopSandboxContainer(containerName);
        return NextResponse.json(
          {
            success: false,
            mode: "gui",
            status: "runtime_error",
            plan,
            error: "GUI container failed to expose noVNC display.",
            stderr: logs.stderr || logs.stdout,
          },
          { status: 500 }
        );
      }

      keepWorkspace = true;
      if (workspaceCleanup) {
        globalCleanupMap.set(containerName, workspaceCleanup);
      }

      // Grab initial app logs after brief startup
      await new Promise((r) => setTimeout(r, 1200));
      const logOut = await execFileAsync("docker", ["exec", containerName, "cat", "/tmp/app.log"]).catch(() => ({
        stdout: "",
        stderr: "",
      }));

      return NextResponse.json({
        success: true,
        mode: "gui",
        status: "running",
        containerId: containerName,
        previewUrl: `http://localhost:${hostPort}/vnc.html?autoconnect=true&resize=scale`,
        plan,
        command: displayCmd,
        stdout: logOut.stdout || "GUI desktop session active in noVNC.",
        stderr: logOut.stderr || "",
      });
    }

    // Web server mode
    const port = effectivePort || plan.exposedPort || 3000;
    const webScript = `
set -e
${dbInit}
${runCmd}
`;
    const { hostPort } = await startDetachedDockerContainer({
      containerName,
      workDir,
      containerPort: port,
      shellCommand: webScript,
      mountMavenCache: isMaven,
      mountNpmCache: isNodeOrWeb,
      cpus: isNodeOrWeb ? 2 : 1.5,
      memory: isNodeOrWeb ? "2048m" : "1024m",
    });

    const webReady = await waitForHttpReady(`http://127.0.0.1:${hostPort}`, 90_000, 15_000);
    if (!webReady) {
      const logs = await execFileAsync("docker", ["logs", "--tail", "60", containerName]).catch(() => ({
        stdout: "",
        stderr: "",
      }));
      await stopSandboxContainer(containerName);
      return NextResponse.json(
        {
          success: false,
          mode: "web",
          status: "runtime_error",
          plan,
          command: displayCmd,
          error: `Web server did not respond on port ${port} inside container.`,
          stdout: logs.stdout,
          stderr: logs.stderr || logs.stdout,
        },
        { status: 500 }
      );
    }

    keepWorkspace = true;
    if (workspaceCleanup) {
      globalCleanupMap.set(containerName, workspaceCleanup);
    }

    const webLogs = await execFileAsync("docker", ["logs", "--tail", "25", containerName]).catch(() => ({
      stdout: "",
      stderr: "",
    }));

    return NextResponse.json({
      success: true,
      mode: "web",
      status: "running",
      containerId: containerName,
      previewUrl: `http://localhost:${hostPort}`,
      plan,
      command: displayCmd,
      stdout: webLogs.stdout || `Web server listening inside Docker on http://localhost:${hostPort}`,
      stderr: webLogs.stderr || "",
    });
  } catch (err: any) {
    console.error("Docker run API error:", err);
    return NextResponse.json(
      {
        success: false,
        status: "runtime_error",
        error: err?.message || "Failed to execute project inside local Docker.",
      },
      { status: 500 }
    );
  } finally {
    if (!keepWorkspace && workspaceCleanup) {
      await workspaceCleanup();
    }
  }
}
