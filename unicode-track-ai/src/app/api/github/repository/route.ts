import { NextRequest, NextResponse } from "next/server";
import {
  parseGitHubUrl,
  fetchFullGitHubRepository,
  fetchGitHubFileContent,
} from "@/services/github/client";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const repoUrl = searchParams.get("repoUrl");
    const branch = searchParams.get("branch") || undefined;
    const filePath = searchParams.get("path") || undefined;

    if (!repoUrl) {
      return NextResponse.json(
        { success: false, error: "Missing required 'repoUrl' query parameter." },
        { status: 400 }
      );
    }

    const parsed = parseGitHubUrl(repoUrl);
    if (!parsed) {
      return NextResponse.json(
        { success: false, error: "Invalid GitHub repository URL format." },
        { status: 400 }
      );
    }

    // If specific file path requested, fetch its raw content
    if (filePath) {
      const fileData = await fetchGitHubFileContent(
        parsed.owner,
        parsed.repo,
        filePath,
        branch || "main"
      );

      if (!fileData) {
        return NextResponse.json(
          { success: false, error: `File not found at path: ${filePath}` },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        path: filePath,
        content: fileData.content,
        size: fileData.size,
        language: fileData.language,
      });
    }

    // Otherwise fetch full repository telemetry and metadata
    const fullData = await fetchFullGitHubRepository(parsed.owner, parsed.repo, branch);

    return NextResponse.json({
      success: true,
      data: fullData,
    });
  } catch (error: any) {
    console.error("GitHub repository API error:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to fetch GitHub repository data." },
      { status: 500 }
    );
  }
}
