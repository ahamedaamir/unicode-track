# UniCodeTrack AI — Security Architecture & Gemini AI Potential (`security check.md`)

---

## Part A: How UniCodeTrack AI Implements Security Across Platform & AI Workflows

### 1. API Key & Credential Isolation
- **Server-Only AI Keys:** In `src/services/ai/gemini-client.ts`, `getGeminiApiKey()` reads `process.env.GEMINI_API_KEY` (with fallback to `GOOGLE_API_KEY` / `GOOGLE_GENAI_API_KEY`) strictly inside server-side API route handlers and rejects placeholder strings (`"placeholder"`, `"your-gemini-api-key"`). Keys are never prefixed with `NEXT_PUBLIC_` and never bundled into `'use client'` components.
- **Service-Role Key Separation:** Verified via `scripts/test-integration-review.ts` (Check #9): `SUPABASE_SERVICE_ROLE_KEY` is never exposed with `NEXT_PUBLIC_` and never imported by client components.
- **Session Signing Key:** `src/lib/auth/session.ts` signs stateless session cookies (`unicodetrack_session`) with **HMAC-SHA256** using Web Crypto (`crypto.subtle`) so signing works identically in both Edge Middleware and Node.js runtimes.

### 2. Multi-Layer Identity, RBAC & Tenant Isolation
- **"One Email = One Account = One Role" Enforcement:**
  - Server check (`src/lib/supabase/identity.ts` -> `checkGlobalEmailAvailability()`): inspects `auth.users`, `user_profiles`, `faculty_admins`, `lecturers`, and `students` before creating any account.
  - Database trigger enforcement (`supabase/migrations/20261201000400_enforce_email_role_and_faculty_triggers.sql`): guarantees role immutability and email uniqueness even against raw SQL/service writes.
  - Same University + Faculty uniqueness (`checkUniversityFacultyAvailability()`): blocks duplicate registration of an already-registered faculty.
- **Edge Middleware Route Guard (`src/middleware.ts`):**
  - Verifies the HMAC-SHA256 `unicodetrack_session` cookie on every `/dashboard/*` request; unauthenticated requests redirect immediately to `/login` and purge stale cookies.
  - Enforces URL role isolation: students attempting to navigate to `/dashboard/departments`, `/dashboard/lecturers`, or `/dashboard/students` are redirected to `/dashboard`; lecturers attempting `/dashboard/departments` or `/dashboard/lecturers` are redirected to `/dashboard`.
- **Route-Level RBAC Enforcement (`requireUser`, verified live):**
  - `GET/POST/PATCH/DELETE /api/academic`: `requireUser()` + Admin check (`401` unauth, `403` for students/lecturers).
  - `POST /api/projects/[projectId]/finalize`: only `lecturer` or `admin` can publish/finalize evaluation marks (`403` for students).
  - `POST /api/projects` & `POST /api/projects/confirm-groups`: authenticated lecturer/admin scoped to `faculty_id`.
- **PostgreSQL Row-Level Security (`20261201000500_faculty_isolation_rls_policies.sql`):**
  - Anon queries to `/api/health/supabase` return `recordsFound: 0`. Every tenant table (`departments`, `courses`, `lecturers`, `students`, `projects`, `quizzes`, etc.) enforces `faculty_id` isolation at the PostgreSQL policy layer.
- **Mandatory First-Login Password Rotation:** Newly created lecturers and students start with default password `12345678` (`has_changed_default_password = false`) and are routed to `/change-password` (`POST /api/auth/change-password`).

### 3. AI-Specific Security & Integrity Guardrails
- **Prompt Injection Resilience & Server-Side Evidence Grounding (`/api/ai/evaluate/route.ts`):**
  - Grading prompts explicitly instruct Gemini: *"Grade strictly based ONLY on the actual student code, GitHub branches/commits, deliverables, and execution output provided above."*
  - Student source files are truncated per file (`<= 3,500 chars`, max `12` files) and execution output (`<= 2,000 chars`) to prevent context-overflow DoS and token exhaustion.
  - **Server-Side Mathematical Clamping & Summation:** Even if Gemini attempts to emit an out-of-range criterion mark or inflated `finalMarks`, the server discards Gemini's top-level `finalMarks` and deterministically computes:
    - `awarded = Math.max(0, Math.min(reqItem.maxMarks, Math.round(rawScore)))`
    - `computedFinalMarks = criteriaScores.reduce((sum, c) => sum + c.awardedMarks, 0)`
- **Zero-Submission Deterministic Policy Fast-Path (`/api/ai/evaluate/route.ts`):**
  - Before any Gemini call is made, submissions with no GitHub URL, no source files, no execution output, and no uploaded deliverables bypass AI completely (`evaluation-policy-no-submission`) and receive `0/100` in ~15 ms—preventing hallucinated sympathy marks and wasted API spend.
- **Strict Zod Schema Enforcement on Structured AI Output (`src/services/ai/extract-groups.ts`):**
  - Group extraction responses from Gemini are validated against `GeminiGroupExtractionResponseSchema` (positive integers, non-empty student arrays, normalized fields). Malformed JSON or negative group numbers fail closed before database confirmation.
  - **3-Tier Deterministic Student Matching + Conflict Blockers:** Ambiguous names (`Ambiguous`) and cross-group duplicates (`Duplicate`) set `hasBlockingErrors = true`, causing `POST /api/projects/confirm-groups` to return HTTP `400` and roll back atomically (verified live & via integration tests).
- **Document & File Upload Hygiene (`/api/ai/scan-quiz-pdf`, `/api/ai/review-code`):**
  - Non-PDF MIME types/extensions are rejected (`400 Bad Request`).
  - Scanned image-only PDFs without selectable text throw explicit `OcrRequiredError` rather than feeding garbage binary bytes to Gemini.
  - `/api/ai/review-code` validates GitHub repository URLs before invoking repository inspection or AI review.

### 4. Code Execution & Container Sandbox Security
- **Static Syscall & Header Filtering (`/api/code/run-c/route.ts`, `run-python/route.ts`, `run-java/route.ts`):**
  - Payload size capped at **512 KB** across all files.
  - Blocks dangerous C tokens (`system(`, `fork(`, `execvp(`, `execl(`, `execv(`, `popen(`, `remove(`, `unlink(`, `CreateProcess`, `WinExec`, `<windows.h>`, `<sys/socket.h>`, `<netdb.h>`, `<arpa/inet.h>`, `<sys/stat.h>`).
  - Blocks dangerous Python calls (`os.system`, `subprocess`, raw socket/shell escapes) with `status: "security_violation"` before any compiler or interpreter runs (both verified live in `< 135 ms`).
- **Hardened Docker Execution Sandbox (`src/lib/sandbox/docker.ts`):**
  - Ephemeral containers (`--rm`), isolated network (`--network=none` for CLI runs), process-bomb protection (`--pids-limit=256`), CPU limits (`--cpus=1` CLI / `--cpus=1.5` preview), memory caps (`--memory=768m` CLI / `--memory=1024m` preview), localhost-only port binding (`127.0.0.1:0:...`), strict execution timeout (`20,000 ms`) with `SIGKILL` cleanup, and bounded stdout/stderr buffers (`512,000 bytes`).

### 5. Security Audit Findings & Hardening Backlog (Observed in Code Audit)
Honest route-level inspection (`src/app/api/**/route.ts`) revealed that while Next.js Edge Middleware protects all `/dashboard/*` UI pages and `/api/academic`, `/api/projects`, `/api/projects/confirm-groups`, and `/api/projects/[projectId]/finalize` enforce `requireUser()`:
- Direct `POST` calls to `/api/ai/*`, `/api/quizzes`, `/api/code/run-*`, `/api/github/*`, and `/api/system-admin/*` do **not** yet call `requireUser()` inside their route handlers.
- **Remediation Priority:** Add `requireUser()` + role checks to all `/api/ai/*` (e.g., restrict `evaluate`, `evaluate-quiz`, `extract-groups`, `check-similarity`, `generate-marks-report` to `lecturer`/`admin`), enforce session auth on `/api/code/*` and `/api/quizzes`, and add a signed administrative secret / role guard on `/api/system-admin/*`.

---

## Part B: How to Achieve the Full Potential of Gemini AI in UniCodeTrack AI

1. **Enforce Native Gemini Structured Outputs (`responseSchema`) Everywhere:**
   - Currently routes pass `responseMimeType: "application/json"` with prose schema examples and regex-strip markdown fences. Supplying formal OpenAPI-subset `responseSchema` objects in `callLiveGemini()` eliminates JSON parse failures on complex nested structures (quiz grading, group extraction, similarity explanations).
2. **Use Gemini Context Caching for Repeated Rubric & Spec Grading:**
   - When grading 26–100+ groups or 104+ students against the same `6,308`-character specification, rubric, and starter-code reference, **Context Caching** stores the static course context once on Google's servers—cutting input token latency and cost by up to 75% and preventing `503`/timeout congestion under batch bursts.
3. **Workload-Aware Model Routing Instead of a Flat `ACTIVE_MODELS` Cascade:**
   - Benchmarks proved `gemini-3.5-flash-lite` is sub-3s for short tasks (`diagnose-error`, short summaries), whereas `gemini-3.6-flash` completed long markdown generation in `15.4s` vs `37–39s` on `3.5-flash`/`3.7-flash`. Route short interactive tasks (Tutor, Quiz single/small batches, Sinhala/Tamil summaries) to `flash-lite`, and long-form architecture/spec/report tasks directly to `gemini-3.6-flash`.
4. **Multimodal Diagram, UI Screenshot & Flowchart Grading:**
   - Expand `/api/ai/analyze-er-diagram` and `/api/ai/evaluate` to feed actual rendered PNG/PDF pages of ER diagrams, UML sequence charts, and Docker preview screenshots directly into Gemini multimodal `inlineData` parts—allowing Gemini to critique visual relationships, cardinality symbols, and responsive UI layouts rather than text-only metadata.
5. **Agentic Multi-Step Code Verification (Test Case Synthesis + Sandbox Loop):**
   - Instead of grading student code statically by reading text alone, let Gemini generate hidden edge-case unit tests from the project requirements/quiz prompt, execute them inside the hardened `--network=none` Docker sandbox, and use **actual pass/fail execution telemetry** to compute deterministic functional scores alongside Gemini code-quality review.
6. **Vector RAG Over Faculty Course Archives & Past Exemplary Submissions:**
   - Store sanitized, lecturer-approved past rubric exemplars and university policy handbooks in `pgvector` inside Supabase so Gemini gives institution-calibrated grading (`"Your 2NF decomposition matches CSC3040 department standards..."`) and semantic plagiarism comparison across prior cohorts.
7. **Streaming & Live Viva Examination Mode:**
   - Upgrade `/api/ai/voice-project-assistant` and `/api/ai/project-summary` to use streaming SSE responses or Gemini Live bidirectional audio so lecturers/students receive instant interactive viva questioning tailored to the exact files and commits that student authored (`git blame` grounded questioning).
