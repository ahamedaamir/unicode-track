import { NextRequest, NextResponse } from "next/server";
import {
  extractTextFromPdfBuffer,
  extractGroupsWithGemini,
  extractGroupsFromDocumentVisionWithGemini,
  matchExtractedGroupsToDatabase,
  OcrRequiredError,
  GeminiGroupExtractionResponse,
} from "@/services/ai/extract-groups";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { Student } from "@/types/admin";

async function fetchRegisteredStudentsFromDb(): Promise<Student[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const supabase = createAdminClient() || createClient();
    const { data: dbStudents } = await supabase
      .from("students")
      .select(
        "id, student_id, full_name, email, department_id, academic_year, semester, profile_photo_url, account_status"
      );

    if (!dbStudents || !Array.isArray(dbStudents)) return [];

    return dbStudents.map((row: any) => ({
      id: row.id,
      studentId: row.student_id || row.id,
      fullName: row.full_name,
      email: row.email,
      departmentId: row.department_id || "Computing",
      academicYear: row.academic_year || 1,
      semester: row.semester || 1,
      profilePhotoUrl: row.profile_photo_url,
      accountStatus: row.account_status || "active",
      createdAt: new Date().toISOString(),
    }));
  } catch (dbErr) {
    console.warn("Could not query Supabase students table, using client registered cohort:", dbErr);
    return [];
  }
}

/**
 * Server-Side Secure API for Gemini Group Extraction
 * POST /api/ai/extract-groups
 */
export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";

    let rawText = "";
    let sourceType: "pdf" | "image" | "text" = "text";
    let clientStudents: Student[] = [];
    let geminiResult: GeminiGroupExtractionResponse | null = null;

    // Start Supabase query immediately in parallel with document parsing & Gemini extraction
    const dbStudentsPromise = fetchRegisteredStudentsFromDb();

    // =========================================================================
    // 1. INPUT PROCESSING: MULTIPART (Direct PDF/Image Upload) vs JSON
    // =========================================================================
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const textParam = (formData.get("text") as string) || "";
      const studentsParam = (formData.get("registeredStudents") as string) || "";

      if (studentsParam) {
        try {
          clientStudents = JSON.parse(studentsParam);
        } catch {
          // ignore parsing error
        }
      }

      if (file) {
        const isImage =
          file.type.startsWith("image/") || /\.(png|jpe?g|webp|bmp|tiff)$/i.test(file.name);
        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        if (isImage) {
          sourceType = "image";
          rawText = `[Image Document: ${file.name}]`;
          geminiResult = await extractGroupsFromDocumentVisionWithGemini(
            buffer,
            file.type || "image/png"
          );
        } else {
          sourceType = "pdf";
          try {
            // Read the PDF visually first so table borders, columns, and group boundaries stay intact
            geminiResult = await extractGroupsFromDocumentVisionWithGemini(
              buffer,
              "application/pdf"
            );
            rawText = `[PDF Document: ${file.name}]`;
            if (!geminiResult.groups || geminiResult.groups.length === 0) {
              const { text } = await extractTextFromPdfBuffer(buffer);
              if (text && text.trim()) {
                geminiResult = null;
                rawText = text;
              }
            }
          } catch (visionErr) {
            console.warn("[Extract Groups] PDF Vision failed, falling back to text extraction:", visionErr);
            const { text } = await extractTextFromPdfBuffer(buffer);
            rawText = text;
          }
        }
      } else if (textParam && textParam.trim()) {
        sourceType = "text";
        rawText = textParam.trim();
      } else {
        return NextResponse.json(
          { success: false, error: "Please provide either a PDF or Image file, or assignment text." },
          { status: 400 }
        );
      }
    } else {
      const body = await req.json();
      const { text, content, filePath, registeredStudents } = body;

      if (Array.isArray(registeredStudents)) {
        clientStudents = registeredStudents;
      }

      if (filePath) {
        const isImage = /\.(png|jpe?g|webp|bmp|tiff)$/i.test(filePath);
        sourceType = isImage ? "image" : "pdf";
        if (isSupabaseConfigured()) {
          const supabase = createAdminClient() || createClient();
          const { data: fileData, error: downloadError } = await supabase.storage
            .from("group-assignments")
            .download(filePath);

          if (downloadError || !fileData) {
            return NextResponse.json(
              {
                success: false,
                error: `Failed to download assignment document from storage: ${downloadError?.message || "File not found"}`,
              },
              { status: 404 }
            );
          }

          const arrayBuffer = await fileData.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);

          if (isImage) {
            rawText = `[Stored Image: ${filePath}]`;
            geminiResult = await extractGroupsFromDocumentVisionWithGemini(
              buffer,
              fileData.type || "image/png"
            );
          } else {
            try {
              geminiResult = await extractGroupsFromDocumentVisionWithGemini(
                buffer,
                "application/pdf"
              );
              rawText = `[Stored PDF Document: ${filePath}]`;
              if (!geminiResult.groups || geminiResult.groups.length === 0) {
                const { text } = await extractTextFromPdfBuffer(buffer);
                if (text && text.trim()) {
                  geminiResult = null;
                  rawText = text;
                }
              }
            } catch {
              const { text } = await extractTextFromPdfBuffer(buffer);
              rawText = text;
            }
          }
        } else {
          return NextResponse.json(
            {
              success: false,
              error: "Supabase storage is not configured to retrieve stored document.",
            },
            { status: 500 }
          );
        }
      } else if (text || content) {
        sourceType = "text";
        rawText = ((text || content) as string).trim();
      } else {
        return NextResponse.json(
          {
            success: false,
            error: "Group assignment document content, text, or file reference is required.",
          },
          { status: 400 }
        );
      }
    }

    if (!geminiResult && (!rawText || !rawText.trim())) {
      return NextResponse.json(
        {
          success: false,
          error: "Extracted document content is empty. Please verify the document or paste text directly.",
        },
        { status: 400 }
      );
    }

    // =========================================================================
    // 2. RUN GEMINI EXTRACTION (if not already done via Vision) & AWAIT DB STUDENTS IN PARALLEL
    // =========================================================================
    const [dbStudents, finalGeminiResult] = await Promise.all([
      dbStudentsPromise,
      geminiResult ? Promise.resolve(geminiResult) : extractGroupsWithGemini(rawText),
    ]);

    const registeredStudentsMap = new Map<string, Student>();
    clientStudents.forEach((s) => {
      if (s.id || s.email) registeredStudentsMap.set(s.id || s.email, s);
    });
    dbStudents.forEach((mapped) => {
      registeredStudentsMap.set(mapped.id, mapped);
    });
    const allRegisteredStudents = Array.from(registeredStudentsMap.values());

    // =========================================================================
    // 3. CROSS-REFERENCE WITH DATABASE (Match students without DB changes)
    // =========================================================================
    const extractionResult = matchExtractedGroupsToDatabase(
      finalGeminiResult,
      allRegisteredStudents,
      sourceType,
      rawText
    );

    if (extractionResult.groups.length === 0 && extractionResult.warnings.length === 0) {
      extractionResult.warnings.push("No student group allocations could be identified in the provided content.");
    }

    return NextResponse.json({
      success: true,
      data: extractionResult,
    });
  } catch (err: unknown) {
    console.error("Group extraction API error:", err);

    if (err instanceof OcrRequiredError) {
      return NextResponse.json(
        {
          success: false,
          ocrRequired: true,
          error: err.message,
          canRetry: false,
        },
        { status: 422 }
      );
    }

    const msg = err instanceof Error ? err.message : "Failed to extract student groups with AI engine.";
    const isRateLimit = msg.toLowerCase().includes("rate") || msg.includes("429");

    return NextResponse.json(
      {
        success: false,
        ocrRequired: false,
        canRetry: true,
        error: isRateLimit
          ? "AI service rate limit reached. Please wait a moment and click Retry."
          : msg,
      },
      { status: 500 }
    );
  }
}
