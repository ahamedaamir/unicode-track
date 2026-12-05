"use client";

import React, { useState } from "react";
import {
    AlertTriangle,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    HelpCircle,
    ShieldAlert,
    Sparkles,
    X,
} from "lucide-react";

export interface SimilarityReportData {
    mode: "project" | "quiz";
    analyzedCount: number;
    skippedTargets?: Array<{ targetName: string; reason: string }>;
    pairwiseMatches: Array<{
        entityA: string;
        entityB: string;
        overallSimilarity: number;
        matchedItems: Array<{
            fileA: string;
            fileB: string;
            similarityPercent: number;
            snippetA: string;
            snippetB: string;
        }>;
        aiVerdict: "likely_copied" | "shared_boilerplate" | "coincidental_structure" | "heuristic_only";
        aiExplanation: string;
    }>;
    integrityProfiles: Array<{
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
        vivaQuestions: Array<{
            question: string;
            expectedAnswer: string;
            targetFile: string;
        }>;
    }>;
}

interface SimilarityIntegrityPanelProps {
    report: SimilarityReportData;
    entityLabel?: string;
    onSelectEntity?: (entityName: string) => void;
    onClose?: () => void;
}

const VERDICT_LABEL: Record<string, { label: string; className: string }> = {
    likely_copied: {
        label: "Likely Copied",
        className: "bg-red-500/15 text-red-300 border-red-500/30",
    },
    shared_boilerplate: {
        label: "Shared Boilerplate",
        className: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    },
    coincidental_structure: {
        label: "Coincidental Overlap",
        className: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    },
    heuristic_only: {
        label: "Fingerprint Match",
        className: "bg-muted text-muted-foreground border-border",
    },
};

export function SimilarityIntegrityPanel({
    report,
    entityLabel = "Group",
    onSelectEntity,
    onClose,
}: SimilarityIntegrityPanelProps) {
    const [expandedPairIdx, setExpandedPairIdx] = useState<number | null>(0);
    const [expandedVivaTarget, setExpandedVivaTarget] = useState<string | null>(null);

    const highOrModPairs = report.pairwiseMatches.filter((p) => p.overallSimilarity >= 25);
    const alertProfiles = report.integrityProfiles.filter((p) => p.riskLevel !== "low");

    return (
        <div className="proj-card mb-4 border-amber-500/30 bg-card/95 space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <ShieldAlert className="w-4 h-4 text-amber-400" />
                        <b className="text-base text-foreground">
                            {report.mode === "quiz"
                                ? "Quiz Similarity & AI Integrity Report"
                                : "Cross-Group Similarity & AI Integrity Report"}
                        </b>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-muted border border-border text-muted-foreground">
                            {report.analyzedCount} analyzed
                        </span>
                        <span
                            className={`text-[11px] font-mono px-2 py-0.5 rounded border ${highOrModPairs.length > 0
                                ? "bg-red-500/15 text-red-300 border-red-500/30"
                                : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                }`}
                        >
                            {highOrModPairs.length} flagged pair(s)
                        </span>
                        <span
                            className={`text-[11px] font-mono px-2 py-0.5 rounded border ${alertProfiles.length > 0
                                ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                }`}
                        >
                            {alertProfiles.length} integrity notice(s)
                        </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                        Uses structural token Winnowing fingerprinting + live commit/stylometry forensics + Gemini AI verification. Always confirm flagged items manually or via the generated Viva questions.
                    </p>
                </div>

                {onClose && (
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground"
                        title="Close similarity report"
                    >
                        <X className="w-4 h-4" />
                    </button>
                )}
            </div>

            {report.skippedTargets && report.skippedTargets.length > 0 && (
                <div className="p-2.5 rounded-lg bg-muted/40 border border-border text-[11px] text-muted-foreground">
                    <b className="text-foreground">Skipped ({report.skippedTargets.length}):</b>{" "}
                    {report.skippedTargets.map((s) => `${s.targetName} (${s.reason})`).join(" · ")}
                </div>
            )}

            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <b className="text-xs uppercase tracking-wider text-muted-foreground">
                        Cross-{entityLabel} Similarity Matches
                    </b>
                    <span className="text-[11px] text-muted-foreground font-mono">
                        {report.pairwiseMatches.length} pair(s) &ge; 15% overlap
                    </span>
                </div>

                {report.pairwiseMatches.length === 0 ? (
                    <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>No significant cross-{entityLabel.toLowerCase()} structural code copying (&ge;15%) was detected.</span>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {report.pairwiseMatches.map((pair, idx) => {
                            const isOpen = expandedPairIdx === idx;
                            const verdictMeta = VERDICT_LABEL[pair.aiVerdict] || VERDICT_LABEL.heuristic_only;
                            const simBadgeColor =
                                pair.overallSimilarity >= 60
                                    ? "bg-red-500/20 text-red-300 border-red-500/35"
                                    : pair.overallSimilarity >= 30
                                        ? "bg-amber-500/20 text-amber-300 border-amber-500/35"
                                        : "bg-muted text-muted-foreground border-border";

                            return (
                                <div
                                    key={`${pair.entityA}-${pair.entityB}`}
                                    className="rounded-xl border border-border bg-background/60 overflow-hidden"
                                >
                                    <button
                                        type="button"
                                        onClick={() => setExpandedPairIdx(isOpen ? null : idx)}
                                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-muted/30 transition-colors flex-wrap"
                                    >
                                        <div className="flex items-center gap-2 flex-wrap">
                                            {isOpen ? (
                                                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                            ) : (
                                                <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                            )}
                                            <span className="text-xs font-semibold text-foreground">
                                                {pair.entityA} <span className="text-muted-foreground font-normal">↔</span> {pair.entityB}
                                            </span>
                                            <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${simBadgeColor}`}>
                                                {pair.overallSimilarity}% match
                                            </span>
                                            <span className={`text-[11px] px-2 py-0.5 rounded border ${verdictMeta.className}`}>
                                                {verdictMeta.label}
                                            </span>
                                        </div>
                                        <span className="text-[11px] font-mono text-muted-foreground">
                                            {pair.matchedItems.length} matching file(s)
                                        </span>
                                    </button>

                                    {isOpen && (
                                        <div className="px-3.5 pb-3 pt-1 border-t border-border/60 space-y-3">
                                            <p className="text-xs text-muted-foreground leading-relaxed">
                                                <Sparkles className="w-3.5 h-3.5 text-teal-400 inline mr-1.5 align-text-bottom" />
                                                {pair.aiExplanation}
                                            </p>

                                            {pair.matchedItems.length > 0 && (
                                                <div className="space-y-2">
                                                    {pair.matchedItems.slice(0, 3).map((item, mIdx) => (
                                                        <div key={mIdx} className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-2">
                                                            <div className="flex items-center justify-between text-[11px] font-mono flex-wrap gap-1">
                                                                <span className="text-teal-300">
                                                                    {pair.entityA}: {item.fileA}
                                                                </span>
                                                                <span className="text-amber-300 font-bold">{item.similarityPercent}% structure match</span>
                                                                <span className="text-teal-300">
                                                                    {pair.entityB}: {item.fileB}
                                                                </span>
                                                            </div>
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                                <pre className="p-2 rounded bg-black/40 border border-border/60 text-[10px] font-mono text-slate-300 overflow-x-auto max-h-40 whitespace-pre-wrap">
                                                                    {item.snippetA}
                                                                </pre>
                                                                <pre className="p-2 rounded bg-black/40 border border-border/60 text-[10px] font-mono text-slate-300 overflow-x-auto max-h-40 whitespace-pre-wrap">
                                                                    {item.snippetB}
                                                                </pre>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="space-y-2 pt-2 border-t border-border">
                <b className="text-xs uppercase tracking-wider text-muted-foreground block">
                    AI Integrity Signals &amp; Viva Verification ({report.integrityProfiles.length})
                </b>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                    {report.integrityProfiles.map((prof) => {
                        const isVivaOpen = expandedVivaTarget === prof.targetName;
                        const riskStyle =
                            prof.riskLevel === "high"
                                ? "bg-red-500/15 text-red-300 border-red-500/30"
                                : prof.riskLevel === "medium"
                                    ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                    : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";

                        return (
                            <div
                                key={prof.targetName}
                                className="rounded-xl border border-border bg-background/60 p-3 space-y-2"
                            >
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-2">
                                        {onSelectEntity ? (
                                            <button
                                                type="button"
                                                onClick={() => onSelectEntity(prof.targetName)}
                                                className="text-xs font-bold text-white hover:text-teal-300 hover:underline"
                                            >
                                                {prof.targetName}
                                            </button>
                                        ) : (
                                            <b className="text-xs text-foreground">{prof.targetName}</b>
                                        )}
                                        <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${riskStyle}`}>
                                            {prof.riskLevel} risk
                                        </span>
                                    </div>
                                    <span className="text-[11px] font-mono text-muted-foreground">
                                        {report.mode === "project"
                                            ? `${prof.commitCount} commits · ${prof.uniqueAuthors} author(s) · ${prof.totalLines} LOC`
                                            : `${prof.fileCount} item(s) · ${prof.totalLines} LOC`}
                                    </span>
                                </div>

                                {prof.flags.length > 0 && (
                                    <ul className="space-y-1">
                                        {prof.flags.map((f, fIdx) => (
                                            <li key={fIdx} className="text-[11px] text-amber-300/90 flex items-start gap-1.5">
                                                <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-amber-400" />
                                                <span>{f}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}

                                <p className="text-[11px] text-muted-foreground leading-relaxed">
                                    {prof.aiLikelihoodNotes}
                                </p>

                                {prof.vivaQuestions.length > 0 && (
                                    <div className="pt-1">
                                        <button
                                            type="button"
                                            onClick={() => setExpandedVivaTarget(isVivaOpen ? null : prof.targetName)}
                                            className="text-[11px] font-medium text-teal-400 hover:underline flex items-center gap-1"
                                        >
                                            <HelpCircle className="w-3 h-3" />
                                            {isVivaOpen ? "Hide" : "Show"} Viva Verification Questions ({prof.vivaQuestions.length})
                                        </button>

                                        {isVivaOpen && (
                                            <div className="mt-2 space-y-2">
                                                {prof.vivaQuestions.map((vq, vIdx) => (
                                                    <div key={vIdx} className="p-2 rounded-lg bg-muted/40 border border-border text-[11px] space-y-1">
                                                        <span className="font-mono text-[10px] text-teal-400 block">
                                                            File: {vq.targetFile}
                                                        </span>
                                                        <p className="text-foreground font-medium">
                                                            Q{vIdx + 1}: {vq.question}
                                                        </p>
                                                        <p className="text-muted-foreground">
                                                            <b>Expected:</b> {vq.expectedAnswer}
                                                        </p>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

