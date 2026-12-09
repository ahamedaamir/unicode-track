import { NextRequest, NextResponse } from "next/server";
import {
  callLiveGeminiJson,
  FAST_GEMINI_MODELS,
  getGeminiApiKey,
} from "@/services/ai/gemini-client";
import { extractText } from "unpdf";

const DEFAULT_STARTER_CODES: Record<string, string> = {
  c: `#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n\n// Write your C solution below\nint main() {\n    // Implementation logic here\n    return 0;\n}\n`,
  java: `import java.util.*;\n\npublic class Solution {\n    public static void main(String[] args) {\n        // Write your Java solution below\n    }\n}\n`,
  python: `# Write your Python solution below\ndef main():\n    pass\n\nif __name__ == "__main__":\n    main()\n`,
};

const SCAN_QUIZ_SYSTEM_INSTRUCTION = `You are a strict university computer science examination processing agent.
Rules:
1. Verify whether the uploaded document actually contains legitimate computer science / programming exam or quiz questions.
2. If the document is non-academic, gibberish, or lacks real programming questions, set "valid": false and explain clearly in "error". Never invent or fabricate questions.
3. Preserve exact question order, marks allocations, constraints, and sample inputs/outputs. Format prompts cleanly using newlines and fenced code blocks.
4. Respond ONLY with strict valid JSON matching the requested schema.`;

function stripCodeFences(code: string): string {
  return code
    .trim()
    .replace(/^```[a-zA-Z0-9_+-]*\r?\n/, "")
    .replace(/\r?\n```$/, "")
    .trim();
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const targetLanguage = ((formData.get("language") as string) || "c").toLowerCase() as
      | "c"
      | "java"
      | "python";

    if (!file) {
      return NextResponse.json(
        { success: false, error: "No PDF file provided. Please upload an exam or quiz PDF." },
        { status: 400 }
      );
    }

    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      return NextResponse.json(
        { success: false, error: "Invalid file format. Only PDF (.pdf) documents are accepted." },
        { status: 400 }
      );
    }

    // 1. Extract plain text from PDF using unpdf
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    let extractedText = "";
    let pageCount = 1;

    try {
      const uint8 = new Uint8Array(buffer);
      const res = await extractText(uint8, { mergePages: true });
      extractedText =
        (typeof res.text === "string" ? res.text : (res.text as string[])?.join("\n\n")) || "";
      pageCount = res.totalPages || 1;
    } catch (parseErr) {
      console.warn("[scan-quiz-pdf] unpdf text extraction error:", parseErr);
    }

    const cleanText = extractedText.trim();
    const apiKey = getGeminiApiKey();
    const isScannedPdf = cleanText.length < 25;

    if (isScannedPdf && !apiKey) {
      return NextResponse.json(
        {
          success: false,
          error:
            "The uploaded PDF does not contain selectable text and AI OCR scanning is not configured.",
          fileName: file.name,
        },
        { status: 422 }
      );
    }

    // 2. Call Google Gemini AI (Text or Multimodal PDF Vision for scanned papers)
    if (apiKey) {
      const instructions = `Analyze the uploaded exam document and verify whether it contains legitimate programming or computer science practical/quiz questions.

Target Programming Language: "${targetLanguage}"

${
  !isScannedPdf
    ? `EXAM PDF CONTENT (${pageCount} page(s)):\n"""\n${cleanText.slice(0, 22_000)}\n"""\n`
    : `NOTE: This PDF appears to be scanned/image-based. Read all pages visually using OCR and extract every coding question accurately.`
}

EXTRACTION RULES:
1. If invalid / non-programming / gibberish: set "valid": false, explain in "error", and set "questions": [].
2. If valid programming questions exist:
   - Set "valid": true, "error": null, and "topic" to the detected quiz title/topic.
   - Extract EVERY distinct coding question in exact sequential order (1, 2, 3...).
   - For each question:
     * "questionNumber": integer (1, 2, 3...)
     * "prompt": Cleanly formatted problem description using "\\n" line breaks between overview, numbered steps ("1. ..."), bullets ("- ..."), and properly indented multi-line fenced code blocks / sample I/O.
     * "maxMarks": integer marks extracted from the document (default 10 if unspecified).
     * "language": "${targetLanguage}"
     * "starterCode": Clean compilable/runnable starter code template appropriate for "${targetLanguage}" (no markdown fences inside string).

Respond ONLY with valid JSON:
{
  "valid": true,
  "error": null,
  "topic": "Detected Quiz Topic",
  "questions": [
    {
      "questionNumber": 1,
      "prompt": "Detailed problem description",
      "maxMarks": 10,
      "language": "${targetLanguage}",
      "starterCode": "Clean starter code"
    }
  ]
}`;

      const contentsPayload = isScannedPdf
        ? [
            {
              inlineData: {
                mimeType: "application/pdf",
                data: buffer.toString("base64"),
              },
            },
            { text: instructions },
          ]
        : instructions;

      try {
        const { data: parsed, model } = await callLiveGeminiJson<{
          valid?: boolean;
          error?: string | null;
          topic?: string | null;
          questions?: Array<{
            questionNumber?: number;
            prompt?: string;
            maxMarks?: number;
            starterCode?: string;
          }>;
        }>({
          contents: contentsPayload,
          systemInstruction: SCAN_QUIZ_SYSTEM_INSTRUCTION,
          models: FAST_GEMINI_MODELS,
          config: {
            temperature: 0.1,
            maxOutputTokens: 4096,
          },
          timeoutMs: 30_000,
        });

        if (parsed && parsed.valid === true && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
          const sortedRaw = [...parsed.questions].sort(
            (a, b) => (Number(a.questionNumber) || 0) - (Number(b.questionNumber) || 0)
          );
          const orderedQuestions = sortedRaw.map((q, idx) => ({
            id: `q-scanned-${idx + 1}-${Date.now()}`,
            questionNumber: idx + 1,
            prompt: String(q.prompt || `Question ${idx + 1}`).trim(),
            maxMarks: Math.max(1, Math.round(Number(q.maxMarks) || 10)),
            language: targetLanguage,
            starterCode:
              (q.starterCode && stripCodeFences(String(q.starterCode))) ||
              DEFAULT_STARTER_CODES[targetLanguage] ||
              DEFAULT_STARTER_CODES.c,
          }));

          return NextResponse.json({
            success: true,
            source: "gemini",
            modelUsed: model,
            topic: parsed.topic || file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " "),
            questions: orderedQuestions,
            pageCount,
            fileName: file.name,
          });
        }

        if (parsed && (parsed.valid === false || !parsed.questions || parsed.questions.length === 0)) {
          return NextResponse.json(
            {
              success: false,
              error:
                parsed.error ||
                "No valid programming questions were found in the uploaded document. Please upload an exam or quiz question paper containing coding questions.",
              fileName: file.name,
            },
            { status: 422 }
          );
        }
      } catch (geminiErr: any) {
        console.warn("[scan-quiz-pdf] Gemini API scan error:", geminiErr?.message || geminiErr);
        if (isScannedPdf) {
          return NextResponse.json(
            {
              success: false,
              error:
                geminiErr?.message ||
                "Failed to scan image-based PDF with Gemini AI. Please retry.",
              fileName: file.name,
            },
            { status: 500 }
          );
        }
      }
    }

    // 3. Strict Heuristic Parser (only for selectable-text PDFs when AI is unavailable)
    const questions: any[] = [];
    const hasCodingKeywords =
      /\b(program|code|function|algorithm|class|method|loop|array|pointer|int|void|def|return|printf|print|scanf|input|output)\b/i.test(
        cleanText
      );

    if (hasCodingKeywords) {
      const regex =
        /(?:Question|Problem|Task|Q\.?)\s*(\d+)[:\.\-\s]+([\s\S]*?)(?=(?:Question|Problem|Task|Q\.?)\s*\d+[:\.\-\s]+|$)/gi;
      let match;
      let count = 0;

      while ((match = regex.exec(cleanText)) !== null && count < 10) {
        count++;
        const qText = match[2].trim();

        if (qText.length > 20) {
          let maxMarks = 10;
          const marksMatch = qText.match(/(?:\[|\()(\d+)\s*(?:marks?|points?|pts?)(?:\]|\))/i);
          if (marksMatch) {
            maxMarks = parseInt(marksMatch[1], 10) || 10;
          }

          questions.push({
            id: `q-scanned-${count}-${Date.now()}`,
            questionNumber: count,
            prompt: qText,
            maxMarks,
            language: targetLanguage,
            starterCode: DEFAULT_STARTER_CODES[targetLanguage] || DEFAULT_STARTER_CODES.c,
          });
        }
      }
    }

    if (questions.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "No valid programming questions were found in the uploaded document. Please check the PDF file and ensure it contains actual coding examination questions.",
          fileName: file.name,
        },
        { status: 422 }
      );
    }

    const detectedTopic = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");

    return NextResponse.json({
      success: true,
      source: "heuristic-parser",
      topic: detectedTopic,
      questions,
      pageCount,
      fileName: file.name,
    });
  } catch (err: any) {
    console.error("[scan-quiz-pdf] Global error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Failed to scan and extract questions from the uploaded PDF.",
      },
      { status: 500 }
    );
  }
}
