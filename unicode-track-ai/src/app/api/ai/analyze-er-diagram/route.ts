import { NextRequest, NextResponse } from "next/server";
import { analyzeERDiagramWithGemini, AnalyzeERDiagramInput } from "@/services/ai/er-diagram-analysis";
import { fetchFullGitHubRepository, fetchGitHubFileContent, parseGitHubUrl } from "@/services/github/client";

/**
 * Server-side API Route for Gemini ER Diagram & Database Implementation Analysis
 * POST /api/ai/analyze-er-diagram
 */
export async function POST(req: NextRequest) {
  try {
    const body: AnalyzeERDiagramInput = await req.json();

    if (!body.projectId || !body.groupId || !body.submission) {
      return NextResponse.json(
        {
          error: "Missing required parameters: projectId, groupId, and submission are required.",
        },
        { status: 400 }
      );
    }

    if (!body.submission.fileUrl && !body.submission.fileName) {
      return NextResponse.json(
        {
          error: "The provided submission must contain a valid file name or diagram file URL.",
        },
        { status: 400 }
      );
    }

    const repoUrl = (body as AnalyzeERDiagramInput & { repoUrl?: string }).repoUrl;
    const parsedRepo = parseGitHubUrl(repoUrl || "");
    if (!parsedRepo) {
      return NextResponse.json({ error: "A linked GitHub repository is required for ER comparison." }, { status: 400 });
    }
    const repository = await fetchFullGitHubRepository(parsedRepo.owner, parsedRepo.repo);
    if (!repository.isLive) {
      return NextResponse.json({ error: "GitHub could not verify the linked repository." }, { status: 422 });
    }
    const flatten = (nodes: typeof repository.files): typeof repository.files =>
      nodes.flatMap((node) => node.type === "file" ? [node] : flatten(node.children || []));
    const sqlNodes = flatten(repository.files).filter((file) => /\.sql$/i.test(file.path)).slice(0, 20);
    const repoFiles = (await Promise.all(sqlNodes.map(async (file) => {
      const content = await fetchGitHubFileContent(parsedRepo.owner, parsedRepo.repo, file.path, repository.repository.defaultBranch);
      return content ? { ...file, content: content.content, size: content.size, language: content.language } : null;
    }))).filter((file): file is NonNullable<typeof file> => file !== null);

    // Ignore browser-provided SQL; use only source retrieved from GitHub.
    const analysis = await analyzeERDiagramWithGemini({ ...body, repoFiles });

    return NextResponse.json({
      success: true,
      analysis,
    });
  } catch (error: any) {
    console.error("Error in /api/ai/analyze-er-diagram:", error);
    return NextResponse.json(
      {
        error: error.message || "Failed to analyze ER diagram.",
      },
      { status: 500 }
    );
  }
}

