import { NextRequest, NextResponse } from "next/server";
import {
  diagnoseCodeErrorWithGemini,
  DiagnoseCodeErrorInput,
} from "@/services/ai/code-tutor";

/**
 * Server-Side Secure API for Gemini AI Code Tutor & Debugger
 * POST /api/ai/diagnose-error
 *
 * Workflow:
 * 1. Accepts student source code, error output, language, and file context
 * 2. Asks Gemini AI to explain the underlying bug pedagogically
 * 3. Identifies the exact affected lines and explains what is wrong
 * 4. Generates a corrected working version and key takeaway lesson
 */
export async function POST(req: NextRequest) {
  try {
    const body: DiagnoseCodeErrorInput = await req.json();

    if (!body.sourceCode && (!body.files || body.files.length === 0)) {
      return NextResponse.json(
        { success: false, error: "Source code is required for error diagnosis." },
        { status: 400 }
      );
    }

    if (!body.errorOutput || !body.errorOutput.trim()) {
      return NextResponse.json(
        { success: false, error: "Compiler or runtime error output is required." },
        { status: 400 }
      );
    }

    const diagnosis = await diagnoseCodeErrorWithGemini({
      language: body.language || "C",
      filename: body.filename || "main.c",
      sourceCode: body.sourceCode || "",
      files: body.files,
      errorOutput: body.errorOutput,
      exitCode: body.exitCode,
    });

    return NextResponse.json({
      success: true,
      diagnosis,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to diagnose code error.";
    console.error("Error in /api/ai/diagnose-error:", err);
    return NextResponse.json(
      { success: false, error: msg },
      { status: 500 }
    );
  }
}
