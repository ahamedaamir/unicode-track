import { NextRequest, NextResponse } from "next/server";
import { prefetchGitHubRepoToCache } from "@/lib/github/archive";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { repoUrl, branch, commitSha } = body || {};

    if (!repoUrl || typeof repoUrl !== "string") {
      return NextResponse.json({ success: false, error: "repoUrl is required" }, { status: 400 });
    }

    await prefetchGitHubRepoToCache(repoUrl, branch, commitSha);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Prefetch failed" },
      { status: 500 }
    );
  }
}
