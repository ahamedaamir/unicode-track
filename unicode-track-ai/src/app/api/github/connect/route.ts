import { NextRequest, NextResponse } from "next/server";
import { 
  parseGitHubUrl, 
  fetchFullGitHubRepository 
} from "@/services/github/client";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { repoUrl } = body;

    if (!repoUrl || typeof repoUrl !== "string") {
      return NextResponse.json(
        { error: "A valid GitHub repository URL is required." },
        { status: 400 }
      );
    }

    const parsed = parseGitHubUrl(repoUrl);
    if (!parsed) {
      return NextResponse.json(
        { error: "Invalid GitHub repository URL format. Please use 'https://github.com/owner/repository'." },
        { status: 400 }
      );
    }

    const fullData = await fetchFullGitHubRepository(parsed.owner, parsed.repo);

    return NextResponse.json({
      success: true,
      repository: {
        repoUrl: parsed.normalizedUrl,
        repoName: fullData.repository.name,
        repoOwner: fullData.repository.owner,
        defaultBranch: fullData.repository.defaultBranch,
        starsCount: fullData.repository.starsCount,
        forksCount: fullData.repository.forksCount,
        openIssuesCount: fullData.repository.openIssuesCount,
        lastSyncAt: new Date().toISOString(),
        isLive: fullData.isLive,
      },
      branches: fullData.branches,
      commits: fullData.commits,
      contributors: fullData.contributors,
      pullRequests: fullData.pullRequests,
      files: fullData.files,
      totalCommits: fullData.totalCommits,
    });
  } catch (error: any) {
    console.error("GitHub connect error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to connect to GitHub repository." },
      { status: 500 }
    );
  }
}
