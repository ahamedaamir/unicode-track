import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { loadProjectSpecificationFile } from "@/lib/supabase/project-specification";

/**
 * GET /api/projects/specification-file?projectId=...&download=1
 * Streams the original project specification document uploaded by the lecturer.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const projectId = (searchParams.get("projectId") || "").trim();
    const forceDownload = searchParams.get("download") === "1";

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: "projectId is required." },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { success: false, error: "Supabase storage is not configured." },
        { status: 404 }
      );
    }

    const supabase = createAdminClient() || createClient();
    const file = await loadProjectSpecificationFile(supabase, projectId);

    if (!file) {
      return NextResponse.json(
        { success: false, error: "Original project specification document not found." },
        { status: 404 }
      );
    }

    const dispositionType = forceDownload ? "attachment" : "inline";
    const encodedName = encodeURIComponent(file.fileName);

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `${dispositionType}; filename="${file.fileName.replace(/"/g, "")}"; filename*=UTF-8''${encodedName}`,
        "Content-Length": String(file.buffer.byteLength),
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load specification file." },
      { status: 500 }
    );
  }
}
