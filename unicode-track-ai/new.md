# UniCodeTrack AI

**UniCodeTrack AI** is a multi-tenant academic platform built for universities to manage departments, courses, lecturers, enrolled students, GitHub-connected coding projects, live practical coding quizzes, AI-assisted rubric grading, and sandboxed code execution.

---

## Table of Contents

1. [Who Is This Project For?](#1-who-is-this-project-for)
2. [Project Architecture](#2-project-architecture)
3. [How the System Works](#3-how-the-system-works)
4. [AI Integration & Models Used](#4-ai-integration--models-used)
5. [How It Helps Lecturers](#5-how-it-helps-lecturers)
6. [Responsiveness & Responsible Engineering](#6-responsiveness--responsible-engineering)
7. [How to Run This System](#7-how-to-run-this-system)
8. [Test & Verification Results](#8-test--verification-results)

---

## 1. Who Is This Project For?

UniCodeTrack AI is designed around four distinct institutional roles, each with isolated access boundaries and dedicated workflows:

| Role | Entry Route(s) | Primary Responsibilities & Benefits |
| :--- | :--- | :--- |
| **Site Owner / Platform Operator** | `/UniCodeAdmin` | Onboards universities and faculties, monitors cross-institution metrics, manages institutional admin accounts, and performs system-level administrative resets. |
| **University / Faculty Admin** | `/dashboard/departments`, `/dashboard/courses`, `/dashboard/lecturers`, `/dashboard/students`, `/dashboard/settings` | Configures departments, course catalogs, lecturer accounts, and student cohorts scoped strictly to their university/faculty tenant. |
| **Lecturer / Project Supervisor** | `/dashboard/projects`, `/dashboard/projects/create`, `/dashboard/evaluation`, `/dashboard/quizzes`, `/dashboard/test`, `/dashboard/hackathons` | Creates group or individual coding projects (manually or via voice), extracts student teams from PDFs/images, tracks live GitHub commits/branches/PRs, runs student projects in Docker, grades with AI-assisted rubrics, checks plagiarism/integrity, runs live coding quizzes, and exports official PDF marks sheets. |
| **University Student** | `/dashboard/projects`, `/dashboard/quizzes`, `/dashboard/test`, `/dashboard/notifications`, `/dashboard/hackathons`, `/dashboard/profile` | Views assigned projects and deliverable windows, downloads or translates project specifications into **Sinhala** or **Tamil**, connects GitHub repositories, takes timed practical coding quizzes, tests C/Java/Python code with an AI Error Tutor, and receives real-time notifications. |

---

## 2. Project Architecture

UniCodeTrack AI follows a **Next.js App Router full-stack layered architecture** backed by **Supabase** (PostgreSQL + Auth + Storage + Realtime), **Google Gemini AI** (`@google/genai`), **GitHub REST API**, and a **Docker** execution sandbox.

```mermaid
flowchart TD
    subgraph Client ["Presentation Layer (React 19 + Tailwind CSS v4)"]
        UI["App Router Pages & Components<br/>(Landing, Auth, UniCodeAdmin, Dashboard)"]
        CTX["State & Theming<br/>(AdminDataContext, ThemeContext)"]
        PDF["Client PDF Export<br/>(jsPDF + Canvas 2D Sinhala/Tamil Renderer)"]
    end

    subgraph Security ["Edge & Auth Layer"]
        MW["Next.js Middleware<br/>(src/middleware.ts)"]
        HMAC["HMAC-SHA256 Session Tokens<br/>(unicodetrack_session cookie)"]
    end

    subgraph Server ["API & Services Layer (Next.js Route Handlers)"]
        API_CORE["Academic, Projects, Quizzes,<br/>Hackathons, Notifications APIs"]
        API_AI["13 AI Route Handlers<br/>(/api/ai/*)"]
        API_GH["GitHub Integration<br/>(/api/github/*)"]
        API_RUN["Code Runners & Docker APIs<br/>(/api/code/*, /api/docker/*)"]
    end

    subgraph External ["AI, Version Control & Sandbox Runtimes"]
        GEMINI["Google Gemini API<br/>(@google/genai Multi-Model Failover)"]
        GITHUB["GitHub REST API & Archive Downloader"]
        DOCKER["Docker Runner Container<br/>(unicodetrack-runner:latest<br/>GCC, JDK/Maven, Python, Node, MariaDB, noVNC)"]
        HOST_RUN["Host Sandboxed Runners<br/>(GCC, javac/java, Python 3)"]
    end

    subgraph Data ["Persistence & Multi-Tenant Layer (Supabase)"]
        PG["PostgreSQL + Faculty Isolation RLS"]
        STORAGE["Private Storage Buckets<br/>(project-specifications, group-assignments)"]
        RT["Supabase Realtime + BroadcastChannel"]
    end

    UI --> CTX
    UI --> PDF
    UI --> MW
    MW --> HMAC
    MW --> API_CORE
    MW --> API_AI
    MW --> API_GH
    MW --> API_RUN

    API_AI --> GEMINI
    API_GH --> GITHUB
    API_RUN --> DOCKER
    API_RUN --> HOST_RUN
    API_CORE --> PG
    API_CORE --> STORAGE
    PG --> RT
    RT --> UI
```

### Core Directory Layout

```text
unicode-track-ai/
├── docker/
│   └── runner.Dockerfile              # Ubuntu 2.0 sandbox image (GCC, JDK, Maven, Python/Tk, Node 20, MariaDB, Xvfb/noVNC)
├── scripts/
│   └── test-integration-review.ts     # 21-case automated integration & security audit suite
├── supabase/
│   ├── full_schema_setup.sql          # Base database schema
│   ├── seed.sql                       # Initial seed data
│   └── migrations/                    # Incremental SQL migrations & faculty RLS isolation policies
└── src/
    ├── middleware.ts                  # Edge session & role-based URL route guard
    ├── app/
    │   ├── (auth)/                    # Login, Register, Change Password, Reset Password
    │   ├── (public)/                  # Public About & Hackathons pages
    │   ├── UniCodeAdmin/              # Site Owner console
    │   ├── dashboard/                 # Role-aware workspace (Admin, Lecturer, Student)
    │   └── api/
    │       ├── ai/                    # 13 Gemini-powered endpoints
    │       ├── auth/                  # Login, logout, session, password lifecycle, admin registration
    │       ├── code/                  # Host sandboxed C, Java, Python runners
    │       ├── docker/                # Docker container lifecycle (/run, /status, /stop)
    │       ├── github/                # Repo connect, live file/commit browser, sync
    │       ├── projects/              # Project CRUD, roster confirmation, file uploads
    │       ├── quizzes/               # Practical coding quizzes & submissions
    │       ├── hackathons/            # Hackathon events & team submissions
    │       ├── academic/              # Departments, courses, lecturers, students
    │       ├── notifications/         # Student notification feed
    │       └── system-admin/          # Platform-wide Site Owner APIs
    ├── components/                    # Modular UI (dashboard, evaluation, github, groups, projects, quizzes, student, ui)
    ├── context/                       # AdminDataContext & ThemeContext
    ├── lib/                           # Auth (HMAC-SHA256), sandbox/docker, GitHub archive, PDF generator, notifications
    ├── services/
    │   ├── ai/                        # Gemini client, prompts, code review, ER analysis, similarity, voice assistant, etc.
    │   └── github/                    # GitHub REST client & repository hydration
    └── types/                         # TypeScript domain definitions
```

### Tech Stack Summary

- **Frontend:** Next.js `16.4.6` (App Router, Turbopack, `cacheComponents`, `partialPrefetching`), React `19.3.0`, TypeScript `5`, Tailwind CSS `4.3.3`, Lucide React, React Hook Form + Zod `4.6.7`, Recharts `3.11.3`.
- **Backend & Security:** Next.js Route Handlers & Edge Middleware, HMAC-SHA256 `httpOnly` session cookies via Web Crypto API.
- **Database & Realtime:** Supabase (`@supabase/supabase-js` `^2.120.0`, `@supabase/ssr` `^0.12.7`) — PostgreSQL with Row-Level Security (RLS), Private Storage, Auth, and Realtime.
- **AI & Document Processing:** `@google/genai` (`^3.6.1`), `unpdf` (`^2.2.2`), `jspdf` (`^4.2.1`), HTML5 Canvas 2D Unicode renderer, Node.js `zlib` (`.docx` XML extraction).
- **Execution & SCM:** Docker Desktop CLI (`unicodetrack-runner:latest`), Host compilers (`gcc`, `javac`/`java`, `python3`), GitHub REST API.

---

## 3. How the System Works

### A. Multi-Tenant Onboarding & Authentication Flow
1. **Institution Setup:** A Site Owner (`/UniCodeAdmin`) or institutional admin registers a University + Faculty tenant (`/register` / `/api/auth/register-admin`).
2. **Cohort Provisioning:** The Faculty Admin creates Departments, Courses, Lecturers, and Students. New lecturer and student accounts are provisioned with a temporary initial password and flagged with `mustChangePassword`.
3. **Session & Forced Reset:** On login (`/api/auth/login`), the server issues an HMAC-SHA256 signed `unicodetrack_session` cookie (7-day TTL). On first sign-in, `DashboardLayout` and `/change-password` enforce a mandatory password change before dashboard access is unlocked.
4. **URL & Tenant Isolation:** `src/middleware.ts` validates the session token on every `/dashboard/*` request and restricts student/lecturer access to authorized routes, while PostgreSQL RLS policies (`20261201000500_faculty_isolation_rls_policies.sql`) isolate records by `faculty_id`.

### B. Academic Project Lifecycle & Student Roster Matching
1. **4-Step Project Creation Wizard (`/dashboard/projects/create`):** Lecturers configure project metadata (Department, Batch `1.1`–`4.2`, Course, Group vs. Individual), project schedule & specification PDF, weighted evaluation criteria totaling 100 marks, and deliverable windows (Proposal, GitHub Repo, ER Diagram, Final Report).
2. **AI Group Extraction & Verification (`/api/ai/extract-groups`):** When creating a group project, lecturers upload a roster (PDF, image, or text). Gemini extracts groups and members, Zod validates the JSON schema, and `matchStudentWithPriority()` matches entries against registered students in strict priority order:
   - **Priority 1:** Normalized Student ID / University Index Number
   - **Priority 2:** Exact Email Address
   - **Priority 3:** Unambiguous Full Name (if multiple students share a name, it is flagged as `Ambiguous`)
   - Cross-group duplicates, invalid records, and ambiguous matches set `hasBlockingErrors = true` until resolved by the lecturer. Confirmation (`/api/projects/confirm-groups`) is idempotent with rollback support.
3. **Student Workspace & Translation:** Students view assigned projects, upload deliverables within active schedule windows, link their GitHub repository, and can generate AI project summaries or translate the original lecturer-uploaded specification (PDF/DOCX/TXT/Image) into **Sinhala** or **Tamil** (`/api/ai/translate-document`), exporting either UTF-8 text or Canvas-rendered Unicode PDFs.

### C. Project Execution Sandbox, Evaluation & Integrity Pipeline
1. **GitHub Telemetry Hydration (`/api/github/*`):** Lecturers inspect live branches, commit history, per-member commit counts, pull requests, and source file trees.
2. **Docker Evaluation Runner (`/api/docker/run`):**
   - Downloads the student's GitHub repository into a temporary directory.
   - Calls `detectProjectRunPlan()` to determine language, source root, entrypoint, database needs, and runtime mode (`cli`, `web`, or `gui`).
   - Launches `unicodetrack-runner:latest` (v2.0):
     - **CLI apps** (C, C++, Java, Python, Node) execute with captured stdout/stderr.
     - **Web apps** (Node/Express/React/Vite/Next.js/Flask/FastAPI/Static HTML) expose preview ports.
     - **Desktop GUI apps** (Java Swing/AWT, JavaFX, Python Tkinter) stream a live desktop via `Xvfb` + `openbox` + `x11vnc` + `noVNC`.
     - If `.sql` files or database configs are detected, MariaDB is automatically initialized, started, and seeded inside the container.
3. **AI Code & ER Review (`/api/ai/review-code`, `/api/ai/evaluate`, `/api/ai/analyze-er-diagram`):** Evaluates repository source files and SQL DDL against lecturer rubrics and ER diagram submissions, returning evidence-cited criterion scores, requirements coverage, and improvement notes.
4. **Similarity & Integrity Check (`/api/ai/check-similarity`):** Runs token-normalized **Winnowing k-gram fingerprinting** across all cohort submissions, analyzes GitHub commit forensics (e.g., single bulk-upload patterns, compressed commit windows, placeholder LLM comments), asks Gemini to distinguish genuine copying from shared boilerplate, and generates tailored **viva questions** per group.
5. **Marks Finalization & PDF Export:** Lecturers review/override marks and export single-group or full-cohort PDF marks sheets (`/api/ai/generate-marks-report` + `src/lib/evaluation-pdf-generator.ts`).

### D. Live Practical Coding Quizzes & Code Playground
1. **Quiz Creation & Lobby (`/dashboard/quizzes`):** Lecturers upload an exam PDF (`/api/ai/scan-quiz-pdf`), set language (`C`, `Java`, `Python`), duration, and custom grading instructions, and open a **4-digit join code** waiting lobby scoped by Faculty, Department, and Batch.
2. **Locked Exam Mode:** Once started, latecomers are blocked. Students write code in an isolated editor (in-quiz code execution disabled) with single-submission enforcement and auto-submit on timer expiration.
3. **AI Grading & Past Quizzes:** `/api/ai/evaluate-quiz` grades each question strictly against the lecturer's evaluation requirements, returning marks, error explanations, and reference solutions. Marks persist in Supabase (`quiz_submissions`), completed quizzes auto-hide from student dashboards after 10 minutes, and lecturers retain the Past Quizzes archive with PDF marks export.
4. **Standalone Code Runner (`/dashboard/test`):** Students and lecturers run multi-file C, Java, and Python programs via `/api/code/run-c`, `/api/code/run-java`, and `/api/code/run-python`, with one-click **AI Error Tutor** debugging (`/api/ai/diagnose-error`).

> **Module Status Note:** According to `readme.txt`, the Hackathon module (`/dashboard/hackathons`, `/hackathons`, `/api/hackathons`) is partially implemented in the codebase (UI pages, storage helpers, and API route handlers exist) and remains marked as pending final verification.

---

## 4. AI Integration & Models Used

All AI features run **strictly server-side** through the official `@google/genai` SDK (`^3.6.1`) in `src/services/ai/gemini-client.ts`. AI API keys are resolved exclusively on the server from private environment variables and are never exposed to client browsers.

### Model Failover Strategy

By default, `callLiveGemini()` iterates through the following `ACTIVE_MODELS` priority list until a model responds within its timeout window:

1. `gemini-3.1-flash-lite` *(primary low-latency default)*
2. `gemini-3.6-flash`
3. `gemini-3.5-flash-lite`
4. `gemini-3.5-flash`
5. `gemini-3.7-flash`
6. `gemini-3.8-flash`

Several latency-sensitive or specialized services define custom candidate lists:
- **Voice Assistant (Audio input):** `["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash"]` (8.5s timeout)
- **Voice Assistant (Text input):** `["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash-lite"]` (4.5s timeout)
- **Structured Marks Report:** `["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash"]` (14s timeout)
- **Docker Entrypoint Detector:** `["gemini-3-flash-preview", "gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"]` (6s timeout; skipped completely in `<1ms` when deterministic heuristics are unambiguous)

### Complete Map of AI Usage Across the System

| Feature / Use Case | API Route / Service | Models Used | Timeout & Output Format | Fallback Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **1. Project Requirements Generator** | `POST /api/ai/generate-requirements`<br/>`src/services/ai/gemini.ts` | Default `ACTIVE_MODELS` | 25s; 12-section Markdown specification | Throws explicit error if API key missing (`prompts.ts` also contains a template helper) |
| **2. Voice Project Creation Assistant** | `POST /api/ai/voice-project-assistant`<br/>`src/services/ai/voice-project-assistant.ts` | Audio: `gemini-3.1-flash-lite`, `gemini-3.6-flash`, `gemini-3.5-flash`<br/>Text: `gemini-3.1-flash-lite`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` | 8.5s (audio multimodal `inlineData`) / 4.5s (text); JSON actions + form updates | Graceful retry message + local instant navigation commands (`voice-assistant-commands.ts`) |
| **3. Student Group Roster Extraction** | `POST /api/ai/extract-groups`<br/>`src/services/ai/extract-groups.ts` | Default `ACTIVE_MODELS` (text & multimodal Vision OCR for PDFs/images) | 35s; Zod-validated structured JSON | Deterministic regex group parser helper available in service |
| **4. Comprehensive Project Evaluation** | `POST /api/ai/evaluate` | Default `ACTIVE_MODELS` | 25s; JSON (`criteriaScores`, `summary`, `strengths`, `discrepancies`) | Returns HTTP 500 error if key missing; totals computed server-side |
| **5. Rubric-Based GitHub Code Review** | `POST /api/ai/review-code`<br/>`src/services/ai/code-review.ts` | Default `ACTIVE_MODELS` (`temperature: 0.2`) | 25s; JSON with file/line/commit evidence & requirement coverage | Requires live key & server-fetched GitHub files; server computes total marks |
| **6. ER Diagram & SQL Consistency Check** | `POST /api/ai/analyze-er-diagram`<br/>`src/services/ai/er-diagram-analysis.ts` | Default `ACTIVE_MODELS` (`temperature: 0.2`) | 25s; Zod-validated JSON comparing ER metadata vs. GitHub `.sql` DDL | Requires live key; server clamps & sums criterion scores |
| **7. Cross-Group Similarity & Viva Generator** | `POST /api/ai/check-similarity`<br/>`src/services/ai/similarity-checker.ts` | Default `ACTIVE_MODELS` | 14s (pairwise verdict) & 16s (viva & stylometry); JSON | Winnowing k-gram fingerprinting & commit forensics still return full heuristic report without AI |
| **8. Official Marks Report Narrative** | `POST /api/ai/generate-marks-report`<br/>`src/services/ai/marks-report.ts` | `gemini-3.1-flash-lite`, `gemini-3.6-flash`, `gemini-3.5-flash` | 14s (`temperature: 0.2`); JSON narratives & criterion remarks | `buildDeterministicMarksReport()` generates complete grades, standings, and remarks offline |
| **9. Quiz PDF Question Scanner** | `POST /api/ai/scan-quiz-pdf` | Default `ACTIVE_MODELS` (`temperature: 0.1`) | 30s; JSON validating coding exam relevance & starter code | Strict regex parser (only if coding keywords & `Question N` markers exist; rejects invalid PDFs) |
| **10. Live Coding Quiz Evaluator** | `POST /api/ai/evaluate-quiz` | Default `ACTIVE_MODELS` | 25s; JSON per-question marks, error notes, and reference code | Adaptive rule-based evaluator honoring lenient/pattern criteria |
| **11. AI Code Error Tutor** | `POST /api/ai/diagnose-error`<br/>`src/services/ai/code-tutor.ts` | Default `ACTIVE_MODELS` | 25s; Zod-validated JSON (concept explanation, line bugs, fixed code, takeaway) | Regex compiler/traceback parser (`gcc`, Python traceback, `javac`) builds offline diagnosis |
| **12. Multilingual Project Summary** | `POST /api/ai/project-summary` | Default `ACTIVE_MODELS` | 25s; Structured Markdown in English (`en`), Sinhala (`si`), or Tamil (`ta`) | Pre-translated Sinhala/Tamil/English academic summary fallback |
| **13. Full Document Translator** | `POST /api/ai/translate-document` | Default `ACTIVE_MODELS` (text or Vision `inlineData` for scanned PDFs/images) | 45s; Full translation into Sinhala (`සිංහල`) or Tamil (`தமிழ்`) | Returns clear error if key missing or unreadable format |
| **14. Docker Runtime Entrypoint Detector** | `POST /api/docker/run`<br/>`src/services/ai/detect-entrypoint.ts` | `gemini-3-flash-preview`, `gemini-3.8-flash`, `gemini-3.5-flash`, `gemini-3.5-flash-lite` | 6s; JSON `DetectedRunPlan` (`language`, `runtimeMode`, `sourceRoot`, `entrypoint`, `needsDatabase`) | Fast heuristic detector (`<1ms`) handles unambiguous projects & offline fallback |

---

## 5. How It Helps Lecturers

1. **Hands-Free Project Setup via Voice & AI:** Lecturers can speak naturally into `VoiceProjectAssistantModal` to fill titles, departments, batches, courses, relative dates (e.g., *"next Monday for 4 weeks"*), 100-mark rubric splits, and navigate wizard steps without manual form entry.
2. **Automated Roster Ingestion Without Spreadsheet Pain:** Uploading a messy PDF, photo, or screenshot of student groups extracts team numbers and index numbers automatically, flags cross-group duplicates or ambiguous names, and creates isolated workspaces in one click.
3. **Zero-Setup Grading of Heterogeneous Student Projects:** Instead of manually cloning repos, installing Maven/npm/Python dependencies, configuring local MySQL, or setting up Java Swing displays, lecturers click **Run** and the Docker sandbox builds, seeds `.sql` schemas into MariaDB, and streams web previews or noVNC desktop GUIs directly to the browser.
4. **Evidence-Grounded AI Grading & Batch Review:** Lecturers can evaluate single groups or run batch evaluations across an entire cohort. AI grading cites exact file paths, function names, line ranges, and GitHub commits while preserving full lecturer override control before finalization.
5. **Plagiarism & Academic Integrity Support + Viva Prep:** Winnowing structural fingerprinting detects copied logic even when variables are renamed, commit forensics flag last-minute bulk pushes, and Gemini generates 3 codebase-specific **viva questions** (with expected answers) so lecturers can verify student authorship orally.
6. **Streamlined Practical Coding Exams:** Lecturers scan existing exam PDFs into timed coding quizzes, monitor a batch-locked waiting lobby via 4-digit join codes, grade submissions according to custom leniency/pattern instructions, and export clean PDF marks sheets.

---

## 6. Responsiveness & Responsible Engineering

### How It Is Responsive

- **Responsive Multi-Device UI:**
  - `src/app/dashboard/layout.tsx` implements a sticky mobile header bar (`md:hidden`) paired with a slide-over mobile navigation drawer (`AdminSidebar.tsx`) and a collapsible desktop sidebar (`collapsed` toggle).
  - Wide-canvas mode (`isWidePage`) automatically expands `/dashboard/test` and `/workspace` layouts while keeping standard management pages centered (`max-w-7xl`).
  - Dual **Light & Dark theme** support (`ThemeContext.tsx` + `globals.css` CSS design tokens) with smooth transitions and accessible contrast.
- **Low-Latency & Adaptive Performance:**
  - Next.js `16.4.6` **Turbopack**, `cacheComponents`, and `partialPrefetching` accelerate page loads and partial prerendering.
  - AI calls use flash-lite/flash models first with strict per-call timeouts (`4.5s`–`45s`) and automatic model failover so a single overloaded model never stalls the UI.
  - `detectProjectRunPlan()` uses a `<1ms` heuristic fast-path for unambiguous Java/C/Python/Web repositories to keep Docker startup snappy.

### How It Is Responsible

- **Data Privacy & Secret Isolation:**
  - Privileged database service keys, session signing secrets, and AI API keys are strictly server-only (enforced and audited by `scripts/test-integration-review.ts`).
  - Stateless `httpOnly` `unicodetrack_session` cookies are cryptographically signed with HMAC-SHA256 (`src/lib/auth/session.ts`).
- **Multi-Tenant Isolation & Access Control:**
  - Edge Middleware (`src/middleware.ts`) prevents direct URL access across Student, Lecturer, and Admin routes.
  - PostgreSQL Row-Level Security (`20261201000500_faculty_isolation_rls_policies.sql`) enforces faculty-level isolation using `current_user_faculty_id()` and `current_user_role()`.
  - Mandatory first-login password rotation (`/change-password`) eliminates lingering initial credentials.
- **Sandboxed Code Execution Safety:**
  - Host code runners (`/api/code/run-c`, `run-java`, `run-python`) scan all submitted files for dangerous system/process/socket tokens (e.g., `system(`, `fork(`, `ProcessBuilder`, `os.system`, `subprocess.`), cap total payload size at 512 KB, execute inside isolated `os.tmpdir()` directories with a strict 3-second timeout, and delete temp directories unconditionally in `finally`.
  - Project evaluations run inside isolated Docker containers (`unicodetrack-runner:latest`) with CPU/memory limits and automatic container cleanup.
- **Responsible & Fair AI Guardrails:**
  - **Server-Verified Evidence:** `/api/ai/review-code` and `/api/ai/analyze-er-diagram` intentionally ignore client-submitted code/SQL and fetch source directly from the linked GitHub repository.
  - **Deterministic Score Math:** Criterion marks are clamped strictly to `[0, maxMarks]`, and total scores are always summed in application TypeScript code—never trusting AI arithmetic or allowing AI to alter finalized lecturer marks.
  - **Anti-Hallucination & Human-in-the-Loop:**
    - `extract-groups.ts` forbids fabricating student names/IDs and blocks confirmation on ambiguous or duplicate matches.
    - `scan-quiz-pdf` rejects irrelevant/non-exam PDFs rather than inventing questions.
    - `similarity-checker.ts` explicitly treats commit/stylometry signals as indicators requiring human/oral verification (via viva questions) rather than automated accusations.
  - **Multilingual Inclusivity:** Native Sinhala and Tamil project summaries and full specification translations help non-native English undergraduate students understand complex technical briefs accurately.

---

## 7. How to Run This System

### Prerequisites

1. **Node.js `v20+`** and **npm**
2. **Docker Desktop** *(required for running & evaluating GitHub projects in the isolated runner)*
3. **Supabase Project** *(PostgreSQL, Auth, Storage, Realtime)*
4. **Google Gemini API Key** *(from [Google AI Studio](https://aistudio.google.com/app/apikey))*
5. **Optional Host Compilers** *(needed for `/dashboard/test` standalone Code Playground)*: `gcc` (MinGW/GCC), `javac`/`java` (JDK), and `python3`/`py`
6. **Optional GitHub Personal Access Token** (`repo` scope) for higher GitHub API rate limits and private repositories

### Step 1 — Install Dependencies

```bash
npm install
```

### Step 2 — Configure Environment Variables

Copy `.env.example` to `.env.local` in the project root and populate your private credentials locally (server-side secret keys are intentionally omitted from this README and must never be committed to version control):

```env
# Public Supabase Client Configuration
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-public-anon-key

# Application Runtime Configuration
NEXT_PUBLIC_APP_URL=http://localhost:3000
NODE_ENV=development

# Private Server-Only Keys (configure directly in .env.local from .env.example):
# - Supabase privileged service key
# - Google Gemini AI API key
# - Optional GitHub access token / OAuth secrets
# - Session signing secret
```

### Step 3 — Initialize Supabase Database & Storage

1. Open your Supabase project's **SQL Editor**.
2. Execute `supabase/full_schema_setup.sql`.
3. Apply the migrations in `supabase/migrations/` in chronological order (including `20261201000300_relational_hierarchy_and_auth.sql` through `20261202000100_add_project_deliverable_schedules.sql`).
4. Optionally run `supabase/seed.sql` and ensure private storage buckets (`project-specifications` and `group-assignments`) exist.

### Step 4 — Build the Docker Evaluation Runner Image

Ensure Docker Desktop is running, then build `unicodetrack-runner:latest` (v2.0) from the project root:

```bash
docker build -t unicodetrack-runner:latest -f docker/runner.Dockerfile .
```

### Step 5 — Start the Application

- **Development Mode:**
  ```bash
  npm run dev
  ```
  Open [http://localhost:3000](http://localhost:3000).

- **Production Mode:**
  ```bash
  npm run build
  npm run start
  ```

---

## 8. Test & Verification Results

The following checks were executed directly against this workspace (`unicode-track-ai`):

### 1. Integration & Security Review Suite (`npx tsx scripts/test-integration-review.ts`)

- **Outcome:** **PASSED — 21 PASSED, 0 FAILED** (Exit Code `0`)
- **Verified Cases:**

| # | Test Suite Category | Cases Passed | Key Assertions Verified |
| :-: | :--- | :-: | :--- |
| 1 | Project Creation Form Validation | 2 / 2 | Missing required fields blocked; complete payload accepted |
| 2 | PDF Parsing & OCR Requirements | 2 / 2 | Non-PDF MIME/extensions rejected; sparse/scanned PDFs throw `OcrRequiredError` |
| 3 | Gemini Structured JSON & Zod Validation | 2 / 2 | Valid group JSON accepted; negative group numbers / empty names rejected by Zod |
| 4 | Student Matching Engine (Priority 1 → 2 → 3) | 5 / 5 | Priority 1 (ID), Priority 2 (Email), Priority 3 (Unambiguous Name), Ambiguity Guard, and Unmatched flagging |
| 5 | Duplicate Student Conflict Detection | 2 / 2 | Cross-group duplicate student detected and sets `hasBlockingErrors = true` |
| 6 | Group Numbering & Sequential Resolution | 1 / 1 | Duplicate and negative group numbers re-sequenced into unique positive integers |
| 7 | Confirmation Idempotency & Rollback Logic | 2 / 2 | Idempotent cleanup on re-confirmation; transactional rollback leaves 0 orphaned records on failure |
| 8 | Workspace Authorization & Security Isolation | 3 / 3 | Cross-group student access denied; cross-student personal workspace denied; unassigned-course lecturer denied |
| 9 | Codebase Security & Environment Audit | 2 / 2 | Privileged database service key is never exposed with a public client prefix; client components (`"use client"`) never import `@/lib/supabase/admin` |

### 2. TypeScript Type Check (`npx tsc --noEmit`)

- **Outcome:** **PASSED** (`TSC_EXIT=0`, 0 compiler/type errors).

### 3. Production Build (`npm run build`)

- **Outcome:** **PASSED** (`BUILD_EXIT=0`, Next.js `16.4.6` Turbopack)
- **Observed Metrics:**
  - Compiled successfully in `20.4s`
  - TypeScript verification completed in `26.3s`
  - Generated `78/78` static / partial-prerendered pages in `3.5s` plus all dynamic API route handlers (`ƒ`).
  - *Build Note:* Emits Next.js 16 deprecation notice for `middleware` -> `proxy` file convention and an expected prerender bailout notice on `/api/github/repository` (`req.url` usage keeps it dynamic `ƒ`).

### 4. ESLint Code Quality Check (`npm run lint`)

- **Outcome:** **FAILED** (`LINT_EXIT=1`)
- **Observed Metrics:** **670 problems (377 errors, 293 warnings)** across existing workspace files (primarily `@typescript-eslint/no-explicit-any`, `react-hooks/set-state-in-effect`, and `@typescript-eslint/no-unused-vars` warnings/errors).
