import fs from "fs";
import path from "path";
import { callLiveGemini, getGeminiApiKey } from "@/services/ai/gemini-client";
import { GitHubCommit } from "@/types/project";

export interface SourceCodeUnit {
    path: string;
    content: string;
    lines: number;
}

export interface MatchedSnippet {
    fileA: string;
    fileB: string;
    similarityPercent: number;
    snippetA: string;
    snippetB: string;
}

export interface PairwiseSimilarityResult {
    entityA: string;
    entityB: string;
    overallSimilarity: number;
    matchedItems: MatchedSnippet[];
    aiVerdict: "likely_copied" | "shared_boilerplate" | "coincidental_structure" | "heuristic_only";
    aiExplanation: string;
}

export interface VivaQuestion {
    question: string;
    expectedAnswer: string;
    targetFile: string;
}

export interface IntegrityProfileResult {
    targetName: string;
    repoUrl?: string;
    commitCount: number;
    uniqueAuthors: number;
    authors: string[];
    fileCount: number;
    totalLines: number;
    riskLevel: "low" | "medium" | "high";
    flags: string[];
    aiLikelihoodNotes: string;
    vivaQuestions: VivaQuestion[];
}

const SOURCE_EXTENSIONS = /\.(java|py|c|cpp|cc|h|hpp|ts|tsx|js|jsx|sql)$/i;
const IGNORED_PATH_PARTS = [
    "node_modules/",
    ".next/",
    "dist/",
    "build/",
    "out/",
    "target/",
    "__pycache__/",
    ".git/",
    ".vscode/",
    ".idea/",
];
const BOILERPLATE_FILENAMES = new Set([
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "next-env.d.ts",
    "postcss.config.js",
    "postcss.config.mjs",
    "tailwind.config.js",
    "tailwind.config.ts",
    "eslint.config.mjs",
    "eslint.config.js",
    "next.config.ts",
    "next.config.mjs",
    "next.config.js",
    "vite.config.ts",
    "vite.config.js",
    "globals.css",
]);

const CODE_KEYWORDS = new Set([
    "if", "else", "for", "while", "do", "switch", "case", "break", "continue", "default",
    "return", "class", "struct", "interface", "enum", "extends", "implements", "import",
    "from", "export", "package", "public", "private", "protected", "static", "final",
    "void", "int", "double", "float", "boolean", "bool", "char", "string", "String",
    "def", "lambda", "try", "catch", "except", "finally", "throw", "raise", "new",
    "const", "let", "var", "function", "async", "await", "yield", "true", "false", "null",
    "None", "self", "this", "super", "useState", "useEffect", "printf", "scanf", "include",
]);

export function isCheckableSourcePath(relPath: string): boolean {
    const norm = relPath.replace(/\\/g, "/");
    const lower = norm.toLowerCase();
    if (!SOURCE_EXTENSIONS.test(lower)) return false;
    if (IGNORED_PATH_PARTS.some((p) => lower.startsWith(p) || lower.includes(`/${p}`))) {
        return false;
    }
    const base = path.posix.basename(lower);
    if (BOILERPLATE_FILENAMES.has(base)) return false;
    if (lower.endsWith(".min.js") || lower.endsWith(".d.ts")) return false;
    return true;
}

export async function loadSourceUnitsFromDir(
    workDir: string,
    filePaths: string[],
    maxFiles = 40
): Promise<SourceCodeUnit[]> {
    const selected = filePaths
        .filter(isCheckableSourcePath)
        .sort((a, b) => a.localeCompare(b))
        .slice(0, maxFiles);

    const units: SourceCodeUnit[] = [];
    for (const rel of selected) {
        try {
            const full = path.join(/* turbopackIgnore: true */ workDir, rel);
            const stat = await fs.promises.stat(full);
            if (stat.size > 120_000 || stat.size < 20) continue;
            const content = await fs.promises.readFile(full, "utf8");
            const lines = content.split(/\r?\n/).length;
            if (lines < 3) continue;
            units.push({ path: rel, content, lines });
        } catch {
            // skip unreadable file
        }
    }
    return units;
}

/**
 * Normalizes source code into structural tokens so variable/function renaming
 * and comment/formatting changes still yield matching fingerprints.
 */
export function tokenizeNormalizedCode(code: string): string[] {
    const withoutComments = code
        .replace(/\/\*[\s\S]*?\*\//g, " ")
        .replace(/\/\/[^\n]*/g, " ")
        .replace(/(^|\s)#[^\n]*/g, " ")
        .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, " STR ");

    const rawTokens =
        withoutComments.match(/[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[{}()[\];.,:+\-*/%=<>!&|^~?]+/g) || [];
    return rawTokens.map((tok) => {
        if (/^\d/.test(tok)) return "NUM";
        if (tok === "STR") return "STR";
        if (/^[A-Za-z_]/.test(tok)) {
            return CODE_KEYWORDS.has(tok) ? tok : "ID";
        }
        return tok;
    });
}

function fnv1aHash(str: string): number {
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

/**
 * Computes Winnowing k-gram fingerprints over normalized tokens.
 */
export function buildWinnowingFingerprints(tokens: string[], k = 6, windowSize = 4): Set<number> {
    const effectiveK = tokens.length < 30 ? Math.min(4, Math.max(2, tokens.length)) : k;
    if (tokens.length < effectiveK) {
        return tokens.length > 0 ? new Set([fnv1aHash(tokens.join("|"))]) : new Set();
    }

    const hashes: number[] = [];
    for (let i = 0; i <= tokens.length - effectiveK; i++) {
        hashes.push(fnv1aHash(tokens.slice(i, i + effectiveK).join("|")));
    }

    if (hashes.length <= windowSize) {
        return new Set(hashes);
    }

    const selected = new Set<number>();
    for (let i = 0; i <= hashes.length - windowSize; i++) {
        let minVal = hashes[i];
        for (let j = 1; j < windowSize; j++) {
            if (hashes[i + j] <= minVal) {
                minVal = hashes[i + j];
            }
        }
        selected.add(minVal);
    }
    return selected;
}

function computeDicePercent(setA: Set<number>, setB: Set<number>): number {
    if (setA.size === 0 || setB.size === 0) return 0;
    let shared = 0;
    const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
    for (const val of smaller) {
        if (larger.has(val)) shared++;
    }
    return Math.round(((2 * shared) / (setA.size + setB.size)) * 100);
}

interface FingerprintedUnit {
    unit: SourceCodeUnit;
    tokens: string[];
    fingerprints: Set<number>;
}

function prepareEntityUnits(units: SourceCodeUnit[]): {
    prepared: FingerprintedUnit[];
    combined: Set<number>;
} {
    const prepared: FingerprintedUnit[] = [];
    const combined = new Set<number>();

    for (const unit of units) {
        const tokens = tokenizeNormalizedCode(unit.content);
        if (tokens.length < 10) continue;
        const fingerprints = buildWinnowingFingerprints(tokens);
        prepared.push({ unit, tokens, fingerprints });
        for (const fp of fingerprints) combined.add(fp);
    }

    return { prepared, combined };
}

function comparePreparedEntities(
    nameA: string,
    prepA: { prepared: FingerprintedUnit[]; combined: Set<number> },
    nameB: string,
    prepB: { prepared: FingerprintedUnit[]; combined: Set<number> },
    requireSamePath = false
): PairwiseSimilarityResult {
    const fileMatches: MatchedSnippet[] = [];

    for (const a of prepA.prepared) {
        let bestForA: MatchedSnippet | null = null;
        for (const b of prepB.prepared) {
            if (requireSamePath && a.unit.path !== b.unit.path) continue;
            const pct = computeDicePercent(a.fingerprints, b.fingerprints);
            if (pct >= 30 && (!bestForA || pct > bestForA.similarityPercent)) {
                bestForA = {
                    fileA: a.unit.path,
                    fileB: b.unit.path,
                    similarityPercent: pct,
                    snippetA: a.unit.content.slice(0, 750),
                    snippetB: b.unit.content.slice(0, 750),
                };
            }
        }
        if (bestForA) {
            fileMatches.push(bestForA);
        }
    }

    fileMatches.sort((x, y) => y.similarityPercent - x.similarityPercent);
    const topMatched = fileMatches.slice(0, 5);
    const overallCombined = computeDicePercent(prepA.combined, prepB.combined);

    const maxFileMatch = topMatched[0]?.similarityPercent || 0;
    const overallSimilarity =
        topMatched.length >= 2 && maxFileMatch >= 65
            ? Math.max(overallCombined, Math.round((overallCombined + maxFileMatch) / 2))
            : overallCombined;

    return {
        entityA: nameA,
        entityB: nameB,
        overallSimilarity,
        matchedItems: topMatched,
        aiVerdict: "heuristic_only",
        aiExplanation:
            topMatched.length > 0
                ? `Structural Winnowing matched ${topMatched.length} file/item pair(s) (top match ${topMatched[0].similarityPercent}%).`
                : "Low structural overlap across submitted code.",
    };
}

/**
 * Analyzes factual commit forensics & code stylometry signals (never fabricated).
 */
export function buildHeuristicIntegrityProfile(params: {
    targetName: string;
    repoUrl?: string;
    commits: GitHubCommit[];
    units: SourceCodeUnit[];
    autoSubmitted?: boolean;
}): Omit<IntegrityProfileResult, "aiLikelihoodNotes" | "vivaQuestions"> {
    const { targetName, repoUrl, commits, units, autoSubmitted } = params;
    const totalLines = units.reduce((acc, u) => acc + u.lines, 0);
    const authorsSet = new Set(commits.map((c) => c.author).filter(Boolean));
    const authors = Array.from(authorsSet);
    const flags: string[] = [];

    if (repoUrl) {
        if (commits.length === 0) {
            flags.push("Could not verify GitHub commit history (repository may be empty, private, or rate-limited).");
        } else {
            if (commits.length <= 2 && units.length >= 4) {
                flags.push(`Single bulk-upload pattern: only ${commits.length} commit(s) for ${units.length} source files (${totalLines} lines).`);
            }

            if (commits.length >= 3) {
                const timestamps = commits
                    .map((c) => new Date(c.date).getTime())
                    .filter((t) => Number.isFinite(t))
                    .sort((a, b) => a - b);
                if (timestamps.length >= 3) {
                    const spanHours = (timestamps[timestamps.length - 1] - timestamps[0]) / 3_600_000;
                    if (spanHours <= 2 && totalLines >= 250) {
                        flags.push(`Compressed commit history: all ${commits.length} commits (${totalLines} lines) pushed within ${spanHours.toFixed(1)}h.`);
                    }
                }
            }

            if (authors.length === 1 && units.length >= 5) {
                flags.push(`Single contributor in commit history (${authors[0]} authored all ${commits.length} fetched commits).`);
            }
        }
    }

    if (autoSubmitted) {
        flags.push("Submission was auto-submitted upon timer expiry.");
    }

    let totalCommentLines = 0;
    let aiPlaceholderHits = 0;
    for (const u of units) {
        const lines = u.content.split(/\r?\n/);
        for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith("//") || trimmed.startsWith("#") || trimmed.startsWith("*") || trimmed.startsWith("/*")) {
                totalCommentLines++;
            }
            if (/\/\/\s*(Step \d+|Example usage|Here is|Replace with|Note:|Helper function to)/i.test(trimmed)) {
                aiPlaceholderHits++;
            }
        }
    }

    const commentRatio = totalLines > 0 ? totalCommentLines / totalLines : 0;
    if (totalLines >= 60 && commentRatio >= 0.3) {
        flags.push(`High textbook/tutorial comment density (${Math.round(commentRatio * 100)}% of lines are comments).`);
    }
    if (aiPlaceholderHits >= 2) {
        flags.push(`Detected ${aiPlaceholderHits} instructional/LLM-style placeholder comment(s) (e.g., "Step 1", "Example usage").`);
    }

    const riskLevel: "low" | "medium" | "high" =
        flags.length >= 3 || (commits.length === 1 && totalLines >= 300)
            ? "high"
            : flags.length >= 1
                ? "medium"
                : "low";

    return {
        targetName,
        repoUrl,
        commitCount: commits.length,
        uniqueAuthors: authors.length,
        authors,
        fileCount: units.length,
        totalLines,
        riskLevel,
        flags,
    };
}

function cleanJsonResponse(text: string): any {
    const cleaned = (text || "")
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();
    return JSON.parse(cleaned);
}

/**
 * Full Cross-Entity Similarity + Integrity + Viva Analysis pipeline (used for both Projects & Quizzes).
 */
export async function runSimilarityAndIntegrityAnalysis(params: {
    contextTitle: string;
    mode: "project" | "quiz";
    requireSamePathForQuiz?: boolean;
    entities: Array<{
        name: string;
        repoUrl?: string;
        commits?: GitHubCommit[];
        units: SourceCodeUnit[];
        autoSubmitted?: boolean;
    }>;
}): Promise<{
    pairwiseMatches: PairwiseSimilarityResult[];
    integrityProfiles: IntegrityProfileResult[];
}> {
    const { contextTitle, mode, requireSamePathForQuiz = false, entities } = params;

    const preparedMap = entities.map((e) => ({
        entity: e,
        prep: prepareEntityUnits(e.units),
    }));

    const allPairs: PairwiseSimilarityResult[] = [];
    for (let i = 0; i < preparedMap.length; i++) {
        for (let j = i + 1; j < preparedMap.length; j++) {
            const pair = comparePreparedEntities(
                preparedMap[i].entity.name,
                preparedMap[i].prep,
                preparedMap[j].entity.name,
                preparedMap[j].prep,
                requireSamePathForQuiz
            );
            if (pair.overallSimilarity >= 15 || pair.matchedItems.length > 0) {
                allPairs.push(pair);
            }
        }
    }

    allPairs.sort((a, b) => b.overallSimilarity - a.overallSimilarity);
    const topPairs = allPairs.slice(0, 12);

    const integrityProfiles: IntegrityProfileResult[] = entities.map((e) => {
        const base = buildHeuristicIntegrityProfile({
            targetName: e.name,
            repoUrl: e.repoUrl,
            commits: e.commits || [],
            units: e.units,
            autoSubmitted: e.autoSubmitted,
        });
        return {
            ...base,
            aiLikelihoodNotes:
                base.flags.length > 0
                    ? base.flags.join(" ")
                    : "No automated anomaly flags detected; inspect commit depth and oral explanation if needed.",
            vivaQuestions: [],
        };
    });

    if (!getGeminiApiKey()) {
        return { pairwiseMatches: topPairs, integrityProfiles };
    }

    const flaggedPairs = topPairs.filter((p) => p.overallSimilarity >= 25).slice(0, 6);
    if (flaggedPairs.length > 0) {
        try {
            const pairPayload = flaggedPairs.map((p, idx) => ({
                pairIndex: idx,
                entityA: p.entityA,
                entityB: p.entityB,
                fingerprintSimilarity: p.overallSimilarity,
                matchedSamples: p.matchedItems.slice(0, 2).map((m) => ({
                    fileA: m.fileA,
                    fileB: m.fileB,
                    similarityPercent: m.similarityPercent,
                    codeA: m.snippetA.slice(0, 500),
                    codeB: m.snippetB.slice(0, 500),
                })),
            }));

            const pairPrompt = `You are a university academic integrity code reviewer analyzing flagged code pairs in "${contextTitle}" (${mode}).
Determine whether each flagged pair represents genuine copying (renamed variables, identical custom logic/bugs) or harmless shared boilerplate/standard language syntax.

PAIRS TO REVIEW:
${JSON.stringify(pairPayload, null, 2)}

Return STRICTLY valid JSON:
{
  "reviews": [
    {
      "pairIndex": 0,
      "verdict": "likely_copied" | "shared_boilerplate" | "coincidental_structure",
      "explanation": "Concise 1-2 sentence evidence referencing specific shared logic, identifiers, or standard boilerplate."
    }
  ]
}`;

            const res = await callLiveGemini({
                contents: pairPrompt,
                config: { responseMimeType: "application/json" },
                timeoutMs: 14_000,
            });
            const parsed = cleanJsonResponse(res.text);
            if (Array.isArray(parsed?.reviews)) {
                for (const rev of parsed.reviews) {
                    const target = flaggedPairs[Number(rev.pairIndex)];
                    if (target) {
                        if (
                            rev.verdict === "likely_copied" ||
                            rev.verdict === "shared_boilerplate" ||
                            rev.verdict === "coincidental_structure"
                        ) {
                            target.aiVerdict = rev.verdict;
                        }
                        if (typeof rev.explanation === "string" && rev.explanation.trim()) {
                            target.aiExplanation = rev.explanation.trim();
                        }
                    }
                }
            }
        } catch (err) {
            console.warn("[Similarity Checker] Gemini pairwise verification skipped:", err);
        }
    }

    const entitiesForAi = integrityProfiles.slice(0, 10);
    if (entitiesForAi.length > 0) {
        try {
            const entityPayload = entitiesForAi.map((prof) => {
                const src = entities.find((e) => e.name === prof.targetName);
                const topUnits = [...(src?.units || [])]
                    .sort((a, b) => b.lines - a.lines)
                    .slice(0, 2)
                    .map((u) => ({ path: u.path, excerpt: u.content.slice(0, 650) }));

                return {
                    targetName: prof.targetName,
                    commitCount: prof.commitCount,
                    uniqueAuthors: prof.uniqueAuthors,
                    fileCount: prof.fileCount,
                    totalLines: prof.totalLines,
                    heuristicFlags: prof.flags,
                    sampleFiles: topUnits,
                };
            });

            const vivaPrompt = `You are a university academic integrity & oral viva examiner reviewing "${contextTitle}" (${mode}).
For each student/group below:
1. Give an honest, balanced "aiLikelihoodNotes" (1-2 sentences) noting whether the commit pattern & code style look normal or warrant oral verification. Remember AI stylometry alone is never 100% proof.
2. Generate 3 specific "vivaQuestions" grounded directly in their actual file names/functions to test whether the student wrote and understands the code.

SUBMISSIONS:
${JSON.stringify(entityPayload, null, 2)}

Return STRICTLY valid JSON:
{
  "assessments": [
    {
      "targetName": "Group 1",
      "aiLikelihoodNotes": "Short evidence-based note.",
      "vivaQuestions": [
        {
          "targetFile": "src/Main.java",
          "question": "Specific question about their implementation...",
          "expectedAnswer": "Key concept or design reason expected."
        }
      ]
    }
  ]
}`;

            const res = await callLiveGemini({
                contents: vivaPrompt,
                config: { responseMimeType: "application/json" },
                timeoutMs: 16_000,
            });
            const parsed = cleanJsonResponse(res.text);
            if (Array.isArray(parsed?.assessments)) {
                for (const item of parsed.assessments) {
                    const prof = integrityProfiles.find((p) => p.targetName === item.targetName);
                    if (!prof) continue;
                    if (typeof item.aiLikelihoodNotes === "string" && item.aiLikelihoodNotes.trim()) {
                        prof.aiLikelihoodNotes = item.aiLikelihoodNotes.trim();
                    }
                    if (Array.isArray(item.vivaQuestions)) {
                        prof.vivaQuestions = item.vivaQuestions.slice(0, 3).map((vq: any) => ({
                            targetFile: String(vq.targetFile || "Submitted Code"),
                            question: String(vq.question || ""),
                            expectedAnswer: String(vq.expectedAnswer || ""),
                        }));
                    }
                }
            }
        } catch (err) {
            console.warn("[Similarity Checker] Gemini Viva/integrity assessment skipped:", err);
        }
    }

    return { pairwiseMatches: topPairs, integrityProfiles };
}

