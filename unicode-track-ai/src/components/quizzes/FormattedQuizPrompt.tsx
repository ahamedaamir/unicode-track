"use client";

import React from "react";

interface FormattedQuizPromptProps {
  prompt: string;
  compact?: boolean;
}

type PromptSegment =
  | { type: "code"; lang?: string; content: string }
  | { type: "text"; content: string };

/**
 * Formats inline code backticks (`...`) and bold (**...**) cleanly without raw markdown clutter.
 */
function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const tok = match[0];
    if (tok.startsWith("`") && tok.endsWith("`")) {
      parts.push(
        <code
          key={`c-${keyIdx++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-muted border border-border font-mono text-[11.5px] text-teal-300 break-words"
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith("**") && tok.endsWith("**")) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    lastIdx = match.index + tok.length;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }

  return parts;
}

/**
 * Expands collapsed single-line C/Java/Python structs/blocks inside code fences onto clean readable lines.
 */
function prettifyInlineCodeBlock(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes("\n")) return trimmed;
  // Format collapsed single-line blocks such as "struct Node { char Data; struct Node * Next; };"
  if (trimmed.includes("{") && trimmed.includes(";") && trimmed.includes("}")) {
    return trimmed
      .replace(/\{\s*/g, "{\n  ")
      .replace(/;\s*(?!\s*\})/g, ";\n  ")
      .replace(/\s*\}\s*;/g, "\n};")
      .replace(/\s*\}(?!\s*;)/g, "\n}")
      .replace(/\n  \n\}/g, "\n}");
  }
  return trimmed;
}

/**
 * Normalizes collapsed plain-text quiz prompts (e.g. "1. ... 2. ... - `fn`: ...")
 * into cleanly separated lines while leaving fenced code blocks intact.
 */
function splitIntoSegments(rawPrompt: string): PromptSegment[] {
  const input = (rawPrompt || "").replace(/\r\n/g, "\n").trim();
  if (!input) return [];

  const segments: PromptSegment[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\s*([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(input)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ type: "text", content: input.slice(lastIdx, match.index) });
    }
    segments.push({
      type: "code",
      lang: match[1] || undefined,
      content: prettifyInlineCodeBlock(match[2]),
    });
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < input.length) {
    segments.push({ type: "text", content: input.slice(lastIdx) });
  }

  return segments;
}

function expandCollapsedLines(text: string): string[] {
  const expanded = text
    // Break collapsed numbered items like "... specifications: 1. Define ..." or "... stack. 2. Implement ..."
    .replace(/([.:;!?`])\s+(\d{1,2}\.\s+)/g, "$1\n$2")
    // Break collapsed bullet points like "... functions: - `void foo()`" or "... stack. - `int bar()`"
    .replace(/([.:;!?`])\s+(-\s+(?=`|[A-Z]))/g, "$1\n$2")
    // Break after standalone colon before first bullet
    .replace(/:\s+(-\s+)/g, ":\n$1");

  return expanded
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function FormattedQuizPrompt({ prompt, compact = false }: FormattedQuizPromptProps) {
  const segments = splitIntoSegments(prompt);

  if (segments.length === 0) {
    return <p className="text-xs sm:text-sm text-muted-foreground italic">No question prompt provided.</p>;
  }

  return (
    <div className={compact ? "space-y-2 text-xs text-foreground" : "space-y-3 text-[13px] sm:text-sm text-foreground leading-relaxed"}>
      {segments.map((seg, sIdx) => {
        if (seg.type === "code") {
          return (
            <div key={`seg-${sIdx}`} className="rounded-[10px] overflow-hidden border border-border bg-[#0d0d0f]">
              {seg.lang && (
                <div className="px-3 py-1 bg-muted/60 border-b border-border text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                  {seg.lang}
                </div>
              )}
              <pre className="p-3 font-mono text-xs text-teal-300 overflow-x-auto leading-relaxed whitespace-pre">
                {seg.content}
              </pre>
            </div>
          );
        }

        const lines = expandCollapsedLines(seg.content);
        return (
          <div key={`seg-${sIdx}`} className="space-y-2">
            {lines.map((line, lIdx) => {
              const numberedMatch = line.match(/^(\d{1,2})\.\s+(.*)$/);
              if (numberedMatch) {
                return (
                  <div
                    key={`l-${lIdx}`}
                    className="flex items-start gap-2.5 p-2.5 rounded-[10px] bg-muted/35 border border-border/60"
                  >
                    <span className="w-5 h-5 rounded-full bg-teal-500/15 border border-teal-500/30 text-teal-300 font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {numberedMatch[1]}
                    </span>
                    <div className="flex-1 leading-relaxed text-foreground">
                      {renderInlineFormatting(numberedMatch[2])}
                    </div>
                  </div>
                );
              }

              const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
              if (bulletMatch) {
                return (
                  <div
                    key={`l-${lIdx}`}
                    className="flex items-start gap-2 pl-4 pr-2 py-1 text-foreground/95 leading-relaxed"
                  >
                    <span className="text-teal-400 font-bold shrink-0 mt-0.5">•</span>
                    <div className="flex-1">{renderInlineFormatting(bulletMatch[1])}</div>
                  </div>
                );
              }

              return (
                <p key={`l-${lIdx}`} className="leading-relaxed text-foreground font-medium">
                  {renderInlineFormatting(line)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
