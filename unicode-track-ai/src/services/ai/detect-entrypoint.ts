import fs from "fs";
import path from "path";
import {
  callLiveGeminiJson,
  FAST_GEMINI_MODELS,
  getGeminiApiKey,
} from "@/services/ai/gemini-client";

export interface DetectedRunPlan {
  language: "java" | "c" | "cpp" | "python" | "node" | "web" | "unknown";
  runtimeMode: "cli" | "web" | "gui";
  sourceRoot: string;
  entrypoint: string;
  entryFilePath: string;
  needsDatabase: boolean;
  sqlFiles: string[];
  jarFiles: string[];
  exposedPort: number;
  reason: string;
}

const MANIFEST_NAMES = new Set([
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "makefile",
  "cmakelists.txt",
  "readme.md",
]);

async function safeReadHead(fullPath: string, maxBytes = 4000): Promise<string> {
  try {
    const content = await fs.promises.readFile(fullPath, "utf8");
    return content.slice(0, maxBytes);
  } catch {
    return "";
  }
}

/**
 * Inspects the full repository structure and uses Gemini AI to detect the exact runnable entrypoint,
 * source root, runtime mode (CLI / Web / Desktop GUI), and database requirements without hardcoded names.
 */
export async function detectProjectRunPlan(
  workDir: string,
  filePaths: string[]
): Promise<DetectedRunPlan> {
  const sqlFiles = filePaths.filter((p) => p.toLowerCase().endsWith(".sql"));
  const jarFiles = filePaths.filter((p) => p.toLowerCase().endsWith(".jar"));

  const manifests: Array<{ path: string; snippet: string }> = [];
  const candidateEntries: Array<{ path: string; snippet: string }> = [];

  const manifestTargets: string[] = [];
  const codeTargets: Array<{ rel: string; base: string }> = [];

  for (const rel of filePaths) {
    const lower = rel.toLowerCase();
    const base = path.posix.basename(lower);
    if (MANIFEST_NAMES.has(base) && manifestTargets.length < 8) {
      manifestTargets.push(rel);
      continue;
    }
    if (
      /\.(java|c|cpp|cc|py|js|ts|mjs)$/i.test(lower) &&
      !lower.includes("scratch/")
    ) {
      codeTargets.push({ rel, base });
    }
  }

  // Prioritize likely entrypoint filenames (Main, App, Index, Server, etc.) and shallower paths
  // before alphabetical subdirectories like controller/, dao/, model/ push them past the cap.
  const entryNameRe = /^(main|app|application|program|index|server|run|launcher|boot|loginframe)\./i;
  codeTargets.sort((a, b) => {
    const aEntry = entryNameRe.test(a.base) ? 0 : 1;
    const bEntry = entryNameRe.test(b.base) ? 0 : 1;
    if (aEntry !== bEntry) return aEntry - bEntry;
    const depthDiff = a.rel.split("/").length - b.rel.split("/").length;
    if (depthDiff !== 0) return depthDiff;
    return a.rel.localeCompare(b.rel);
  });
  const selectedCodeTargets = codeTargets.slice(0, 60);

  const [manifestReads, codeReads] = await Promise.all([
    Promise.all(
      manifestTargets.map(async (rel) => ({
        path: rel,
        snippet: await safeReadHead(path.join(/* turbopackIgnore: true */ workDir, rel), 2500),
      }))
    ),
    Promise.all(
      selectedCodeTargets.map(async ({ rel, base }) => ({
        rel,
        base,
        head: await safeReadHead(path.join(/* turbopackIgnore: true */ workDir, rel), 3500),
      }))
    ),
  ]);

  manifests.push(...manifestReads);

  for (const { rel, base, head } of codeReads) {
    if (candidateEntries.length >= 25) break;
    if (
      head.includes("static void main") ||
      /\bint\s+main\s*\(/.test(head) ||
      head.includes("__main__") ||
      head.includes("JFrame") ||
      head.includes("javax.swing") ||
      head.includes("javafx") ||
      head.includes("tkinter") ||
      head.includes("app.listen") ||
      head.includes("Flask(") ||
      head.includes("FastAPI(") ||
      base.startsWith("main.") ||
      base.startsWith("app.") ||
      base.startsWith("index.") ||
      base.startsWith("server.") ||
      base.includes("databaseconnection")
    ) {
      candidateEntries.push({ path: rel, snippet: head.slice(0, 1800) });
    }
  }

  // Fallback heuristic in case Gemini API is temporarily unavailable
  const fallbackDetect = (): DetectedRunPlan => {
    const hasJava = filePaths.some((p) => p.toLowerCase().endsWith(".java"));
    const hasC = filePaths.some((p) => /\.(c|h)$/i.test(p));
    const hasCpp = filePaths.some((p) => /\.(cpp|cc|hpp)$/i.test(p));
    const hasPy = filePaths.some((p) => p.toLowerCase().endsWith(".py"));
    const pkgJsonPaths = filePaths
      .filter((p) => !p.includes("node_modules/") && path.posix.basename(p).toLowerCase() === "package.json")
      .sort((a, b) => a.split("/").length - b.split("/").length);
    const hasPkgJson = pkgJsonPaths.length > 0;
    const htmlPaths = filePaths
      .filter((p) => !p.includes("node_modules/") && path.posix.basename(p).toLowerCase() === "index.html")
      .sort((a, b) => a.split("/").length - b.split("/").length);

    if (hasJava) {
      const pomManifest = manifests.find((m) => path.posix.basename(m.path).toLowerCase() === "pom.xml");
      const pomSrcMatch = pomManifest?.snippet.match(/<sourceDirectory>\s*([^<\s]+)\s*<\/sourceDirectory>/i)?.[1];
      const pomSrcPrefix = pomSrcMatch ? pomSrcMatch.replace(/^\.\/|\/+$/g, "") + "/" : null;

      const javaMainCandidates = candidateEntries.filter(
        (c) => c.path.toLowerCase().endsWith(".java") && c.snippet.includes("static void main")
      );
      const scoreJavaMain = (c: { path: string; snippet: string }) => {
        let score = 0;
        const lower = c.path.toLowerCase();
        if (pomSrcPrefix && c.path.startsWith(pomSrcPrefix)) score += 20;
        if (c.path.startsWith("src/")) score += 10;
        if (/^\s*package\s+[A-Za-z0-9_.]+/m.test(c.snippet)) score += 8;
        if (/SwingUtilities|JFrame|javax\.swing|javafx/i.test(c.snippet)) score += 6;
        if (path.posix.basename(lower) === "main.java" || path.posix.basename(lower) === "app.java") score += 4;
        if (/test|demo|sample|scratch/i.test(lower)) score -= 12;
        if (c.snippet.includes("Hello and welcome!")) score -= 15;
        return score;
      };
      const sortedMains = [...javaMainCandidates].sort((a, b) => scoreJavaMain(b) - scoreJavaMain(a));
      const javaMain = sortedMains[0] || candidateEntries.find((c) => c.path.toLowerCase().endsWith(".java"));
      const entryFilePath =
        javaMain?.path || filePaths.find((p) => p.toLowerCase().endsWith(".java")) || "Main.java";
      const snippet = javaMain?.snippet || "";
      const isGui =
        candidateEntries.some((c) => c.snippet.includes("JFrame") || c.snippet.includes("javax.swing") || c.snippet.includes("javafx")) ||
        filePaths.some((p) => p.toLowerCase().includes("/gui/"));
      const srcIdx = entryFilePath.indexOf("/src/");
      const sourceRoot = pomSrcMatch
        ? pomSrcMatch.replace(/^\.\/|\/+$/g, "")
        : entryFilePath.startsWith("src/")
        ? "src"
        : srcIdx !== -1
          ? entryFilePath.slice(0, srcIdx + 4)
          : ".";
      const pkgMatch = snippet.match(/^\s*package\s+([A-Za-z0-9_.]+)\s*;/m);
      const cls = path.posix.basename(entryFilePath, ".java");
      const entrypoint = pkgMatch?.[1] ? `${pkgMatch[1]}.${cls}` : cls;
      return {
        language: "java",
        runtimeMode: isGui ? "gui" : "cli",
        sourceRoot,
        entrypoint,
        entryFilePath,
        needsDatabase: sqlFiles.length > 0 || filePaths.some((p) => p.toLowerCase().includes("database")),
        sqlFiles,
        jarFiles,
        exposedPort: 8080,
        reason: "Heuristic detection of Java main entrypoint and source root.",
      };
    }

    if (hasC || hasCpp) {
      const entry =
        candidateEntries.find((c) => /\.(c|cpp|cc)$/i.test(c.path) && /\bint\s+main\s*\(/.test(c.snippet))?.path ||
        filePaths.find((p) => /\.(c|cpp|cc)$/i.test(p)) ||
        "main.c";
      const sourceRoot = entry.includes("/") ? entry.split("/")[0] : ".";
      return {
        language: hasCpp ? "cpp" : "c",
        runtimeMode: "cli",
        sourceRoot: sourceRoot === "include" ? "." : sourceRoot,
        entrypoint: entry,
        entryFilePath: entry,
        needsDatabase: false,
        sqlFiles,
        jarFiles,
        exposedPort: 8080,
        reason: "Heuristic detection of C/C++ main entrypoint.",
      };
    }

    if (hasPkgJson) {
      const pkgRel = pkgJsonPaths[0];
      const pkgManifest = manifests.find((m) => m.path === pkgRel)?.snippet || "";
      let parsedPkg: any = {};
      try {
        parsedPkg = JSON.parse(pkgManifest);
      } catch {
        // ignore partial snippet parse errors
      }
      const allDeps = { ...(parsedPkg.dependencies || {}), ...(parsedPkg.devDependencies || {}) };
      const scripts = parsedPkg.scripts || {};
      const isNext = Boolean(allDeps.next) || pkgManifest.includes(`"next"`);
      const isVite = Boolean(allDeps.vite) || pkgManifest.includes(`"vite"`);
      const isCra = Boolean(allDeps["react-scripts"]) || pkgManifest.includes(`"react-scripts"`);
      const isNodeWeb =
        isNext ||
        isVite ||
        isCra ||
        Boolean(allDeps.react || allDeps.express || allDeps.fastify || allDeps.koa || allDeps.hono || scripts.dev || scripts.start);

      const pkgDir = path.posix.dirname(pkgRel);
      const port = isVite ? 5173 : 3000;
      const reason = isNext
        ? "Detected Next.js web application in package.json."
        : isVite
          ? "Detected React/Vite web application in package.json."
          : isCra
            ? "Detected Create React App web application in package.json."
            : "Detected Node.js project in package.json.";

      return {
        language: isNext || isVite || isCra ? "web" : "node",
        runtimeMode: isNodeWeb ? "web" : "cli",
        sourceRoot: pkgDir,
        entrypoint: pkgRel,
        entryFilePath: pkgRel,
        needsDatabase: sqlFiles.length > 0,
        sqlFiles,
        jarFiles,
        exposedPort: port,
        reason,
      };
    }

    if (hasPy) {
      const pyGui = candidateEntries.some((c) => c.snippet.includes("tkinter"));
      const pyWeb = candidateEntries.some(
        (c) => c.snippet.includes("Flask(") || c.snippet.includes("FastAPI(") || c.snippet.includes("uvicorn")
      );
      const entry =
        candidateEntries.find((c) => c.path.endsWith(".py") && c.snippet.includes("__main__"))?.path ||
        filePaths.find((p) => p.toLowerCase().endsWith(".py")) ||
        "main.py";
      return {
        language: "python",
        runtimeMode: pyGui ? "gui" : pyWeb ? "web" : "cli",
        sourceRoot: ".",
        entrypoint: entry,
        entryFilePath: entry,
        needsDatabase: sqlFiles.length > 0,
        sqlFiles,
        jarFiles,
        exposedPort: 5000,
        reason: "Heuristic detection of Python entrypoint.",
      };
    }

    if (htmlPaths.length > 0) {
      const indexHtml = htmlPaths[0];
      return {
        language: "web",
        runtimeMode: "web",
        sourceRoot: path.posix.dirname(indexHtml),
        entrypoint: indexHtml,
        entryFilePath: indexHtml,
        needsDatabase: false,
        sqlFiles,
        jarFiles,
        exposedPort: 8080,
        reason: "Detected static HTML web application.",
      };
    }

    return {
      language: "unknown",
      runtimeMode: "cli",
      sourceRoot: ".",
      entrypoint: filePaths[0] || "",
      entryFilePath: filePaths[0] || "",
      needsDatabase: false,
      sqlFiles,
      jarFiles,
      exposedPort: 3000,
      reason: "Could not determine language.",
    };
  };

  const fastHeuristicPlan = fallbackDetect();
  const javaMains = candidateEntries.filter((c) => c.path.endsWith(".java") && c.snippet.includes("static void main"));
  const cMains = candidateEntries.filter((c) => /\.(c|cpp|cc)$/i.test(c.path) && /\bint\s+main\s*\(/.test(c.snippet));
  const pyMains = candidateEntries.filter(
    (c) =>
      c.path.endsWith(".py") &&
      (c.snippet.includes("__main__") || c.snippet.includes("Flask(") || c.snippet.includes("FastAPI(") || c.snippet.includes("tkinter"))
  );

  const pyFilesCount = filePaths.filter((p) => p.toLowerCase().endsWith(".py")).length;
  const pyNamedMains = candidateEntries.filter((c) => {
    const b = path.posix.basename(c.path.toLowerCase());
    return b === "main.py" || b === "app.py" || b === "server.py" || b === "run.py";
  });
  const pkgJsonCount = filePaths.filter(
    (p) => !p.includes("node_modules/") && path.posix.basename(p).toLowerCase() === "package.json"
  ).length;
  const htmlCount = filePaths.filter(
    (p) => !p.includes("node_modules/") && path.posix.basename(p).toLowerCase() === "index.html"
  ).length;

  // Fast-path unambiguous projects (<1ms) to keep Docker startup well under 30s
  const isUnambiguous =
    ((fastHeuristicPlan.language === "web" || fastHeuristicPlan.language === "node") &&
      (pkgJsonCount === 1 || (pkgJsonCount === 0 && htmlCount === 1))) ||
    (fastHeuristicPlan.language === "java" && javaMains.length === 1) ||
    ((fastHeuristicPlan.language === "c" || fastHeuristicPlan.language === "cpp") && cMains.length === 1) ||
    (fastHeuristicPlan.language === "python" &&
      (pyMains.length === 1 || pyFilesCount === 1 || pyNamedMains.length === 1));

  if (isUnambiguous || !getGeminiApiKey()) {
    return fastHeuristicPlan;
  }

  try {
    const prompt = `Analyze the student repository file list, manifests, and entrypoint candidate snippets below, and determine EXACTLY how to compile and execute the primary application inside a Linux Ubuntu container.

RULES:
1. Ignore scratch/test/duplicate backup folders (e.g. "scratch/", stray duplicate folders) when a proper main source tree exists (e.g. "src/").
2. Choose "sourceRoot" as the root directory containing the main program's packages (e.g. "src", "OOPproject/src", or ".").
3. Choose "entryFilePath" as the exact relative path from REPOSITORY FILE PATHS below, and "entrypoint" as:
   - For Java: the fully-qualified class name including package (e.g. "com.faculty.management.Main" or "com.faculty.management.gui.common.LoginFrame").
   - For C/C++/Python/Node: the relative file path (e.g. "src/main.c" or "app.py").
4. Set "runtimeMode":
   - "gui" if the app launches a desktop UI (Java Swing/AWT JFrame, JavaFX, Python Tkinter, etc.).
   - "web" if the app starts an HTTP web server (Node/Express/React/Next.js/Flask/FastAPI/Spring Boot).
   - "cli" if it runs cleanly in a terminal console.
5. Set "needsDatabase" to true if the project connects to MySQL/MariaDB/SQL database or ships .sql schema files.

REPOSITORY FILE PATHS (${filePaths.length} total, showing up to 220):
${filePaths.slice(0, 220).join("\n")}

MANIFESTS:
${manifests.map((m) => `--- ${m.path} ---\n${m.snippet}`).join("\n\n")}

CANDIDATE ENTRY FILES:
${candidateEntries.map((c) => `--- ${c.path} ---\n${c.snippet}`).join("\n\n")}

Return STRICTLY valid JSON:
{
  "language": "java" | "c" | "cpp" | "python" | "node" | "web" | "unknown",
  "runtimeMode": "cli" | "web" | "gui",
  "sourceRoot": "src",
  "entrypoint": "com.example.Main",
  "entryFilePath": "src/com/example/Main.java",
  "needsDatabase": false,
  "exposedPort": 8080,
  "reason": "One concise sentence explaining why this entrypoint and mode were chosen."
}`;

    const { data: parsed } = await callLiveGeminiJson<any>({
      contents: prompt,
      systemInstruction:
        "You are an expert build and runtime analyzer for an Ubuntu Docker code-execution sandbox. Return only strict JSON with real paths from the repository.",
      config: { temperature: 0.05, maxOutputTokens: 350 },
      timeoutMs: 4500,
      models: FAST_GEMINI_MODELS,
    });

    const fallback = fastHeuristicPlan;
    const rawEntryFile = String(parsed.entryFilePath || fallback.entryFilePath).replace(/^\.?\/+/, "");
    const fileSet = new Set(filePaths);
    const verifiedEntryFilePath = fileSet.has(rawEntryFile)
      ? rawEntryFile
      : filePaths.find((p) => p.toLowerCase() === rawEntryFile.toLowerCase()) || fallback.entryFilePath;

    return {
      language: parsed.language || fallback.language,
      runtimeMode: parsed.runtimeMode || fallback.runtimeMode,
      sourceRoot: String(parsed.sourceRoot || fallback.sourceRoot).replace(/^\/+|\/+$/g, "") || ".",
      entrypoint: String(parsed.entrypoint || fallback.entrypoint).trim(),
      entryFilePath: verifiedEntryFilePath,
      needsDatabase: Boolean(parsed.needsDatabase ?? fallback.needsDatabase),
      sqlFiles,
      jarFiles,
      exposedPort: Number(parsed.exposedPort) || fallback.exposedPort,
      reason: String(parsed.reason || fallback.reason),
    };
  } catch (err) {
    console.warn("[Gemini Entrypoint Detector] Falling back to heuristic detection:", err);
    return fallbackDetect();
  }
}
