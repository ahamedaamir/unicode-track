import {
  callLiveGeminiJson,
  FAST_GEMINI_MODELS,
  getGeminiApiKey,
} from "./gemini-client";
import { z } from "zod";

export interface DiagnoseCodeErrorInput {
  language: string;
  filename: string;
  sourceCode: string;
  files?: { name: string; content: string }[];
  errorOutput: string;
  exitCode?: number;
}

export interface BugLocation {
  line: number | null;
  file: string;
  snippet?: string;
  problemDescription: string;
  fixExplanation: string;
}

export interface CodeDiagnosisResult {
  errorSummary: string;
  teachingExplanation: string;
  bugs: BugLocation[];
  correctedCode: string;
  keyTakeaway: string;
}

const CodeDiagnosisSchema = z.object({
  errorSummary: z.string(),
  teachingExplanation: z.string(),
  bugs: z.array(
    z.object({
      line: z.number().nullable().optional().default(null),
      file: z.string().default("main"),
      snippet: z.string().optional(),
      problemDescription: z.string(),
      fixExplanation: z.string(),
    })
  ),
  correctedCode: z.string(),
  keyTakeaway: z.string(),
});

const CODE_TUTOR_SYSTEM_INSTRUCTION = `You are an expert Academic Computer Science Tutor for UniCodeTrack AI.
Objectives:
1. Teach the underlying CS concept clearly and concisely in pedagogical academic terms.
2. Pinpoint exact 1-based line numbers using the numbered source lines provided.
3. Provide complete, directly compilable/runnable correctedCode (no markdown code fences inside the JSON string) preserving the student's naming, comments, and structure wherever possible.
4. Respond ONLY with strict valid JSON matching the requested schema.`;

function formatWithLineNumbers(code: string, maxChars = 16_000): string {
  const truncated = code.length > maxChars ? code.slice(0, maxChars) + "\n... [TRUNCATED]" : code;
  const lines = truncated.split(/\r?\n/);
  const width = String(lines.length).length;
  return lines.map((line, i) => `${String(i + 1).padStart(width, " ")} | ${line}`).join("\n");
}

function stripCodeFences(code: string): string {
  return code
    .trim()
    .replace(/^```[a-zA-Z0-9_+-]*\r?\n/, "")
    .replace(/\r?\n```$/, "")
    .trim();
}

function trimErrorTrace(errorOutput: string): string {
  const trimmed = errorOutput.trim();
  if (trimmed.length <= 7500) return trimmed;
  return `${trimmed.slice(0, 5500)}\n... [MIDDLE TRUNCATED] ...\n${trimmed.slice(-1800)}`;
}

/**
 * Intelligent regex fallback that parses line numbers and compiler errors
 * from GCC, Python, or javac error traces when offline.
 */
function buildFallbackDiagnosis(input: DiagnoseCodeErrorInput): CodeDiagnosisResult {
  const { language, filename, sourceCode, errorOutput } = input;
  const lines = sourceCode.split("\n");
  const bugs: BugLocation[] = [];

  // Match GCC / Clang patterns: filename:line:col: error: message
  const gccRegex = /(?:(\w+\.[ch]))?:(\d+):(?:\d+:)?\s*(?:fatal\s+)?error:\s*([^\n\r]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = gccRegex.exec(errorOutput)) !== null) {
    const file = match[1] || filename;
    const lineNum = parseInt(match[2], 10);
    const desc = match[3]?.trim() || "Compilation syntax error";
    const snippet = lines[lineNum - 1] ? lines[lineNum - 1].trim() : undefined;

    bugs.push({
      line: isNaN(lineNum) ? null : lineNum,
      file,
      snippet,
      problemDescription: desc,
      fixExplanation: `Inspect line ${lineNum}. Ensure correct syntax, matching brackets, and proper variable definitions.`,
    });
  }

  // Match Python Traceback: File "...", line 12, in ... / SyntaxError
  if (bugs.length === 0 && language.toLowerCase().includes("python")) {
    const pyRegex = /File\s+"[^"]+",\s+line\s+(\d+)(?:,\s+in\s+([^\n\r]+))?\s*\n(?:[^\n\r]+\n)?([A-Za-z0-9_]+Error:\s*[^\n\r]+)/g;
    let pyMatch: RegExpExecArray | null;
    while ((pyMatch = pyRegex.exec(errorOutput)) !== null) {
      const lineNum = parseInt(pyMatch[1], 10);
      const desc = pyMatch[3]?.trim() || "Python runtime error";
      const snippet = lines[lineNum - 1] ? lines[lineNum - 1].trim() : undefined;

      bugs.push({
        line: isNaN(lineNum) ? null : lineNum,
        file: filename,
        snippet,
        problemDescription: desc,
        fixExplanation: `Check line ${lineNum}. Verify indentation, variable definitions, and types.`,
      });
    }
  }

  // Match Java: filename:line: error: message
  if (bugs.length === 0 && language.toLowerCase().includes("java")) {
    const javaRegex = /([A-Za-z0-9_]+\.java):(\d+):\s*error:\s*([^\n\r]+)/gi;
    let javaMatch: RegExpExecArray | null;
    while ((javaMatch = javaRegex.exec(errorOutput)) !== null) {
      const file = javaMatch[1] || filename;
      const lineNum = parseInt(javaMatch[2], 10);
      const desc = javaMatch[3]?.trim() || "Java compiler error";
      const snippet = lines[lineNum - 1] ? lines[lineNum - 1].trim() : undefined;

      bugs.push({
        line: isNaN(lineNum) ? null : lineNum,
        file,
        snippet,
        problemDescription: desc,
        fixExplanation: `Review line ${lineNum} in ${file}. Ensure matching types, imports, and semicolons.`,
      });
    }
  }

  // If still no regex matches, create a general entry
  if (bugs.length === 0) {
    bugs.push({
      line: null,
      file: filename,
      problemDescription: errorOutput.slice(0, 200).trim() || "An unhandled execution error occurred.",
      fixExplanation: "Check compiler output and verify program entrypoint and logic.",
    });
  }

  return {
    errorSummary: `An execution error occurred while compiling or running ${filename}.`,
    teachingExplanation:
      "The compiler or runtime encountered an issue parsing the code instructions. Review the flagged lines to understand where the syntax or runtime state diverged from language rules.",
    bugs,
    correctedCode: sourceCode,
    keyTakeaway:
      "Always read compiler diagnostics from top to bottom; the first error often triggers subsequent false alarms.",
  };
}

/**
 * Calls Gemini AI to diagnose code errors and teach students how to fix them.
 */
export async function diagnoseCodeErrorWithGemini(
  input: DiagnoseCodeErrorInput
): Promise<CodeDiagnosisResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return buildFallbackDiagnosis(input);
  }

  const additionalFiles = (input.files || [])
    .filter((f) => f.name !== input.filename && f.content?.trim())
    .slice(0, 5);

  const multiFilesText =
    additionalFiles.length > 0
      ? `\nADDITIONAL PROJECT FILES IN WORKSPACE:\n` +
        additionalFiles
          .map((f) => `--- File: ${f.name} ---\n${formatWithLineNumbers(f.content, 4000)}\n`)
          .join("\n")
      : "";

  const numberedSource = formatWithLineNumbers(input.sourceCode, 18_000);
  const cleanError = trimErrorTrace(input.errorOutput);

  const prompt = `A student ran their ${input.language} code in the university code runner and encountered an error.

STUDENT DETAILS:
- Language: ${input.language}
- Target File: ${input.filename}
- Exit Code: ${input.exitCode ?? 1}
- Compiler Output / Error Trace / Stderr:
\`\`\`
${cleanError}
\`\`\`

NUMBERED SOURCE CODE (${input.filename} — use these exact line numbers in "bugs"):
\`\`\`${input.language.toLowerCase()}
${numberedSource}
\`\`\`
${multiFilesText}

YOUR TUTORING OBJECTIVES:
1. TEACH THE CONCEPT: Explain in friendly, encouraging, academic CS terms what the compiler/runtime was trying to do, why this error occurred, and the underlying CS principle (memory safety, types, control flow, scope, off-by-one, syntax).
2. LOCATE BUGGED LINES: Identify every distinct root-cause bug with its exact 1-based line number in "${input.filename}" (or related workspace file), exact snippet, problemDescription, and fixExplanation.
3. PROVIDE THE CORRECTED CODE: Return the complete, working, compilable code for "${input.filename}" (without line numbers and without markdown fences) that resolves all reported errors and preserves the student's style and intent.
4. KEY TAKEAWAY: Give 1 memorable rule of thumb for exams and production coding.

STRICT JSON OUTPUT FORMAT:
{
  "errorSummary": "Concise 1-2 sentence overview of what went wrong.",
  "teachingExplanation": "Clear, friendly pedagogical explanation teaching the student the core concept.",
  "bugs": [
    {
      "line": 14,
      "file": "${input.filename}",
      "snippet": "erroneous line of code",
      "problemDescription": "What the compiler or interpreter disliked about this line.",
      "fixExplanation": "How to resolve this line."
    }
  ],
  "correctedCode": "FULL working code for ${input.filename} with errors fixed",
  "keyTakeaway": "A memorable rule of thumb or best practice tip."
}`;

  try {
    const { data: validated } = await callLiveGeminiJson({
      contents: prompt,
      systemInstruction: CODE_TUTOR_SYSTEM_INSTRUCTION,
      models: FAST_GEMINI_MODELS,
      config: {
        temperature: 0.15,
        maxOutputTokens: 2800,
      },
      timeoutMs: 20_000,
      validate: (raw) => CodeDiagnosisSchema.parse(raw),
    });

    const cleanedCode = validated.correctedCode ? stripCodeFences(validated.correctedCode) : "";

    return {
      errorSummary: validated.errorSummary,
      teachingExplanation: validated.teachingExplanation,
      bugs: validated.bugs.map((b) => ({
        line: b.line ?? null,
        file: b.file || input.filename,
        snippet: b.snippet,
        problemDescription: b.problemDescription,
        fixExplanation: b.fixExplanation,
      })),
      correctedCode: cleanedCode || input.sourceCode,
      keyTakeaway: validated.keyTakeaway,
    };
  } catch (err) {
    console.warn("[Gemini Code Tutor] Error in diagnosis generation, falling back to local trace parser:", err);
    return buildFallbackDiagnosis(input);
  }
}
