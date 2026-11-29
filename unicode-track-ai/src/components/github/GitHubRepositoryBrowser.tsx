"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Folder,
  FileText,
  FileCode2,
  Code2,
  GitBranch,
  GitCommit,
  ExternalLink,
  Copy,
  Check,
  ChevronRight,
  RefreshCw,
  ArrowLeft,
  BookOpen,
  File,
  Eye,
} from "lucide-react";
import { RepositoryFileNode } from "@/services/github/repositories";

interface GitHubRepositoryBrowserProps {
  repoUrl: string;
  defaultBranch?: string;
  initialData?: any;
}

export function GitHubRepositoryBrowser({
  repoUrl,
  defaultBranch = "main",
  initialData,
}: GitHubRepositoryBrowserProps) {
  const cleanRepoUrl = (repoUrl || "").trim().replace(/\.git$/, "");
  const repoName = cleanRepoUrl.split("/").pop() || "repository";

  // Branch & Navigation State
  const [activeBranch, setActiveBranch] = useState<string>(
    initialData?.repository?.defaultBranch || defaultBranch || "main"
  );
  const [currentPath, setCurrentPath] = useState<string>(""); // "" = root
  const [activeFile, setActiveFile] = useState<RepositoryFileNode | null>(null);

  // Repository Data & File Content
  const [repoData, setRepoData] = useState<any>(initialData || null);
  const [isLoadingRepo, setIsLoadingRepo] = useState(false);
  const [fileContentCache, setFileContentCache] = useState<Record<string, string>>({});
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [readmeContent, setReadmeContent] = useState<string | null>(null);

  // Sync repoData when initialData changes
  useEffect(() => {
    if (initialData) {
      setRepoData(initialData);
      if (initialData?.repository?.defaultBranch) {
        setActiveBranch(initialData.repository.defaultBranch);
      }
    }
  }, [initialData]);

  // Fetch repository telemetry & tree for active branch
  const fetchBranchData = useCallback(async (branch: string) => {
    if (!cleanRepoUrl) return;
    setIsLoadingRepo(true);
    try {
      const res = await fetch(
        `/api/github/repository?repoUrl=${encodeURIComponent(cleanRepoUrl)}&branch=${encodeURIComponent(branch)}`
      );
      const json = await res.json();
      if (json.success && json.data) {
        setRepoData(json.data);
      }
    } catch (err) {
      console.warn("Failed to fetch branch data:", err);
    } finally {
      setIsLoadingRepo(false);
    }
  }, [cleanRepoUrl]);

  // Switch branch
  const handleBranchChange = (newBranch: string) => {
    setActiveBranch(newBranch);
    setCurrentPath("");
    setActiveFile(null);
    fetchBranchData(newBranch);
  };

  // Fetch individual file content on demand
  const loadFileContent = useCallback(
    async (filePath: string) => {
      if (!cleanRepoUrl || !filePath) return;
      if (fileContentCache[filePath]) return;

      setIsLoadingFile(true);
      try {
        const res = await fetch(
          `/api/github/repository?repoUrl=${encodeURIComponent(cleanRepoUrl)}&path=${encodeURIComponent(
            filePath
          )}&branch=${encodeURIComponent(activeBranch)}`
        );
        const json = await res.json();
        if (json.success && typeof json.content === "string") {
          setFileContentCache((prev) => ({ ...prev, [filePath]: json.content }));
        }
      } catch (err) {
        console.warn("Failed to load file content:", err);
      } finally {
        setIsLoadingFile(false);
      }
    },
    [cleanRepoUrl, activeBranch, fileContentCache]
  );

  // Automatically fetch README.md when viewing root
  useEffect(() => {
    if (!repoData?.files) return;

    const findReadme = (nodes: RepositoryFileNode[]): RepositoryFileNode | null => {
      for (const n of nodes) {
        if (n.type === "file" && n.name.toLowerCase() === "readme.md") return n;
        if (n.children) {
          const found = findReadme(n.children);
          if (found) return found;
        }
      }
      return null;
    };

    const readmeNode = findReadme(repoData.files);
    if (readmeNode && !readmeContent) {
      fetch(
        `/api/github/repository?repoUrl=${encodeURIComponent(cleanRepoUrl)}&path=${encodeURIComponent(
          readmeNode.path
        )}&branch=${encodeURIComponent(activeBranch)}`
      )
        .then((r) => r.json())
        .then((json) => {
          if (json.success && typeof json.content === "string") {
            setReadmeContent(json.content);
            setFileContentCache((prev) => ({ ...prev, [readmeNode.path]: json.content }));
          }
        })
        .catch(() => {});
    }
  }, [repoData, cleanRepoUrl, activeBranch, readmeContent]);

  // Handle clicking a file
  const handleOpenFile = (node: RepositoryFileNode) => {
    setActiveFile(node);
    loadFileContent(node.path);
  };

  // Handle clicking a directory
  const handleOpenDir = (dirPath: string) => {
    setCurrentPath(dirPath);
    setActiveFile(null);
  };

  // Handle clicking parent directory
  const handleGoUp = () => {
    if (!currentPath) return;
    const parts = currentPath.split("/");
    parts.pop();
    setCurrentPath(parts.join("/"));
    setActiveFile(null);
  };

  // Copy code handler
  const handleCopyCode = () => {
    if (!activeFile) return;
    const code = fileContentCache[activeFile.path] || "";
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Get current directory's children
  const currentItems = useMemo(() => {
    if (!repoData?.files || !Array.isArray(repoData.files)) return [];

    if (!currentPath) {
      // Root level items
      return [...repoData.files].sort((a, b) => {
        if (a.type === "dir" && b.type !== "dir") return -1;
        if (a.type !== "dir" && b.type === "dir") return 1;
        return a.name.localeCompare(b.name);
      });
    }

    // Find node matching currentPath
    const findNodeByPath = (nodes: RepositoryFileNode[], targetPath: string): RepositoryFileNode | null => {
      for (const n of nodes) {
        if (n.path === targetPath) return n;
        if (n.children) {
          const res = findNodeByPath(n.children, targetPath);
          if (res) return res;
        }
      }
      return null;
    };

    const targetNode = findNodeByPath(repoData.files, currentPath);
    if (!targetNode || !targetNode.children) return [];

    return [...targetNode.children].sort((a, b) => {
      if (a.type === "dir" && b.type !== "dir") return -1;
      if (a.type !== "dir" && b.type === "dir") return 1;
      return a.name.localeCompare(b.name);
    });
  }, [repoData?.files, currentPath]);

  // Helper for file extension icon
  const getFileIcon = (name: string, type: "file" | "dir") => {
    if (type === "dir") return <Folder className="w-4 h-4 text-sky-400 fill-sky-400/20 shrink-0" />;
    const ext = name.split(".").pop()?.toLowerCase();
    switch (ext) {
      case "c":
      case "h":
      case "cpp":
      case "java":
      case "py":
      case "js":
      case "ts":
      case "tsx":
      case "jsx":
      case "html":
      case "css":
        return <FileCode2 className="w-4 h-4 text-emerald-400 shrink-0" />;
      case "md":
      case "txt":
      case "pdf":
      case "doc":
        return <FileText className="w-4 h-4 text-amber-400 shrink-0" />;
      default:
        return <File className="w-4 h-4 text-muted-foreground shrink-0" />;
    }
  };

  const branches = repoData?.branches || [];
  const latestCommit = repoData?.commits?.[0];
  const activeFileContent = activeFile ? fileContentCache[activeFile.path] || "" : "";
  const linesCount = activeFileContent ? activeFileContent.split("\n").length : 0;

  return (
    <div className="space-y-4">
      {/* 1. GitHub Header Bar: Branch selector, Breadcrumb, and Latest Commit Bar */}
      <div className="bg-[#0D1117] border border-[#30363D] rounded-t-xl overflow-hidden shadow-sm">
        {/* Top Controls Bar */}
        <div className="p-3.5 bg-[#161B22] border-b border-[#30363D] flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Branch Selector & Breadcrumb */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Branch Switcher Dropdown */}
            <div className="relative inline-flex items-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#21262D] hover:bg-[#30363D] text-[#C9D1D9] border border-[#30363D] font-mono text-xs font-semibold transition-colors cursor-pointer">
                <GitBranch className="w-3.5 h-3.5 text-teal-400" />
                <select
                  value={activeBranch}
                  onChange={(e) => handleBranchChange(e.target.value)}
                  className="bg-transparent text-[#C9D1D9] font-mono text-xs font-semibold cursor-pointer focus:outline-hidden"
                >
                  {branches.length > 0 ? (
                    branches.map((b: any) => (
                      <option key={b.name} value={b.name} className="bg-[#161B22] text-[#C9D1D9]">
                        {b.name} {b.isDefault ? "(default)" : ""}
                      </option>
                    ))
                  ) : (
                    <option value={activeBranch} className="bg-[#161B22] text-[#C9D1D9]">
                      {activeBranch}
                    </option>
                  )}
                </select>
              </span>
            </div>

            {/* Path Breadcrumbs */}
            <div className="flex items-center gap-1 text-xs font-mono text-[#8B949E]">
              <button
                type="button"
                onClick={() => {
                  setCurrentPath("");
                  setActiveFile(null);
                }}
                className={`font-semibold hover:text-teal-400 transition-colors ${
                  !currentPath && !activeFile ? "text-[#58A6FF]" : "text-[#C9D1D9]"
                }`}
              >
                {repoName}
              </button>

              {currentPath &&
                currentPath.split("/").map((part, index, arr) => {
                  const subPath = arr.slice(0, index + 1).join("/");
                  const isLast = index === arr.length - 1 && !activeFile;
                  return (
                    <React.Fragment key={subPath}>
                      <span>/</span>
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentPath(subPath);
                          setActiveFile(null);
                        }}
                        className={`hover:text-teal-400 transition-colors ${
                          isLast ? "text-[#58A6FF] font-semibold" : "text-[#C9D1D9]"
                        }`}
                      >
                        {part}
                      </button>
                    </React.Fragment>
                  );
                })}

              {activeFile && (
                <>
                  <span>/</span>
                  <span className="text-[#58A6FF] font-semibold truncate max-w-xs">{activeFile.name}</span>
                </>
              )}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2">
            {isLoadingRepo && (
              <span className="text-[11px] text-teal-400 font-mono flex items-center gap-1.5 mr-2">
                <RefreshCw className="w-3 h-3 animate-spin" />
                Fetching...
              </span>
            )}
            <a
              href={`${cleanRepoUrl}/tree/${encodeURIComponent(activeBranch)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#21262D] hover:bg-[#30363D] text-[#C9D1D9] hover:text-white rounded-lg text-xs font-mono border border-[#30363D] transition-colors"
            >
              <span>View on GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Latest Commit Bar (Just like GitHub) */}
        {latestCommit && (
          <div className="px-4 py-2.5 bg-[#161B22]/80 border-b border-[#30363D] flex flex-wrap items-center justify-between gap-2 text-xs text-[#8B949E] font-mono">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-5 h-5 rounded-full bg-teal-600/30 border border-teal-500/40 text-teal-300 font-bold flex items-center justify-center text-[10px] shrink-0">
                {latestCommit.author ? latestCommit.author[0].toUpperCase() : "G"}
              </div>
              <strong className="text-[#C9D1D9] font-medium truncate">{latestCommit.author}</strong>
              <span className="truncate text-[#8B949E]">{latestCommit.message}</span>
            </div>

            <div className="flex items-center gap-3 shrink-0 text-[11px]">
              <a
                href={`${cleanRepoUrl}/commit/${latestCommit.hash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#58A6FF] hover:underline font-mono"
              >
                {latestCommit.shortHash}
              </a>
              <span>{new Date(latestCommit.date).toLocaleDateString()}</span>
              <span className="flex items-center gap-1 text-[#8B949E]">
                <GitCommit className="w-3.5 h-3.5 text-teal-400" />
                <strong className="text-[#C9D1D9]">{repoData?.totalCommits || 0}</strong> commits
              </span>
            </div>
          </div>
        )}

        {/* 2. File Explorer Table (GitHub style) OR Blob Code Viewer */}
        {activeFile ? (
          /* GitHub Blob Code Viewer */
          <div className="bg-[#0D1117] text-[#C9D1D9]">
            {/* Blob Header Bar */}
            <div className="px-4 py-2 bg-[#161B22] border-b border-[#30363D] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveFile(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#21262D] hover:bg-[#30363D] text-[#C9D1D9] rounded-md text-xs font-mono transition-colors mr-2 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Files</span>
                </button>
                <Code2 className="w-4 h-4 text-teal-400 shrink-0" />
                <span className="font-mono font-semibold text-[#C9D1D9]">{activeFile.name}</span>
                <span className="text-[10px] text-[#8B949E] font-mono bg-[#21262D] px-2 py-0.5 rounded border border-[#30363D]">
                  {linesCount} lines • {activeFile.size ? `${(activeFile.size / 1024).toFixed(1)} KB` : `${activeFileContent.length} bytes`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 px-3 py-1 bg-[#21262D] hover:bg-[#30363D] text-[#C9D1D9] rounded-md text-xs font-mono border border-[#30363D] transition-colors cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? "Copied" : "Copy raw"}</span>
                </button>
                <a
                  href={`${cleanRepoUrl}/blob/${encodeURIComponent(activeBranch)}/${activeFile.path}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 text-[#8B949E] hover:text-[#C9D1D9] transition-colors"
                  title="View on GitHub"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Code Body with Line Numbers (GitHub style) */}
            <div className="p-4 overflow-x-auto max-h-[550px] overflow-y-auto font-mono text-xs leading-relaxed">
              {isLoadingFile ? (
                <div className="py-16 text-center text-[#8B949E] flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-teal-400" />
                  <span>Fetching file content from GitHub...</span>
                </div>
              ) : activeFileContent ? (
                <pre className="grid grid-cols-[auto_1fr] gap-4">
                  <code className="text-[#484F58] select-none text-right pr-3 border-r border-[#30363D] font-mono">
                    {activeFileContent.split("\n").map((_, i) => `${i + 1}\n`)}
                  </code>
                  <code className="text-[#C9D1D9] font-mono">{activeFileContent}</code>
                </pre>
              ) : (
                <div className="py-12 text-center text-[#8B949E]">
                  // File content is empty or binary preview is not available in browser.
                </div>
              )}
            </div>
          </div>
        ) : (
          /* GitHub File Table */
          <div className="divide-y divide-[#21262D] text-xs font-mono">
            {/* Go Up Row if in subfolder */}
            {currentPath && (
              <div
                onClick={handleGoUp}
                className="px-4 py-2.5 flex items-center gap-2.5 text-[#58A6FF] hover:bg-[#161B22] cursor-pointer transition-colors"
              >
                <Folder className="w-4 h-4 text-sky-400 fill-sky-400/20" />
                <span className="font-semibold">.. (Parent Directory)</span>
              </div>
            )}

            {currentItems.length === 0 ? (
              <div className="p-10 text-center text-[#8B949E]">
                {isLoadingRepo ? "Fetching repository files from GitHub..." : "No files detected in this folder."}
              </div>
            ) : (
              currentItems.map((item) => (
                <div
                  key={item.path}
                  onClick={() => (item.type === "dir" ? handleOpenDir(item.path) : handleOpenFile(item))}
                  className="px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-[#161B22] cursor-pointer transition-colors group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {getFileIcon(item.name, item.type)}
                    <span
                      className={`truncate ${
                        item.type === "dir"
                          ? "text-[#C9D1D9] font-semibold group-hover:text-[#58A6FF]"
                          : "text-[#C9D1D9] group-hover:text-[#58A6FF]"
                      }`}
                    >
                      {item.name}
                      {item.type === "dir" && "/"}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 text-[#8B949E] text-[11px] shrink-0">
                    <span className="hidden sm:inline-block truncate max-w-xs text-[#8B949E]">
                      {latestCommit?.message || "Active repository file"}
                    </span>
                    <span className="text-[#8B949E]">{latestCommit ? new Date(latestCommit.date).toLocaleDateString() : "Recent"}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* 3. GitHub README.md Preview Section (When at root directory and README exists) */}
      {!activeFile && !currentPath && readmeContent && (
        <div className="bg-[#0D1117] border border-[#30363D] rounded-xl overflow-hidden shadow-sm">
          <div className="px-4 py-3 bg-[#161B22] border-b border-[#30363D] flex items-center gap-2 text-xs font-semibold text-[#C9D1D9]">
            <BookOpen className="w-4 h-4 text-teal-400" />
            <span>README.md</span>
          </div>
          <div className="p-6 text-sm text-[#C9D1D9] leading-relaxed whitespace-pre-wrap font-sans bg-[#0D1117]">
            {readmeContent}
          </div>
        </div>
      )}
    </div>
  );
}
