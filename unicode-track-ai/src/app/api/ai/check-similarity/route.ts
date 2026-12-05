import { NextRequest, NextResponse } from "next/server";
import { downloadGitHubRepoToTemp } from "@/lib/github/archive";
import { fetchGitHubCommits, parseGitHubUrl } from "@/services/github/client";
import {
    loadSourceUnitsFromDir,
    runSimilarityAndIntegrityAnalysis,
    SourceCodeUnit,
} from "@/services/ai/similarity-checker";
import { GitHubCommit } from "@/types/project";

export async function POST(req: NextRequest) {
    const cleanups: Array<() => Promise<void>> = [];

    try {
        const body = await req.json();
        const mode = body?.mode === "quiz" ? "quiz" : "project";

        if (mode === "quiz") {
            const quizTitle = String(body?.quizTitle || "Practical Quiz");
            const language = String(body?.language || "code").toUpperCase();
            const rawSubs = Array.isArray(body?.submissions) ? body.submissions : [];

            if (rawSubs.length === 0) {
                return NextResponse.json(
                    { success: false, error: "At least 1 student submission is required to check similarity & AI integrity." },
                    { status: 400 }
                );
            }

            const skippedTargets: Array<{ targetName: string; reason: string }> = [];
            const entities: Array<{
                name: string;
                units: SourceCodeUnit[];
                autoSubmitted?: boolean;
            }> = [];

            for (const sub of rawSubs.slice(0, 40)) {
                const label = `${sub.studentName || "Student"} (${sub.studentId || "ID"})`;
                const answers = Array.isArray(sub.answers) ? sub.answers : [];
                const units: SourceCodeUnit[] = answers
                    .filter((a: any) => typeof a?.code === "string" && a.code.trim().length > 0)
                    .map((a: any) => ({
                        path: `Q${a.questionNumber} (${language})`,
                        content: String(a.code),
                        lines: String(a.code).split(/\r?\n/).length,
                    }));

                if (units.length === 0) {
                    skippedTargets.push({ targetName: label, reason: "No written code answers submitted." });
                    continue;
                }

                entities.push({
                    name: label,
                    units,
                    autoSubmitted: Boolean(sub.autoSubmitted),
                });
            }

            if (entities.length === 0) {
                return NextResponse.json(
                    { success: false, error: "No non-empty student code submissions found to analyze." },
                    { status: 400 }
                );
            }

            const analysis = await runSimilarityAndIntegrityAnalysis({
                contextTitle: quizTitle,
                mode: "quiz",
                requireSamePathForQuiz: true,
                entities,
            });

            return NextResponse.json({
                success: true,
                mode: "quiz",
                analyzedCount: entities.length,
                skippedTargets,
                ...analysis,
            });
        }

        const projectTitle = String(body?.projectTitle || "Academic Project");
        const rawTargets = Array.isArray(body?.targets) ? body.targets : [];

        if (rawTargets.length === 0) {
            return NextResponse.json(
                { success: false, error: "No project targets provided." },
                { status: 400 }
            );
        }

        const skippedTargets: Array<{ targetName: string; reason: string }> = [];
        const entities: Array<{
            name: string;
            repoUrl?: string;
            commits: GitHubCommit[];
            units: SourceCodeUnit[];
        }> = [];

        const targetsToInspect = rawTargets.slice(0, 20);
        await Promise.all(
            targetsToInspect.map(async (t: any) => {
                const targetName = String(t?.targetName || "Target");
                const repoUrl = String(t?.repoUrl || "").trim();
                const branch = t?.branch ? String(t.branch) : undefined;

                if (!repoUrl) {
                    skippedTargets.push({ targetName, reason: "No GitHub repository linked yet." });
                    return;
                }

                const parsed = parseGitHubUrl(repoUrl);
                if (!parsed) {
                    skippedTargets.push({ targetName, reason: "Invalid GitHub URL format." });
                    return;
                }

                try {
                    const [downloaded, commits] = await Promise.all([
                        downloadGitHubRepoToTemp(repoUrl, branch),
                        fetchGitHubCommits(parsed.owner, parsed.repo, branch, 60),
                    ]);
                    cleanups.push(downloaded.cleanup);

                    const units = await loadSourceUnitsFromDir(downloaded.workDir, downloaded.filePaths, 40);
                    if (units.length === 0) {
                        skippedTargets.push({
                            targetName,
                            reason: "Repository contains no checkable source files (.java/.py/.c/.cpp/.ts/.js/.sql).",
                        });
                        return;
                    }

                    entities.push({
                        name: targetName,
                        repoUrl,
                        commits,
                        units,
                    });
                } catch (err: any) {
                    skippedTargets.push({
                        targetName,
                        reason: err?.message || "Failed to fetch repository from GitHub.",
                    });
                }
            })
        );

        if (entities.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    error: "No accessible GitHub repositories with source code could be loaded for analysis.",
                    skippedTargets,
                },
                { status: 400 }
            );
        }

        const orderMap = new Map<string, number>(
            targetsToInspect.map((t: any, idx: number) => [String(t?.targetName || ""), idx])
        );
        entities.sort((a, b) => (orderMap.get(a.name) ?? 999) - (orderMap.get(b.name) ?? 999));

        const analysis = await runSimilarityAndIntegrityAnalysis({
            contextTitle: projectTitle,
            mode: "project",
            requireSamePathForQuiz: false,
            entities,
        });

        return NextResponse.json({
            success: true,
            mode: "project",
            analyzedCount: entities.length,
            skippedTargets,
            ...analysis,
        });
    } catch (err: any) {
        console.error("Similarity check API error:", err);
        return NextResponse.json(
            {
                success: false,
                error: err?.message || "Failed to run cross-group similarity and AI integrity check.",
            },
            { status: 500 }
        );
    } finally {
        await Promise.allSettled(cleanups.map((fn) => fn()));
    }
}

