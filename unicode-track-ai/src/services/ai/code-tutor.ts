import { callLiveGemini, getGeminiApiKey } from "./gemini-client";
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
    errorSummary: `A execution error occurred while compiling or running ${filename}.`,
    teachingExplanation: `The compiler or runtime encountered an issue parsing the code instructions. Review the flagged lines to understand where the syntax or runtime state diverged from language rules.`,
    bugs,
    correctedCode: sourceCode,
    keyTakeaway: `Always read compiler diagnostics from top to bottom; the first error often triggers subsequent false alarms.`,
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

  const multiFilesText =
    input.files && input.files.length > 1
      ? `\nADDITIONAL PROJECT FILES IN WORKSPACE:\n` +
        input.files
          .filter((f) => f.name !== input.filename)
          .map((f) => `--- File: ${f.name} ---\n${f.content}\n`)
          .join("\n")
      : "";

  const prompt = `You are an expert Academic Computer Science Tutor for UniCodeTrack AI.
A student ran their ${input.language} code in the university code runner and encountered an error.

STUDENT DETAILS:
- Language: ${input.language}
- Target File: ${input.filename}
- Exit Code: ${input.exitCode ?? 1}
- Compiler Output / Error Trace / Stderr:
\`\`\`
${input.errorOutput}
\`\`\`

SOURCE CODE (${input.filename}):
\`\`\`${input.language.toLowerCase()}
${input.sourceCode}
\`\`\`
${multiFilesText}

YOUR TUTORING OBJECTIVES:
1. TEACH THE CONCEPT: Do not just spit out a fix. Explain to the student in friendly, encouraging, academic CS terms:
   - What the compiler or runtime was trying to do.
   - Why this specific error or bug occurred.
   - The fundamental CS principle behind it (e.g. memory management, type safety, missing return value, uninitialized variable, off-by-one boundary, syntax rule).
2. LOCATE BUGGED LINES:
   - Identify the exact line number(s) in "${input.filename}" where the bug is located.
   - Extract the problematic code snippet from that line.
   - Explain what is wrong with that line and how to correct it.
3. PROVIDE THE CORRECTED CODE:
   - Provide the complete, working, corrected code for "${input.filename}" that compiles and runs with exit status 0.
   - Preserve the student's structure, naming, comments, and logic as much as possible, only repairing the errors/bugs.
4. KEY TAKEAWAY:
   - Give 1 memorable rule of thumb or tip that helps them in university exams and professional coding.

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
}

Return ONLY valid JSON.`;

  try {
    const result = await callLiveGemini({
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    if (!result || !result.text) {
      return buildFallbackDiagnosis(input);
    }

    let cleanJson = result.text.trim();
    if (cleanJson.startsWith("```json")) {
      cleanJson = cleanJson.replace(/^```json/, "").replace(/```$/, "").trim();
    } else if (cleanJson.startsWith("```")) {
      cleanJson = cleanJson.replace(/^```/, "").replace(/```$/, "").trim();
    }

    let rawParsed: any;
    try {
      rawParsed = JSON.parse(cleanJson);
    } catch {
      const startIdx = cleanJson.indexOf("{");
      const endIdx = cleanJson.lastIndexOf("}");
      if (startIdx !== -1 && endIdx > startIdx) {
        rawParsed = JSON.parse(cleanJson.substring(startIdx, endIdx + 1));
      } else {
        return buildFallbackDiagnosis(input);
      }
    }

    const validated = CodeDiagnosisSchema.parse(rawParsed);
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
      correctedCode: validated.correctedCode || input.sourceCode,
      keyTakeaway: validated.keyTakeaway,
    };
  } catch (err) {
    console.warn("[Gemini Code Tutor] Error in diagnosis generation, falling back to local trace parser:", err);
    return buildFallbackDiagnosis(input);
  }
}
