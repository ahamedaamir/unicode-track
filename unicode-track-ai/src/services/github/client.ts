import dns from "dns";
import { GitHubBranch, GitHubCommit } from "@/types/project";
import { RepositoryFileNode } from "./repositories";

try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // ignore in non-Node runtimes
}

export interface ParsedRepoInfo {
  owner: string;
  repo: string;
  normalizedUrl: string;
}

export interface GitHubRepoDetails {
  name: string;
  fullName: string;
  owner: string;
  ownerAvatar?: string;
  description: string;
  defaultBranch: string;
  starsCount: number;
  forksCount: number;
  openIssuesCount: number;
  watchersCount?: number;
  language?: string;
  size?: number;
  updatedAt: string;
  createdAt?: string;
  htmlUrl: string;
  isLive: boolean;
}

export interface GitHubContributor {
  login: string;
  name?: string;
  avatarUrl: string;
  htmlUrl: string;
  contributions: number;
}

export interface GitHubPullRequest {
  id: string | number;
  number: number;
  title: string;
  status: "open" | "closed" | "merged";
  description: string;
  author: string;
  authorAvatar?: string;
  sourceBranch: string;
  targetBranch: string;
  createdAt: string;
  updatedAt: string;
  mergedAt?: string | null;
  closedAt?: string | null;
  reviewStatus: "approved" | "changes_requested" | "pending";
  reviewComments?: string;
  additions: number;
  deletions: number;
  htmlUrl: string;
}

export interface GitHubActivityEvent {
  id: string;
  user: string;
  userAvatar?: string;
  role?: string;
  action: string;
  target: string;
  time: string;
  timestamp: string;
  icon: "commit" | "pr" | "review" | "repo";
  detail: string;
}

export interface FullGitHubRepositoryData {
  repository: GitHubRepoDetails;
  branches: GitHubBranch[];
  commits: GitHubCommit[];
  contributors: GitHubContributor[];
  pullRequests: GitHubPullRequest[];
  files: RepositoryFileNode[];
  activity: GitHubActivityEvent[];
  totalCommits: number;
  isLive: boolean;
}

/**
 * Parses any GitHub URL or string into { owner, repo, normalizedUrl }
 */
export function parseGitHubUrl(input: string): ParsedRepoInfo | null {
  if (!input || typeof input !== "string") return null;

  const trimmed = input.trim().replace(/\.git$/i, "").replace(/\/+$/, "");

  // Match: https://github.com/owner/repo or http://github.com/owner/repo or github.com/owner/repo
  const webMatch = trimmed.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_.-]+)/i);
  if (webMatch) {
    const owner = webMatch[1];
    const repo = webMatch[2];
    return {
      owner,
      repo,
      normalizedUrl: `https://github.com/${owner}/${repo}`,
    };
  }

  // Match: owner/repo
  const shortMatch = trimmed.match(/^([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_.-]+)$/);
  if (shortMatch) {
    const owner = shortMatch[1];
    const repo = shortMatch[2];
    return {
      owner,
      repo,
      normalizedUrl: `https://github.com/${owner}/${repo}`,
    };
  }

  return null;
}

/**
 * Returns authorization headers for GitHub API if GITHUB_TOKEN is available
 */
export function getGitHubHeaders(): HeadersInit {
  const token = process.env.GITHUB_TOKEN || process.env.GITHUB_ACCESS_TOKEN;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "UniCodeTrack-AI-Academic-Hub",
  };
  if (token && !token.includes("placeholder") && !token.startsWith("your-")) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

/**
 * Fetches real repository metadata from GitHub API
 */
export async function fetchGitHubRepoDetails(owner: string, repo: string): Promise<GitHubRepoDetails> {
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: getGitHubHeaders(),
      cache: "no-store",
    });

    if (response.ok) {
      const data = await response.json();
      return {
        name: data.name,
        fullName: data.full_name,
        owner: data.owner?.login || owner,
        ownerAvatar: data.owner?.avatar_url,
        description: data.description || "GitHub repository linked by student group.",
        defaultBranch: data.default_branch || "main",
        starsCount: data.stargazers_count || 0,
        forksCount: data.forks_count || 0,
        openIssuesCount: data.open_issues_count || 0,
        watchersCount: data.subscribers_count || data.watchers_count || 0,
        language: data.language || "Code",
        size: data.size || 0,
        updatedAt: data.updated_at || new Date().toISOString(),
        createdAt: data.created_at || new Date().toISOString(),
        htmlUrl: data.html_url || `https://github.com/${owner}/${repo}`,
        isLive: true,
      };
    }
  } catch (err) {
    console.warn(`GitHub API repo details call failed for ${owner}/${repo}:`, err);
  }

  return {
    name: repo,
    fullName: `${owner}/${repo}`,
    owner,
    description: "GitHub repository linked by student group.",
    defaultBranch: "main",
    starsCount: 0,
    forksCount: 0,
    openIssuesCount: 0,
    updatedAt: new Date().toISOString(),
    htmlUrl: `https://github.com/${owner}/${repo}`,
    isLive: false,
  };
}

/**
 * Fetches real recent commit history from GitHub API
 */
export async function fetchGitHubCommits(
  owner: string,
  repo: string,
  branch?: string,
  perPage = 30
): Promise<GitHubCommit[]> {
  try {
    const branchParam = branch ? `&sha=${encodeURIComponent(branch)}` : "";
    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/commits?per_page=${perPage}${branchParam}`,
      {
        headers: getGitHubHeaders(),
        cache: "no-store",
      }
    );

    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data)) {
        return data.map((c: any) => {
          const authorName = c.commit?.author?.name || c.author?.login || "Contributor";
          const message = c.commit?.message || "Commit update";
          const firstLine = message.split("\n")[0].trim();
          return {
            hash: c.sha,
            shortHash: c.sha ? c.sha.slice(0, 7) : "commit",
            message: firstLine || "Update code",
            author: authorName,
            authorEmail: c.commit?.author?.email,
            authorAvatar: c.author?.avatar_url,
            date: c.commit?.author?.date || c.commit?.committer?.date || new Date().toISOString(),
            branch: branch || "main",
          };
        });
      }
    }
  } catch (err) {
    console.warn(`GitHub commits API failed for ${owner}/${repo}:`, err);
  }

  return [];
}

/**
 * Fetches real repository branches from GitHub API
 */
export async function fetchGitHubBranches(
  owner: string,
  repo: string,
  defaultBranch = "main"
): Promise<GitHubBranch[]> {
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/branches?per_page=30`, {
      headers: getGitHubHeaders(),
      cache: "no-store",
    });

    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data) && data.length > 0) {
        // Query commit counts for branches in parallel
        const branchList = await Promise.all(
          data.slice(0, 25).map(async (b: any) => {
            const isDef = b.name === defaultBranch || (!defaultBranch && (b.name === "main" || b.name === "master"));
            let commitCount = 1;
            try {
              const cRes = await fetch(
                `https://api.github.com/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(b.name)}&per_page=1`,
                { headers: getGitHubHeaders(), cache: "no-store" }
              );
              const link = cRes.headers.get("link") || "";
              const match = link.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/);
              if (match) {
                commitCount = parseInt(match[1], 10) || 1;
              } else if (cRes.ok) {
                const cJson = await cRes.json();
                commitCount = Array.isArray(cJson) ? cJson.length : 1;
              }
            } catch {
              commitCount = 1;
            }

            return {
              name: b.name,
              isDefault: isDef,
              latestCommitHash: b.commit?.sha?.slice(0, 7) || "HEAD",
              latestCommitMessage: `Branch ${b.name} active HEAD`,
              updatedAt: "Active",
              commitCount,
            };
          })
        );
        return branchList;
      }
    }
  } catch (err) {
    console.warn(`GitHub branches API failed for ${owner}/${repo}:`, err);
  }

  // Never invent branch activity. An empty result means GitHub could not
  // verify the repository (or the caller does not have access to it).
  return [];
}

/**
 * Fetches real repository contributors and their commit volume from GitHub API
 */
export async function fetchGitHubContributors(
  owner: string,
  repo: string
): Promise<GitHubContributor[]> {
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/contributors?per_page=30`, {
      headers: getGitHubHeaders(),
      cache: "no-store",
    });

    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data)) {
        return data.map((c: any) => ({
          login: c.login,
          name: c.name || c.login,
          avatarUrl: c.avatar_url || `https://github.com/${c.login}.png`,
          htmlUrl: c.html_url || `https://github.com/${c.login}`,
          contributions: c.contributions || 0,
        }));
      }
    }
  } catch (err) {
    console.warn(`GitHub contributors API failed for ${owner}/${repo}:`, err);
  }

  return [];
}

/**
 * Fetches real repository pull requests from GitHub API
 */
export async function fetchGitHubPullRequests(
  owner: string,
  repo: string
): Promise<GitHubPullRequest[]> {
  try {
    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/pulls?state=all&per_page=30`,
      {
        headers: getGitHubHeaders(),
        cache: "no-store",
      }
    );

    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data)) {
        return data.map((pr: any) => {
          let status: "open" | "closed" | "merged" = "open";
          if (pr.merged_at) status = "merged";
          else if (pr.state === "closed") status = "closed";

          let reviewStatus: "approved" | "changes_requested" | "pending" = "pending";
          if (pr.merged_at) reviewStatus = "approved";

          return {
            id: pr.id,
            number: pr.number,
            title: pr.title,
            status,
            description: pr.body ? pr.body.slice(0, 200) : "No description provided.",
            author: pr.user?.login || "Contributor",
            authorAvatar: pr.user?.avatar_url,
            sourceBranch: pr.head?.ref || "feature",
            targetBranch: pr.base?.ref || "main",
            createdAt: pr.created_at,
            updatedAt: pr.updated_at,
            mergedAt: pr.merged_at,
            closedAt: pr.closed_at,
            reviewStatus,
            reviewComments: pr.comments ? `${pr.comments} comments on pull request` : undefined,
            additions: pr.additions || 0,
            deletions: pr.deletions || 0,
            htmlUrl: pr.html_url,
          };
        });
      }
    }
  } catch (err) {
    console.warn(`GitHub pull requests API failed for ${owner}/${repo}:`, err);
  }

  return [];
}

/**
 * Fetches real recursive file tree from GitHub API and builds nested RepositoryFileNode tree
 */
export async function fetchGitHubTree(
  owner: string,
  repo: string,
  branch = "main"
): Promise<RepositoryFileNode[]> {
  try {
    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      {
        headers: getGitHubHeaders(),
        cache: "no-store",
      }
    );

    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data.tree)) {
        const ignoredPrefixes = [
          ".git/",
          "node_modules/",
          ".next/",
          "dist/",
          "build/",
          "out/",
          ".turbo/",
          "coverage/",
          ".vscode/",
          ".idea/",
        ];

        const filtered = data.tree.filter((item: any) => {
          const p = item.path;
          return !ignoredPrefixes.some((ig) => p.startsWith(ig) || p.includes("/" + ig));
        });

        return buildTreeFromFlatList(filtered);
      }
    }
  } catch (err) {
    console.warn(`GitHub recursive tree API failed for ${owner}/${repo}:`, err);
  }

  // Fallback: try top-level contents
  try {
    const topRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents?ref=${branch}`, {
      headers: getGitHubHeaders(),
      next: { revalidate: 30 },
    });
    if (topRes.ok) {
      const topData = await topRes.json();
      if (Array.isArray(topData)) {
        return topData.map((f: any) => ({
          path: f.path,
          name: f.name,
          type: f.type === "dir" ? ("dir" as const) : ("file" as const),
          size: f.size || 0,
          language: f.name.includes(".") ? f.name.split(".").pop() : "",
          children: f.type === "dir" ? [] : undefined,
        }));
      }
    }
  } catch { }

  return [];
}

/**
 * Helper to construct nested tree from flat list of GitHub git tree items
 */
function buildTreeFromFlatList(items: any[]): RepositoryFileNode[] {
  const root: RepositoryFileNode[] = [];
  const map = new Map<string, RepositoryFileNode>();

  // Sort paths so parents are created or handled cleanly
  items.sort((a, b) => a.path.localeCompare(b.path));

  for (const item of items) {
    const parts = item.path.split("/");
    const name = parts[parts.length - 1];
    const isDir = item.type === "tree";
    const ext = name.includes(".") ? name.split(".").pop()?.toLowerCase() || "" : "";

    const node: RepositoryFileNode = {
      path: item.path,
      name,
      type: isDir ? "dir" : "file",
      size: item.size || 0,
      language: ext,
      children: isDir ? [] : undefined,
    };

    map.set(item.path, node);

    if (parts.length === 1) {
      root.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join("/");
      const parentNode = map.get(parentPath);
      if (parentNode && parentNode.children) {
        parentNode.children.push(node);
      } else {
        root.push(node);
      }
    }
  }

  function sortNodes(nodes: RepositoryFileNode[]) {
    nodes.sort((a, b) => {
      if (a.type === "dir" && b.type !== "dir") return -1;
      if (a.type !== "dir" && b.type === "dir") return 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.children) sortNodes(n.children);
    }
  }

  sortNodes(root);
  return root;
}

/**
 * Fetches real raw file content from GitHub repository
 */
export async function fetchGitHubFileContent(
  owner: string,
  repo: string,
  filePath: string,
  branch = "main"
): Promise<{ content: string; size: number; language: string } | null> {
  try {
    const cleanPath = filePath.replace(/^\/+/, "");
    const headers = {
      ...getGitHubHeaders(),
      Accept: "application/vnd.github.v3.raw",
    };

    const response = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/contents/${cleanPath}?ref=${encodeURIComponent(branch)}`,
      {
        headers,
        cache: "no-store",
      }
    );

    if (response.ok) {
      const text = await response.text();
      const ext = cleanPath.includes(".") ? cleanPath.split(".").pop()?.toLowerCase() || "" : "";
      return {
        content: text,
        size: text.length,
        language: ext,
      };
    }
  } catch (err) {
    console.warn(`GitHub file content fetch failed for ${owner}/${repo}/${filePath}:`, err);
  }

  return null;
}

/**
 * Builds chronological real activity stream from commits and pull requests
 */
export function buildRealActivityEvents(
  commits: GitHubCommit[],
  pullRequests: GitHubPullRequest[] = [],
  repoUrl = ""
): GitHubActivityEvent[] {
  const events: GitHubActivityEvent[] = [];

  commits.slice(0, 15).forEach((c, idx) => {
    events.push({
      id: `act-commit-${c.hash || idx}`,
      user: c.author || "Contributor",
      userAvatar: c.authorAvatar,
      action: "pushed commit",
      target: c.shortHash || "commit",
      time: formatRelativeTime(c.date),
      timestamp: c.date,
      icon: "commit",
      detail: c.message,
    });
  });

  pullRequests.slice(0, 10).forEach((pr, idx) => {
    events.push({
      id: `act-pr-${pr.number || idx}`,
      user: pr.author || "Contributor",
      userAvatar: pr.authorAvatar,
      action: pr.status === "merged" ? "merged pull request" : pr.status === "closed" ? "closed pull request" : "opened pull request",
      target: `#${pr.number}: ${pr.title}`,
      time: formatRelativeTime(pr.updatedAt || pr.createdAt),
      timestamp: pr.updatedAt || pr.createdAt,
      icon: "pr",
      detail: `Branch ${pr.sourceBranch} → ${pr.targetBranch} (${pr.additions > 0 ? `+${pr.additions}` : ""} ${pr.deletions > 0 ? `-${pr.deletions}` : ""})`,
    });
  });

  if (repoUrl && events.length > 0) {
    events.push({
      id: "act-repo-init",
      user: "Student Team",
      action: "connected official GitHub repository",
      target: repoUrl.replace(/^https?:\/\/github\.com\//, ""),
      time: "Connected",
      timestamp: new Date().toISOString(),
      icon: "repo",
      detail: "Live telemetry and real-time GitHub sync established.",
    });
  }

  // Sort by timestamp descending
  events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return events;
}

function formatRelativeTime(isoDate: string): string {
  try {
    const diffMs = Date.now() - new Date(isoDate).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    return new Date(isoDate).toLocaleDateString();
  } catch {
    return "Recent";
  }
}

/**
 * Fetches all real repository telemetry and data points in a single high-performance pipeline
 */
export async function fetchFullGitHubRepository(
  owner: string,
  repo: string,
  branch?: string
): Promise<FullGitHubRepositoryData> {
  const details = await fetchGitHubRepoDetails(owner, repo);
  const activeBranch = branch || details.defaultBranch || "main";

  const [branches, commits, contributors, pullRequests, files] = await Promise.all([
    fetchGitHubBranches(owner, repo, details.defaultBranch),
    fetchGitHubCommits(owner, repo, activeBranch, 35),
    fetchGitHubContributors(owner, repo),
    fetchGitHubPullRequests(owner, repo),
    fetchGitHubTree(owner, repo, activeBranch),
  ]);

  const activity = buildRealActivityEvents(commits, pullRequests, details.htmlUrl);

  const totalCommits = contributors.reduce((sum, c) => sum + c.contributions, 0) || commits.length;

  return {
    repository: details,
    branches,
    commits,
    contributors,
    pullRequests,
    files,
    activity,
    totalCommits,
    isLive: details.isLive,
  };
}

/**
 * Returns demo commit history for C programming projects (Kept only for fallback backwards-compatibility)
 */
export function getDemoCProjectCommits(branch = "main"): GitHubCommit[] {
  return [];
}
