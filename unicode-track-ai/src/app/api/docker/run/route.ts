import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import { execFile } from "child_process";
import { promisify } from "util";
import {
  checkLocalDockerStatus,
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

async function isContainerRunning(containerName: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      "docker",
      ["inspect", "-f", "{{.State.Running}}", containerName],
      { timeout: 2500, windowsHide: true }
    );
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}

async function waitForContainerHttpReady(
  containerName: string,
  url: string,
  timeoutMs = 55_000
): Promise<{ ready: boolean; exitedEarly: boolean }> {
  const deadline = Date.now() + timeoutMs;
  let iter = 0;

  while (Date.now() < deadline) {
    try {
<<<<<<< HEAD
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
=======
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
>>>>>>> feat-doc
      if (res.ok || res.status < 500) {
        return { ready: true, exitedEarly: false };
      }
    } catch {
      // retry while starting
    }

    // Check every ~1.5s whether container crashed/exited during build/startup
    if (iter % 6 === 5) {
      const stillRunning = await isContainerRunning(containerName);
      if (!stillRunning) {
        return { ready: false, exitedEarly: true };
      }
    }

    iter++;
    await new Promise((r) => setTimeout(r, 250));
  }

  return { ready: false, exitedEarly: false };
}

async function findReferencedDbInfo(
  workDir: string,
  filePaths: string[]
): Promise<{ dbNames: string[]; users: Array<{ user: string; pass: string }> }> {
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
  users: Array<{ user: string; pass: string }>,
  appRoot = "/opt/app"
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
      return `(mariadb -u root ${targetDb} < ${shellQuote(`${appRoot}/${f}`)} || mysql -u root ${targetDb} < ${shellQuote(`${appRoot}/${f}`)}) || true`;
    })
    .join("\n");

  return [
    "mkdir -p /run/mysqld /var/lib/mysql && chown -R mysql:mysql /run/mysqld /var/lib/mysql",
    "if [ ! -d /var/lib/mysql/mysql ]; then (mariadb-install-db --user=mysql --datadir=/var/lib/mysql >/tmp/mariadb_init.log 2>&1 || mysql_install_db --user=mysql --datadir=/var/lib/mysql >/tmp/mariadb_init.log 2>&1 || true); fi",
    "mariadbd --user=mysql --datadir=/var/lib/mysql --bind-address=127.0.0.1 --port=3306 --daemonize >/tmp/mariadb.log 2>&1 || service mariadb start >/tmp/mariadb.log 2>&1 || true",
    "for i in $(seq 1 25); do (mariadb-admin ping -h 127.0.0.1 --silent || mysqladmin ping -h 127.0.0.1 --silent) && break; sleep 0.2; done || true",
    `(mariadb -u root -e "${dbSetupSql.join(" ")}" || mysql -u root -e "${dbSetupSql.join(" ")}") || true`,
    imports,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildCompileAndRunCommands(
  plan: DetectedRunPlan,
  workDir: string,
  filePaths: string[],
  appRoot = "/opt/app"
) {
  const srcRoot = plan.sourceRoot && plan.sourceRoot !== "." ? plan.sourceRoot : ".";
  const pomFiles = filePaths
    .filter((p) => path.posix.basename(p).toLowerCase() === "pom.xml")
    .sort((a, b) => a.split("/").length - b.split("/").length);
  const pomPath = pomFiles[0];
  const hasPom = Boolean(pomPath);
  const pomDir = pomPath ? path.posix.dirname(pomPath) : ".";
  const mvnDir = pomDir && pomDir !== "." ? `${appRoot}/${pomDir}` : appRoot;

  if (plan.language === "java") {
    const srcJavaFiles = filePaths.filter((p) => {
      const lower = p.toLowerCase();
      if (!lower.endsWith(".java")) return false;
      if (srcRoot === ".") return !lower.startsWith("scratch/");
      return p.startsWith(srcRoot + "/") || p === plan.entryFilePath;
    });
    const fallbackJavaFiles = filePaths.filter((p) => p.toLowerCase().endsWith(".java"));
    const selectedJava = srcJavaFiles.length > 0 ? srcJavaFiles : fallbackJavaFiles;
    const jarList = plan.jarFiles.map((j) => `${appRoot}/${j}`).join(":");
    const cpFlag = jarList ? `${appRoot}/.ut_out:${jarList}` : `${appRoot}/.ut_out`;

    // Write manifest argfile inside workspace (copied to appRoot inside container)
    const argLines = selectedJava.map((f) => `${appRoot}/${f}`).join("\n");
    fs.writeFileSync(path.join(/* turbopackIgnore: true */ workDir, ".ut_sources.txt"), argLines, "utf8");

    const seedM2 =
<<<<<<< HEAD
      "if [ -d /opt/ut-m2-seed/repository ] && [ ! -d /root/.m2/repository/com/mysql ]; then mkdir -p /root/.m2 && cp -rn /opt/ut-m2-seed/* /root/.m2/ 2>/dev/null || true; fi";
=======
      "if [ -d /opt/ut-m2-seed/repository ] && [ ! -f /root/.m2/.ut_seeded ]; then mkdir -p /root/.m2 && cp -an /opt/ut-m2-seed/* /root/.m2/ 2>/dev/null || true && touch /root/.m2/.ut_seeded; fi";
>>>>>>> feat-doc

    const compileCmd =
      hasPom && plan.jarFiles.length === 0
        ? `${seedM2} && cd ${shellQuote(mvnDir)} && (mvn -B -o -T 1C -DskipTests compile || mvn -B -T 1C -Dmaven.artifact.threads=8 -DskipTests compile) && (mvn -B -o -q dependency:build-classpath -DincludeScope=runtime -Dmdep.outputFile=${appRoot}/.ut_mvn_cp.txt || mvn -B -q -Dmaven.artifact.threads=8 dependency:build-classpath -DincludeScope=runtime -Dmdep.outputFile=${appRoot}/.ut_mvn_cp.txt || true)`
        : `mkdir -p ${appRoot}/.ut_out && javac -encoding UTF-8 -d ${appRoot}/.ut_out ${
            jarList ? `-cp ${shellQuote(jarList)} ` : ""
          }@${appRoot}/.ut_sources.txt`;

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
        ? `cd ${shellQuote(mvnDir)} && if [ -f ${appRoot}/.ut_mvn_cp.txt ]; then CP=${shellQuote(`${mvnDir}/target/classes`)}$([ -s ${appRoot}/.ut_mvn_cp.txt ] && printf ":%s" "$(cat ${appRoot}/.ut_mvn_cp.txt)") && java -Dfile.encoding=UTF-8 -cp "$CP" ${shellQuote(mainClass)}; else mvn -B -q exec:java -Dexec.mainClass=${shellQuote(mainClass)}; fi`
        : `java -Dfile.encoding=UTF-8 -cp ${shellQuote(cpFlag)} ${shellQuote(mainClass)}`;

    const displayCmd =
      hasPom && plan.jarFiles.length === 0
        ? `mvn -B -DskipTests compile && java -cp target/classes:... ${mainClass}`
        : `javac @.ut_sources.txt && java ${mainClass}`;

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
          .map((p) => `${appRoot}/${path.posix.dirname(p)}`)
          .map((d) => (d.endsWith("/.") ? appRoot : d))
      )
    );
    const incFlags = [`-I${appRoot}`, ...allDirs.map((d) => `-I${shellQuote(d)}`)].join(" ");
    const filesArgs = (sourceFiles.length > 0 ? sourceFiles : [plan.entryFilePath])
      .map((f) => shellQuote(`${appRoot}/${f}`))
      .join(" ");
    const stdFlag = isCpp ? "-std=c++17" : "-std=c11";
    const compileCmd = `${compiler} -O2 ${stdFlag} -Wall -Wextra -Wno-unused-parameter ${incFlags} -o ${appRoot}/.ut_bin ${filesArgs}`;
    const runCmd = `${appRoot}/.ut_bin`;
    return { compileCmd, runCmd, displayCmd: `${compiler} ... && ./.ut_bin` };
  }

  if (plan.language === "python") {
    const reqTxt = filePaths.find((p) => path.posix.basename(p).toLowerCase() === "requirements.txt");
    const entryDir = path.posix.dirname(plan.entryFilePath);
    const pyPath = entryDir && entryDir !== "." ? `${appRoot}:${appRoot}/${entryDir}` : appRoot;
<<<<<<< HEAD
    const compileCmd = reqTxt
      ? `pip install --prefer-binary -q -r ${shellQuote(`${appRoot}/${reqTxt}`)} || true`
=======
    const reqFull = reqTxt ? `${appRoot}/${reqTxt}` : "";
    // Skip pip network calls completely (<100ms) if all packages in requirements.txt are already baked in the image
    const compileCmd = reqTxt
      ? `(python3 -c "import importlib.metadata as m, re, pathlib, sys; reqs=[re.split(r'[<>=!~;\\[]', l.strip())[0].strip().lower() for l in pathlib.Path(${JSON.stringify(reqFull)}).read_text(errors='ignore').splitlines() if l.strip() and not l.strip().startswith('#') and not l.strip().startswith('-')]; inst={d.metadata['Name'].lower() for d in m.distributions() if d.metadata.get('Name')}; missing=[r for r in reqs if r and r not in inst and r.replace('_','-') not in inst]; sys.exit(0 if not missing else 1)" || pip install --break-system-packages --prefer-binary --no-cache-dir -q -r ${shellQuote(reqFull)} || true)`
>>>>>>> feat-doc
      : "true";
    const runCmd = `PYTHONPATH=${shellQuote(pyPath)} python3 -u ${shellQuote(`${appRoot}/${plan.entryFilePath}`)}`;
    return { compileCmd, runCmd, displayCmd: `python3 -u ${plan.entryFilePath}` };
  }

  if (plan.language === "node" || plan.language === "web") {
    const pkgFiles = filePaths
      .filter((p) => !p.includes("node_modules/") && path.posix.basename(p).toLowerCase() === "package.json")
      .sort((a, b) => a.split("/").length - b.split("/").length);
    const pkgPath = pkgFiles[0];

    if (pkgPath) {
      const pkgDir = path.posix.dirname(pkgPath);
      const appDir = pkgDir && pkgDir !== "." ? `${appRoot}/${pkgDir}` : appRoot;
      let pkgJson: any = {};
      try {
        const raw = fs.readFileSync(path.join(/* turbopackIgnore: true */ workDir, pkgPath), "utf8");
        pkgJson = JSON.parse(raw);
      } catch {
        // ignore invalid package.json
      }

      const allDeps = { ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) };
      const scripts = pkgJson.scripts || {};
      const hasNext = Boolean(allDeps.next);
      const hasVite = Boolean(allDeps.vite);
      const hasCra = Boolean(allDeps["react-scripts"]);
      const port = hasVite ? 5173 : hasNext || hasCra ? 3000 : plan.exposedPort || 3000;

<<<<<<< HEAD
      const seedNpm =
        "if [ -d /opt/ut-npm-cache/_cacache ] && [ ! -d /root/.npm/_cacache ]; then mkdir -p /root/.npm && cp -rn /opt/ut-npm-cache/* /root/.npm/ 2>/dev/null || true; fi";
      const compileCmd = `${seedNpm} && cd ${shellQuote(appDir)} && npm install --cache /root/.npm --prefer-offline --no-audit --no-fund --progress=false`;
=======
      const compileCmd =
        `cd ${shellQuote(appDir)} && ` +
        `mkdir -p /opt/ut-nm-cache && ` +
        `DEP_HASH=$( (sha256sum package-lock.json 2>/dev/null || sha256sum package.json 2>/dev/null || echo fallback) | sha256sum | cut -d' ' -f1 ) && ` +
        `if [ -d "/opt/ut-nm-cache/$DEP_HASH/node_modules" ] && [ -f "/opt/ut-nm-cache/$DEP_HASH/.ready" ]; then ` +
        `rm -rf node_modules && cp -a "/opt/ut-nm-cache/$DEP_HASH/node_modules" ./node_modules; ` +
        `else ` +
        `if [ -d /opt/ut-npm-cache/_cacache ] && [ ! -f /root/.npm/.ut_seeded ]; then mkdir -p /root/.npm && cp -an /opt/ut-npm-cache/* /root/.npm/ 2>/dev/null || true && touch /root/.npm/.ut_seeded; fi && ` +
        `npm install --cache /root/.npm --prefer-offline --no-audit --no-fund --progress=false --maxsockets=8 && ` +
        `((if [ -d node_modules ] && [ ! -f "/opt/ut-nm-cache/$DEP_HASH/.ready" ]; then TMP_NM="/opt/ut-nm-cache/\${DEP_HASH}_tmp_$$" && mkdir -p "$TMP_NM" && cp -a node_modules "$TMP_NM/node_modules" && touch "$TMP_NM/.ready" && rm -rf "/opt/ut-nm-cache/$DEP_HASH" && mv "$TMP_NM" "/opt/ut-nm-cache/$DEP_HASH"; fi) || true); ` +
        `fi`;
>>>>>>> feat-doc
      let runCmd = `cd ${shellQuote(appDir)} && PORT=${port} HOST=0.0.0.0 npm start`;
      let displayRun = "npm start";

      if (plan.runtimeMode === "cli") {
        const entryPath = plan.entryFilePath && !plan.entryFilePath.endsWith("package.json") ? plan.entryFilePath : "index.js";
        runCmd = `cd ${shellQuote(appDir)} && node ${shellQuote(`${appRoot}/${entryPath}`)}`;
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
        runCmd = `cd ${shellQuote(appDir)} && PORT=${port} HOST=0.0.0.0 node ${shellQuote(`${appRoot}/${fallbackEntry}`)}`;
        displayRun = `node ${fallbackEntry}`;
      }

      return {
        compileCmd,
        runCmd,
        displayCmd: `npm install --prefer-offline && ${displayRun}`,
        isMaven: false,
        isNodeOrWeb: true,
        effectivePort: port,
      };
    }

    const htmlFiles = filePaths
      .filter((p) => !p.includes("node_modules/") && path.posix.basename(p).toLowerCase() === "index.html")
      .sort((a, b) => a.split("/").length - b.split("/").length);
    const htmlDir = htmlFiles[0] ? path.posix.dirname(htmlFiles[0]) : ".";
    const webDir = htmlDir && htmlDir !== "." ? `${appRoot}/${htmlDir}` : appRoot;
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
  const reqStartHr = process.hrtime.bigint();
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

    // Only replace this target's own previous container — allow OTHER repo containers to run concurrently
    if (previousContainerId) {
      await stopSandboxContainer(previousContainerId);
      const prevCleanup = globalCleanupMap.get(previousContainerId);
      if (prevCleanup) {
        globalCleanupMap.delete(previousContainerId);
        await prevCleanup();
      }
    }

    // 2. Ensure unicodetrack-runner image exists (auto-builds if missing/outdated)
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

    // 4. Smart entrypoint detection (fast-path for unambiguous repos, AI fallback for complex ones)
    const plan = await detectProjectRunPlan(workDir, filePaths);
    if (plan.language === "unknown") {
      return NextResponse.json({
        success: false,
        status: "unsupported",
        plan,
        error: "Could not identify a runnable language entrypoint in this repository.",
      });
    }

    const appRoot = "/opt/app";
    const copyToNativeLinux = `rm -rf ${appRoot} && mkdir -p ${appRoot} && cp -a /workspace/. ${appRoot}/`;
    const dbInfo = plan.needsDatabase ? await findReferencedDbInfo(workDir, filePaths) : { dbNames: [], users: [] };
    const { compileCmd, runCmd, displayCmd, isMaven, isNodeOrWeb, effectivePort } = buildCompileAndRunCommands(
      plan,
      workDir,
      filePaths,
      appRoot
    );

    if (plan.runtimeMode === "cli") {
      const dbInit = plan.needsDatabase
        ? buildMariaDbStartupSnippet(plan.sqlFiles, dbInfo.dbNames, dbInfo.users, appRoot)
        : "";
      const fullCliCmd = [
        copyToNativeLinux,
        dbInit,
        compileCmd !== "true" ? compileCmd : "",
        runCmd,
      ]
        .filter(Boolean)
        .join(" && ");

      const isHeavyCli = isMaven || isNodeOrWeb;
      const execRes = await runDockerCliContainer({
        workDir,
        shellCommand: fullCliCmd,
        stdin,
        timeoutMs: isHeavyCli ? 180_000 : 30_000,
        allowNetwork: plan.needsDatabase || isMaven || isNodeOrWeb || plan.language === "python",
        mountMavenCache: isMaven,
        mountNpmCache: isNodeOrWeb,
        mountNodeModulesCache: isNodeOrWeb,
        cpus: isMaven || isNodeOrWeb ? 4 : 1,
        memory: isMaven || isNodeOrWeb ? "3072m" : "768m",
      });

      const totalElapsedSec = (Number(process.hrtime.bigint() - reqStartHr) / 1e9).toFixed(2);
      return NextResponse.json({
        success: execRes.exitCode === 0,
        mode: "cli",
        status: execRes.timedOut ? "build_timeout" : execRes.exitCode === 0 ? "success" : "runtime_error",
        plan,
        command: displayCmd,
        stdout: execRes.stdout,
        stderr: execRes.stderr,
        exitCode: execRes.exitCode,
        executionTimeSeconds: totalElapsedSec,
      });
    }

    // Single-Container Build & Launch for GUI (noVNC) and Web (Next.js / React / Node / Flask / Static)
    const containerName = `${CONTAINER_NAME_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const dbInit = plan.needsDatabase
      ? buildMariaDbStartupSnippet(plan.sqlFiles, dbInfo.dbNames, dbInfo.users, appRoot)
      : "";
    const compileStep = compileCmd && compileCmd !== "true" ? `${compileCmd}` : "true";

    if (plan.runtimeMode === "gui") {
      const guiScript = `
set -e
${copyToNativeLinux}
${compileStep}
Xvfb :99 -screen 0 1280x800x24 -ac >/tmp/xvfb.log 2>&1 &
export DISPLAY=:99
sleep 0.4
openbox >/tmp/openbox.log 2>&1 &
x11vnc -display :99 -forever -shared -nopw -rfbport 5900 -q >/tmp/vnc.log 2>&1 &
websockify --web=/usr/share/novnc 6080 localhost:5900 >/tmp/novnc.log 2>&1 &
${dbInit}
(${runCmd}) >/tmp/app.log 2>&1 &
APP_PID=$!
sleep 0.6
echo "[GUI Container Started] App PID: $APP_PID"
tail -f /tmp/app.log
`;
      const { hostPort } = await startDetachedDockerContainer({
        containerName,
        workDir,
        containerPort: 6080,
        shellCommand: guiScript,
        mountMavenCache: isMaven,
        cpus: isMaven ? 2 : 1.5,
        memory: isMaven ? "2048m" : "1024m",
      });

      const { ready, exitedEarly } = await waitForContainerHttpReady(
        containerName,
        `http://127.0.0.1:${hostPort}/vnc.html`,
        45_000
      );
      if (!ready) {
        const logs = await execFileAsync("docker", ["logs", "--tail", "60", containerName]).catch(() => ({
          stdout: "",
          stderr: "",
        }));
        await stopSandboxContainer(containerName);
        return NextResponse.json(
          {
            success: false,
            mode: "gui",
            status: exitedEarly ? "compilation_error" : "runtime_error",
            plan,
            command: displayCmd,
            error: exitedEarly
              ? "Build or GUI startup failed inside container."
              : "GUI container failed to expose noVNC display.",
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

      const logOut = await execFileAsync("docker", ["exec", containerName, "cat", "/tmp/app.log"]).catch(() => ({
        stdout: "",
        stderr: "",
      }));

      const totalElapsedSec = (Number(process.hrtime.bigint() - reqStartHr) / 1e9).toFixed(2);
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
        executionTimeSeconds: totalElapsedSec,
      });
    }

    // Web server mode (Next.js / React / Vite / Express / Flask / Static HTML)
    const port = effectivePort || plan.exposedPort || 3000;
    const webScript = `
set -e
${copyToNativeLinux}
${compileStep}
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
      mountNodeModulesCache: isNodeOrWeb,
      cpus: isNodeOrWeb ? 4 : 1.5,
      memory: isNodeOrWeb ? "3072m" : "1024m",
    });

    const { ready: webReady, exitedEarly } = await waitForContainerHttpReady(
      containerName,
      `http://127.0.0.1:${hostPort}`,
      60_000
    );
    if (!webReady) {
      const logs = await execFileAsync("docker", ["logs", "--tail", "80", containerName]).catch(() => ({
        stdout: "",
        stderr: "",
      }));
      await stopSandboxContainer(containerName);
      return NextResponse.json(
        {
          success: false,
          mode: "web",
          status: exitedEarly ? "compilation_error" : "runtime_error",
          plan,
          command: displayCmd,
          error: exitedEarly
            ? "Build or web server exited early inside container."
            : `Web server did not respond on port ${port} inside container.`,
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

    const totalElapsedSec = (Number(process.hrtime.bigint() - reqStartHr) / 1e9).toFixed(2);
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
      executionTimeSeconds: totalElapsedSec,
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
