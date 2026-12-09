import { NextRequest, NextResponse } from "next/server";
import { evaluateProjectCodeWithGemini, CodeReviewInput } from "@/services/ai/code-review";
import { fetchFullGitHubRepository, fetchGitHubFileContent, parseGitHubUrl } from "@/services/github/client";
import { RepositoryFileNode } from "@/services/github/repositories";

const SOURCE_FILE = /\.(?:c|cc|cpp|cxx|h|hpp|java|kt|py|js|jsx|ts|tsx|go|rs|php|rb|cs|sql|prisma|html|css|scss|md)$/i;
const EXCLUDED_PATH = /(?:^|\/)(?:node_modules|\.next|dist|build|out|target|\.git|coverage|__pycache__|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)(?:\/|$)|\.min\./i;

function flattenFiles(nodes: RepositoryFileNode[]): RepositoryFileNode[] {
  return nodes.flatMap((node) => (node.type === "file" ? [node] : flattenFiles(node.children || [])));
}

function filePriority(filePath: string): number {
  const lower = filePath.toLowerCase();
  if (/\.sql$|schema\.prisma$/i.test(lower)) return 100;
  if (/\/?(?:main|app|index|server|program)\./i.test(lower)) return 90;
  if (/\.(?:java|py|c|cpp|cc|ts|tsx|js|jsx|go|rs|php|rb|cs)$/i.test(lower)) return 75;
  if (/readme\.md$/i.test(lower)) return 60;
  if (/\.(?:html|css|scss|md)$/i.test(lower)) return 25;
  return 10;
}

/**
 * Server-side API Route for Gemini AI Code Review
 * POST /api/ai/review-code
 */
export async function POST(req: NextRequest) {
  try {
    const body: CodeReviewInput = await req.json();

    if (!body.projectId || !body.groupId || !body.rubric) {
      return NextResponse.json(
        { error: "Missing required parameters: projectId, groupId, and rubric are required." },
        { status: 400 }
      );
    }

    if (!body.rubric.criteria || body.rubric.criteria.length === 0) {
      return NextResponse.json(
        { error: "The provided evaluation rubric contains no criteria. Please configure a valid rubric first." },
        { status: 400 }
      );
    }

    const parsedRepo = parseGitHubUrl(body.repoUrl || "");
    if (!parsedRepo) {
      return NextResponse.json({ error: "A valid linked GitHub repository is required for AI evaluation." }, { status: 400 });
    }

    // Fetch the evaluation evidence on the server. Client-provided source code
    // is intentionally ignored so marks are grounded in the linked repository.
    const repositoryData = await fetchFullGitHubRepository(parsedRepo.owner, parsedRepo.repo);
    if (!repositoryData.isLive) {
      return NextResponse.json(
        { error: "GitHub could not verify this repository. Check that its URL is public or that GITHUB_TOKEN has access." },
        { status: 422 }
      );
    }

    const sourceNodes = flattenFiles(repositoryData.files)
      .filter((file) => SOURCE_FILE.test(file.path) && !EXCLUDED_PATH.test(file.path))
      .sort((a, b) => filePriority(b.path) - filePriority(a.path))
      .slice(0, 28);

    const hydratedFiles = (
      await Promise.all(
        sourceNodes.map(async (file): Promise<RepositoryFileNode | null> => {
          const content = await fetchGitHubFileContent(
            parsedRepo.owner,
            parsedRepo.repo,
            file.path,
            repositoryData.repository.defaultBranch
          );
          return content
            ? { ...file, content: content.content, size: content.size, language: content.language }
            : null;
        })
      )
    ).filter((file): file is RepositoryFileNode => file !== null);

    if (hydratedFiles.length === 0) {
      return NextResponse.json({ error: "No readable source files were found in the linked GitHub repository." }, { status: 422 });
    }

    const evaluation = await evaluateProjectCodeWithGemini({
      ...body,
      repoUrl: repositoryData.repository.htmlUrl,
      commitSha: repositoryData.commits[0]?.hash || "HEAD",
      files: hydratedFiles,
      commits: repositoryData.commits,
      branches: repositoryData.branches,
    });

    return NextResponse.json({
      success: true,
      evaluation,
    });
  } catch (error: any) {
    console.error("Error in /api/ai/review-code:", error);
    return NextResponse.json(
      {
        error: error.message || "Failed to complete AI code review.",
      },
      { status: 500 }
    );
  }
}
