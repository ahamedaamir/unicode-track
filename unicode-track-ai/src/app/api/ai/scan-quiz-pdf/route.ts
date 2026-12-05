import { NextRequest, NextResponse } from "next/server";
import { callLiveGemini, getGeminiApiKey } from "@/services/ai/gemini-client";
import { extractText } from "unpdf";

const DEFAULT_STARTER_CODES: Record<string, string> = {
  c: `#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n\n// Write your C solution below\nint main() {\n    // Implementation logic here\n    return 0;\n}\n`,
  java: `import java.util.*;\n\npublic class Solution {\n    public static void main(String[] args) {\n        // Write your Java solution below\n    }\n}\n`,
  python: `# Write your Python solution below\ndef main():\n    pass\n\nif __name__ == "__main__":\n    main()\n`,
};

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const targetLanguage = ((formData.get("language") as string) || "c").toLowerCase() as "c" | "java" | "python";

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
      extractedText = (typeof res.text === "string" ? res.text : (res.text as string[])?.join("\n\n")) || "";
      pageCount = res.totalPages || 1;
    } catch (parseErr) {
      console.warn("[scan-quiz-pdf] unpdf text extraction error:", parseErr);
    }

    const cleanText = extractedText.trim();

    if (!cleanText || cleanText.length < 25) {
      return NextResponse.json(
        {
          success: false,
          error: "The uploaded PDF does not contain readable text or coding questions. Please ensure it is not an un-scanned image or empty document.",
          fileName: file.name,
        },
        { status: 422 }
      );
    }

    const apiKey = getGeminiApiKey();

    // 2. Call Google Gemini AI to analyze the PDF with strict validity verification
    if (apiKey) {
      const prompt = `You are a strict academic university computer science examination processing agent.
Your task is to analyze the uploaded document text and verify whether it contains legitimate, valid computer programming or computer science examination/quiz questions.

Target Programming Language: "${targetLanguage}"

==================================================
EXAM PDF CONTENT (${pageCount} page(s)):
"""
${cleanText.slice(0, 18000)}
"""
==================================================

EVALUATION & EXTRACTION RULES:
1. STRICT VALIDITY VERIFICATION:
   - Carefully verify if the document contains real programming/coding tasks, algorithm questions, code analysis problems, or computer science practical assessment tasks.
   - If the document contains WRONG, FALSE, IRRELEVANT, GIBBERISH, NON-ACADEMIC content, or DOES NOT contain actual programming exam questions, you MUST reject it by setting "valid": false and explaining the exact issue in "error".
   - Under NO circumstances should you fabricate, hallucinate, or generate questions that are not present in the document. Do not invent fallback questions.

2. IF VALID PROGRAMMING QUESTIONS EXIST:
   - Set "valid": true
   - Set "error": null
   - Extract the Quiz Title or Topic from the text in "topic".
   - Extract every distinct coding problem and align them in exact sequential order: Question 1, Question 2, Question 3, etc.
   - For each question:
     * "questionNumber": integer (1, 2, 3...)
     * "prompt": Cleanly formatted, easy-to-read problem description using "\\n" line breaks between introduction, numbered steps ("1. ...", "2. ..."), bullet sub-requirements ("- ..."), and properly indented multi-line fenced code blocks instead of collapsing everything onto one long line.
     * "maxMarks": Allocated marks as an integer (e.g., 10, 15, 20)
     * "language": "${targetLanguage}"
     * "starterCode": Clean starter code template appropriate for "${targetLanguage}"

3. IF NO VALID QUESTIONS FOUND OR DOCUMENT IS WRONG / FALSE:
   - Set "valid": false
   - Set "error": "Clear, specific error message explaining why no valid programming questions were found in the uploaded PDF (e.g. 'The uploaded document does not contain any computer programming or practical coding questions.', 'The document contains non-exam or irrelevant content.', etc.)"
   - Set "questions": []

Respond ONLY with a valid JSON object matching this schema:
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
}

Or if invalid / no programming questions:
{
  "valid": false,
  "error": "Specific reason why no valid coding questions could be found in this document",
  "topic": null,
  "questions": []
}

Do NOT include markdown fences outside the JSON object.`;

      try {
        const result = await callLiveGemini({
          contents: prompt,
          config: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
          timeoutMs: 30_000,
        });

        const rawJson = result?.text?.trim() || "";
        const cleanJson = rawJson
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();

        if (cleanJson) {
          const parsed = JSON.parse(cleanJson);

          // Case A: Valid questions detected by Gemini
          if (parsed && parsed.valid === true && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
            // Sort questions in strict sequential order
            const orderedQuestions = parsed.questions.map((q: any, idx: number) => ({
              id: `q-scanned-${idx + 1}-${Date.now()}`,
              questionNumber: idx + 1,
              prompt: q.prompt || `Question ${idx + 1}`,
              maxMarks: Number(q.maxMarks) || 10,
              language: targetLanguage,
              starterCode: q.starterCode || DEFAULT_STARTER_CODES[targetLanguage] || DEFAULT_STARTER_CODES.c,
            }));

            return NextResponse.json({
              success: true,
              source: "gemini",
              modelUsed: result.model || "gemini-3.5-flash-lite",
              topic: parsed.topic || file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " "),
              questions: orderedQuestions,
              pageCount,
              fileName: file.name,
            });
          }

          // Case B: Gemini determined the document contains no valid/false/wrong questions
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
        }
      } catch (geminiErr: any) {
        console.warn("[scan-quiz-pdf] Gemini API scan error:", geminiErr?.message || geminiErr);
      }
    }

    // 3. Strict Heuristic Parser (Only if explicit Question markers with code keywords exist)
    const questions: any[] = [];
    const hasCodingKeywords = /\b(program|code|function|algorithm|class|method|loop|array|pointer|int|void|def|return|printf|print|scanf|input|output)\b/i.test(cleanText);

    if (hasCodingKeywords) {
      const regex = /(?:Question|Problem|Task|Q\.?)\s*(\d+)[:\.\-\s]+([\s\S]*?)(?=(?:Question|Problem|Task|Q\.?)\s*\d+[:\.\-\s]+|$)/gi;
      let match;
      let count = 0;

      while ((match = regex.exec(cleanText)) !== null && count < 10) {
        count++;
        const qNum = parseInt(match[1], 10) || count;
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

    // If no real structured coding questions found, do NOT fabricate fallback questions!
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
      { success: false, error: err?.message || "Failed to scan and extract questions from the uploaded PDF." },
      { status: 500 }
    );
  }
}
