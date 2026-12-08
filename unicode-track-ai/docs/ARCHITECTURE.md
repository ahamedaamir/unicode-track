# UniCodeTrack AI — System, External Integrations & Gemini AI Architecture

![System and Gemini AI Architecture](./system-ai-architecture.jpg)

## 1. High-Level System & External Integrations

UniCodeTrack AI is a Next.js 16 (`App Router`) academic project management, code review, quiz assessment, and sandboxed execution platform connected to four external/host systems:

```mermaid
flowchart LR
  UI["Next.js Client UI (React 19)"] --> API["Next.js Server API Routes"]

  subgraph External["External Services & Host Runtimes"]
    SUPA["Supabase (PostgreSQL, Auth, Storage, RLS)"]
    GEMINI["Google Gemini AI (@google/genai SDK)"]
    GH["GitHub (REST API, Git/Trees & Blobs, Git HTTPS, Codeload)"]
    DOCKER["Local Docker Desktop (unicodetrack-runner:latest)"]
  end

  API -->|"SSR & Service Role Client"| SUPA
  API -->|"callLiveGemini() Failover Gateway"| GEMINI
  API -->|"IPv4-First + Tree/Blobs + Git/Zip Race + SHA Cache"| GH
  API -->|"CLI / Web / noVNC GUI + MariaDB Containers"| DOCKER
```

### External System Summary

| External System | Integration Layer | Purpose | Key Files |
| :--- | :--- | :--- | :--- |
| **Supabase** | `@supabase/ssr` & `@supabase/supabase-js` | University auth, RBAC, projects, academic groups, evaluations, rubrics, deliverable storage | [`client.ts`](../src/lib/supabase/client.ts), [`server.ts`](../src/lib/supabase/server.ts) |
| **Google Gemini AI** | `@google/genai` via centralized gateway | Code review, quiz grading & PDF scanning, ER diagram vision analysis, group roster extraction, voice assistant, multilingual summaries/translation, entrypoint detection | [`gemini-client.ts`](../src/services/ai/gemini-client.ts) |
| **GitHub** | REST API (`api.github.com`), `git` CLI, `codeload.github.com` | Live telemetry (branches, commits, PRs, contributors, tree) and repo acquisition for sandbox execution | [`client.ts`](../src/services/github/client.ts), [`archive.ts`](../src/lib/github/archive.ts) |
| **Local Docker Desktop** | `docker` CLI (`unicodetrack-runner:latest`) | Isolated multi-language execution (Java/Maven, C/C++, Python, Node/Next.js/Vite) with MariaDB and X11/noVNC GUI streaming | [`docker.ts`](../src/lib/sandbox/docker.ts), [`run/route.ts`](../src/app/api/docker/run/route.ts) |

---

## 2. Gemini AI Gateway, Models & Failover Chain

All Gemini requests are routed server-side through [`callLiveGemini`](../src/services/ai/gemini-client.ts) in [`src/services/ai/gemini-client.ts`](../src/services/ai/gemini-client.ts). API keys are never exposed to the browser.

```mermaid
flowchart TD
  Caller["AI Service / API Route"] --> KeyCheck{"getGeminiApiKey()\nGEMINI_API_KEY / GOOGLE_API_KEY / GOOGLE_GENAI_API_KEY"}
  KeyCheck -->|"Missing or Placeholder"| FallbackOrErr["Domain Fallback or Config Error"]
  KeyCheck -->|"Valid Key"| ModelLoop["Iterate candidateModels\n(override list or ACTIVE_MODELS)"]
  ModelLoop --> Call["ai.models.generateContent()"]
  Call --> Race["withTimeout(promise, timeoutMs)\nDefault: 20,000 ms"]
  Race -->|"Valid response.text"| Return["Return { text, model, response }"]
  Race -->|"Timeout / 404 / Error"| NextModel{"More models\nin chain?"}
  NextModel -->|"Yes"| ModelLoop
  NextModel -->|"No"| Catch["Catch in Service:\nExecute Deterministic Fallback or Fail Closed"]
```

### Default `ACTIVE_MODELS` Failover Order
Defined in [`gemini-client.ts`](../src/services/ai/gemini-client.ts#L31-L40):
1. `gemini-3.5-flash`
2. `gemini-3.5-flash-lite`
3. `gemini-3.1-flash-lite`
4. `gemini-3.6-flash`
5. `gemini-3.7-flash`
6. `gemini-3.8-flash`
7. `gemini-2.5-flash`
8. `gemini-2.0-flash`

### Per-Feature Model Overrides, Configs & Timeouts

| Feature / Endpoint | Service / Route | Models Used | Timeout / Temp | Output Mode |
| :--- | :--- | :--- | :--- | :--- |
| **Project Evaluation** | [`/api/ai/evaluate`](../src/app/api/ai/evaluate/route.ts) | `ACTIVE_MODELS` | `20,000 ms` default | `application/json` |
| **Rubric Code Review** | [`code-review.ts`](../src/services/ai/code-review.ts) | `ACTIVE_MODELS` | `20,000 ms` / `temp: 0.2` | `application/json` |
| **ER Diagram Analysis** | [`er-diagram-analysis.ts`](../src/services/ai/er-diagram-analysis.ts) | `ACTIVE_MODELS` | `20,000 ms` / `temp: 0.2` | `application/json` + Zod |
| **Group Roster Extraction (Text & Vision)** | [`extract-groups.ts`](../src/services/ai/extract-groups.ts) | `ACTIVE_MODELS` | `35,000 ms` / `temp: 0.1` | `application/json` + Zod |
| **Quiz PDF Scanner** | [`/api/ai/scan-quiz-pdf`](../src/app/api/ai/scan-quiz-pdf/route.ts) | `ACTIVE_MODELS` | `30,000 ms` / `temp: 0.1` | `application/json` |
| **Quiz Auto-Grading** | [`/api/ai/evaluate-quiz`](../src/app/api/ai/evaluate-quiz/route.ts) | `ACTIVE_MODELS` | `20,000 ms` default | `application/json` |
| **Multilingual Project Summary** | [`/api/ai/project-summary`](../src/app/api/ai/project-summary/route.ts) | `ACTIVE_MODELS` | `20,000 ms` default | Markdown (`en`, `si`, `ta`) |
| **Document Translation** | [`/api/ai/translate-document`](../src/app/api/ai/translate-document/route.ts) | `ACTIVE_MODELS` | `45,000 ms` (Text & Vision) | Translated Markdown |
| **Code Tutor / Error Diagnosis** | [`code-tutor.ts`](../src/services/ai/code-tutor.ts) | `ACTIVE_MODELS` | `20,000 ms` default | `application/json` + Zod |
| **Similarity & Viva Check** | [`similarity-checker.ts`](../src/services/ai/similarity-checker.ts) | `ACTIVE_MODELS` | `14,000 ms` (pairs) / `16,000 ms` (viva) | `application/json` |
| **Marks Report Narrative** | [`marks-report.ts`](../src/services/ai/marks-report.ts) | `gemini-3.1-flash-lite`, `gemini-3.6-flash`, `gemini-3.5-flash` | `14,000 ms` / `temp: 0.2` / `maxOutputTokens: 2400` | `application/json` |
| **Voice Project Assistant** | [`voice-project-assistant.ts`](../src/services/ai/voice-project-assistant.ts) | Audio: `gemini-3.1-flash-lite`, `gemini-3.6-flash`, `gemini-3.5-flash`<br>Text: `gemini-3.1-flash-lite`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` | `8,500 ms` (audio) / `4,500 ms` (text) / `temp: 0.1` | `application/json` |
| **Docker Entrypoint Detection** | [`detect-entrypoint.ts`](../src/services/ai/detect-entrypoint.ts) | `gemini-3.5-flash-lite`, `gemini-3.5-flash` | `3,500 ms` | `application/json` |
| **Requirements Generator** | [`gemini.ts`](../src/services/ai/gemini.ts) | `ACTIVE_MODELS` | `20,000 ms` default | Structured text |

---

## 3. Safeguards & Security Controls

### AI & Grading Safeguards
1. **Server-Side Evidence Grounding ([`/api/ai/review-code`](../src/app/api/ai/review-code/route.ts))**: Client-supplied source code is intentionally ignored; the server fetches the live file tree, file contents, commits, and branches directly from GitHub before grading.
2. **Application-Side Score Clamping & Summation ([`evaluate/route.ts`](../src/app/api/ai/evaluate/route.ts), [`code-review.ts`](../src/services/ai/code-review.ts), [`er-diagram-analysis.ts`](../src/services/ai/er-diagram-analysis.ts))**:
   - Individual criterion scores are clamped strictly to `[0, maxMarks]`.
   - Total marks are always computed deterministically in application code — Gemini never controls the final sum.
   - Missing criterion scores in `code-review.ts` throw an error rather than saving partial/invented marks.
3. **Strict Schema & JSON Sanitization**:
   - Markdown fence stripping + `{ ... }` boundary extraction + **Zod validation** (`GeminiGroupExtractionResponseSchema`, `erDiagramAnalysisResponseSchema`, `CodeDiagnosisSchema`).
   - Low temperatures (`0.1`–`0.2`) across grading, OCR, and extraction workflows.
4. **Anti-Hallucination & Fail-Closed Rules**:
   - [`scan-quiz-pdf/route.ts`](../src/app/api/ai/scan-quiz-pdf/route.ts) rejects non-programming, empty, or scanned/unreadable PDFs (`HTTP 422`) and forbids inventing questions.
   - [`extract-groups.ts`](../src/services/ai/extract-groups.ts) mandates `null` + a warning when a student ID or email is missing or ambiguous rather than fabricating entries.
   - [`voice-project-assistant.ts`](../src/services/ai/voice-project-assistant.ts) runs `sanitizeFieldUpdates` against valid departments, batches, and courses before applying form mutations.
5. **Server-Only Key Handling**: Keys are read only on the server (`GEMINI_API_KEY`, `GOOGLE_API_KEY`, `GOOGLE_GENAI_API_KEY`), checking against placeholder strings (`placeholder`, `your-gemini-api-key`).

### Execution Sandbox & Network Safeguards
1. **Static C Security Token Filter ([`/api/code/run-c`](../src/app/api/code/run-c/route.ts))**: Blocks `system(`, `fork(`, `execvp(`, `execl(`, `execv(`, `popen(`, `remove(`, `unlink(`, `CreateProcess`, `WinExec`, `<windows.h>`, `<sys/socket.h>`, `<netdb.h>`, `<arpa/inet.h>`, and `<sys/stat.h>` before GCC compilation.
2. **Docker Container Isolation ([`docker.ts`](../src/lib/sandbox/docker.ts))**:
   - Enforces `--cpus`, `--memory`, `--pids-limit=256`, and `--network=none` for non-networked CLI runs.
   - Path traversal protection via [`sanitizeRelativeSandboxPath`](../src/lib/sandbox/files.ts) and strict container name prefix validation (`unicodetrack-eval-`) before `docker rm -f`.
3. **Non-Interactive Git & Filtered Blob Guardrails ([`archive.ts`](../src/lib/github/archive.ts))**:
   - Sets `GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never`, and `-c credential.helper=` so background clones never block on credential prompts.
   - Filters out bloated non-runnable assets (`.pdf`, video/audio, oversized binaries) during Tree+Blob acquisition.

---

## 4. Fallback Architecture & Resilience

```mermaid
flowchart LR
  subgraph AI_Fallbacks["AI Fallbacks"]
    A1["Group PDF Extraction\nVision OCR -> unpdf Text Extraction"]
    A2["Quiz PDF Scan\nGemini Strict Scan -> Regex + Keyword Heuristic"]
    A3["Project Summary\nGemini -> Static Multilingual Templates (EN/SI/TA)"]
    A4["Quiz / Code Tutor / Marks Report\nGemini -> Deterministic Pattern / Trace / Rubric Fallback"]
    A5["Entrypoint Detection\nFast Heuristic (<1ms) -> Gemini (3.5s) -> Scored pom.xml/src Heuristic"]
  end

  subgraph Infra_Fallbacks["GitHub & Sandbox Fallbacks"]
    I1["GitHub Download\nSHA Disk Cache -> Filtered Tree+Blobs (16x) -> Race(git clone vs zipball)"]
    I2["Git Auth & Branch\nToken Clone -> Retry Default Branch -> Retry Anonymous Clone"]
    I3["Archive Extract\ntar -xf -> Windows PowerShell Expand-Archive / unzip"]
    I4["Maven & npm Build\nOffline Cache (-o / /opt/ut-nm-cache) -> Online Fetch"]
  end
```

### Detailed Fallback Matrix

| Component | Primary Path | Fallback Path(s) |
| :--- | :--- | :--- |
| **Gemini Model Routing** | First candidate model (`gemini-3.5-flash` or route override) | Iterates remaining models in `candidateModels` on timeout, 404, or API error |
| **Group Roster Extraction** | Gemini Vision directly on PDF/Image (`extractGroupsFromDocumentVisionWithGemini`) | Falls back to `unpdf` text extraction (`extractTextFromPdfBuffer`) -> `extractGroupsWithGemini` |
| **Document Translation** | `unpdf` / DOCX XML / plain-text extraction -> Gemini text prompt | Falls back to Gemini Vision (`inlineData` base64) for scanned PDFs and images |
| **Docker Entrypoint Detection** | Unambiguous `<1ms` heuristic (Web, Node, single-main Java/C/C++/Python) | Calls Gemini (`3.5s` timeout) -> falls back to `pom.xml` `<sourceDirectory>` + Swing/package scoring heuristic |
| **Quiz Auto-Grading** | Live Gemini evaluation respecting lecturer leniency rules | Adaptive local pattern & syntax heuristic (`evaluate-quiz/route.ts`) |
| **Project Summary** | Live Gemini multilingual generation (`en` / `si` / `ta`) | Built-in localized summary templates in English, Sinhala, and Tamil |
| **Code Error Diagnosis** | Gemini structured bug diagnosis + corrected code | Local compiler/traceback line parser (`buildFallbackDiagnosis`) |
| **Marks Report** | Gemini narrative & per-criterion remarks | Deterministic rubric-tier report builder (`fallback` passed into `marks-report.ts`) |
| **GitHub Repo Acquisition** | Commit-SHA-verified disk cache -> Filtered Tree + Blobs API (16 concurrent workers, IPv4-first) | Races `git clone --depth 1` vs `api.github.com` / `codeload.github.com` zipball (`tar` -> `Expand-Archive`/`unzip`) |
| **GitHub Auth & Branch** | Token-authenticated branch request | Falls back to repo default branch (`HEAD`), then anonymous fetch for public repos |
| **Database & Build Caches** | Seeded `/opt/ut-m2-seed`, `/opt/ut-npm-cache`, `/opt/ut-nm-cache`, and local MariaDB | Falls back to online `mvn`/`npm install` and continues past non-MySQL SQL errors (`\|\| true`) |

---

## 5. End-to-End Execution Sequence (Run Project in Docker)

```mermaid
sequenceDiagram
  autonumber
  actor Lecturer
  participant UI as Evaluation UI
  participant API as /api/docker/run
  participant GH as GitHub (archive.ts)
  participant AI as detect-entrypoint.ts
  participant DK as Docker (unicodetrack-runner)

  Note over UI,GH: Background warm-up via /api/docker/prefetch on repo open
  Lecturer->>UI: Click "Run Project (Local Docker)"
  UI->>API: POST { repoUrl, branch, commitSha }
  API->>API: checkLocalDockerStatus() (cached imageReady)
  par Parallel Prep
    API->>DK: ensureRunnerImage()
  and
    API->>GH: downloadGitHubRepoToTemp() (SHA cache / Tree+Blobs / git+zip race)
  end
  API->>AI: detectProjectRunPlan() (Heuristic fast-path or Gemini 3.5s)
  AI-->>API: { language, runtimeMode, entrypoint, needsDatabase }
  API->>DK: Start container (CLI / Web / Xvfb+noVNC GUI + MariaDB)
  DK-->>API: Mapped localhost port / stdout
  API-->>UI: { success, mode, previewUrl, executionTimeSeconds }
```
