import { NextRequest, NextResponse } from "next/server";
import { 
  parseGitHubUrl, 
  fetchFullGitHubRepository 
} from "@/services/github/client";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { repoUrl, branch } = body;

    if (!repoUrl) {
      return NextResponse.json(
        { error: "Repository URL is required for synchronization." },
        { status: 400 }
      );
    }

    const parsed = parseGitHubUrl(repoUrl);
    if (!parsed) {
      return NextResponse.json(
        { error: "Invalid GitHub repository URL." },
        { status: 400 }
      );
    }

    const fullData = await fetchFullGitHubRepository(parsed.owner, parsed.repo, branch);

    return NextResponse.json({
      success: true,
      syncedAt: new Date().toISOString(),
      repository: {
        repoUrl: parsed.normalizedUrl,
        repoName: fullData.repository.name,
        repoOwner: fullData.repository.owner,
        defaultBranch: fullData.repository.defaultBranch,
        starsCount: fullData.repository.starsCount,
        forksCount: fullData.repository.forksCount,
        openIssuesCount: fullData.repository.openIssuesCount,
        isLive: fullData.isLive,
      },
      branches: fullData.branches,
      commits: fullData.commits,
      contributors: fullData.contributors,
      pullRequests: fullData.pullRequests,
      files: fullData.files,
      activity: fullData.activity,
      totalCommits: fullData.totalCommits,
    });
  } catch (error: any) {
    console.error("GitHub sync error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to synchronize GitHub repository." },
      { status: 500 }
    );
  }
}
