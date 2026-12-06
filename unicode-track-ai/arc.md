# UniCodeTrack AI — AI & API Key Integration Architecture

This document explains how **UniCodeTrack AI** integrates Google Gemini AI models, external service credentials, and internal security keys across its Next.js App Router architecture while keeping sensitive secrets strictly isolated on the server.

---

## 1. High-Level Architecture Overview

Every AI operation and privileged third-party API call follows a **strict server-side boundary**. Browser components (`"use client"`) never hold or read AI, GitHub, or Supabase `service_role` keys; they call Next.js Route Handlers (`/api/*`), which resolve secrets from server `process.env`, fetch authoritative evidence when needed, invoke external providers, and validate outputs before returning JSON to the UI.

```mermaid
flowchart TD
    subgraph Browser ["Browser Client (Untrusted Zone)"]
        UI["React 19 Client Pages & Modals"]
        PUB_ENV["NEXT_PUBLIC_SUPABASE_URL<br/>NEXT_PUBLIC_SUPABASE_ANON_KEY"]
    end

    subgraph Edge ["Next.js Edge / Route Boundary"]
        MW["src/middleware.ts<br/>Verifies unicodetrack_session (HMAC-SHA256)"]
        ROUTES["Next.js Server Route Handlers<br/>/api/ai/*, /api/github/*, /api/docker/*, /api/system-admin/*"]
    end

    subgraph KeyVault ["Server-Only Key Resolution (Private process.env — Masked)"]
        K_AI["getGeminiApiKey()<br/>[HIDDEN: Server AI Key Chain]"]
        K_SB["createAdminClient()<br/>[HIDDEN: Privileged DB Service Key]"]
        K_GH["getGitHubHeaders() / archive.ts<br/>[HIDDEN: Server GitHub Access Token]"]
        K_AUTH["getAuthSecret()<br/>[HIDDEN: Server Session Signing Secret]"]
        K_OWN["[HIDDEN: System Owner Auth Secret]"]
    end

    subgraph CoreAI ["Central AI Engine (src/services/ai/gemini-client.ts)"]
        CLIENT["createGeminiClient()<br/>new GoogleGenAI({ apiKey })"]
        FAILOVER["callLiveGemini()<br/>Multi-Model Failover + Promise.race Timeout"]
        ZOD["Zod Schema Validation +<br/>Server-Side Score Clamping & Math"]
    end

    subgraph Providers ["External APIs & Data Stores"]
        GEMINI["Google Gemini API"]
        GITHUB["GitHub REST API & codeload"]
        SUPA["Supabase PostgreSQL, Storage & Realtime"]
    end

    UI -->|HTTPS + Session Cookie| MW
    UI -.->|Client Queries Subject to RLS| PUB_ENV
    PUB_ENV -.-> SUPA
    MW --> ROUTES

    ROUTES --> K_AI
    ROUTES --> K_SB
    ROUTES --> K_GH
    MW --> K_AUTH
    ROUTES --> K_OWN

    K_AI --> CLIENT --> FAILOVER --> GEMINI
    GEMINI --> ZOD --> ROUTES
    K_GH --> GITHUB
    K_SB --> SUPA
```

---

## 2. API Keys & Environment Variable Integration Matrix

All credentials across `src/` are categorized below by **trust boundary**, **resolution pattern**, and **validation rules**. Exact server-only secret key names and fallback values are intentionally hidden from documentation and maintained privately in `.env.local`:

| Credential Category | Scope & Trust Zone | Resolution Pattern & Consumers | Validation & Guardrails |
| :--- | :--- | :--- | :--- |
| **Google Gemini AI Keys**<br/>*(`[HIDDEN SERVER SECRET]`)* | **Server-Only** | Resolved through a multi-alias priority chain inside `getGeminiApiKey()` in `src/services/ai/gemini-client.ts`. Used by all 14 AI endpoints & services. | Trims whitespace; rejects empty values or template placeholders. Never prefixed with `NEXT_PUBLIC_`. |
| **`NEXT_PUBLIC_SUPABASE_URL`**<br/>**`NEXT_PUBLIC_SUPABASE_ANON_KEY`** | **Public / Client + Server** | Used in `src/lib/supabase/client.ts` (browser), `src/lib/supabase/server.ts` (SSR), `src/lib/supabase/admin.ts` (URL only), `src/app/api/auth/change-password/route.ts`, and `src/app/api/health/supabase/route.ts`. | `isSupabaseConfigured()` verifies values are non-empty and not placeholder strings. Browser operations remain bound by PostgreSQL Row-Level Security (RLS). |
| **Supabase Privileged Service Key**<br/>*(`[HIDDEN SERVER SECRET]`)* | **Server-Only (Privileged)** | Used exclusively in `createAdminClient()` (`src/lib/supabase/admin.ts`) and health presence check in `/api/health/supabase`. | Bypasses Supabase RLS; runs with `autoRefreshToken: false, persistSession: false`. Audited by `scripts/test-integration-review.ts` to ensure it is never client-exposed or imported in `"use client"` files. |
| **GitHub Access Token**<br/>*(`[HIDDEN SERVER SECRET]` — Optional for public repos)* | **Server-Only** | Resolved in `getGitHubHeaders()` (`src/services/github/client.ts`) and `downloadGitHubRepoToTemp()` (`src/lib/github/archive.ts`). | Rejects placeholder strings. When present, injects `Authorization: Bearer <token>` for GitHub REST API & archive fetches; when absent, falls back to unauthenticated public API / `codeload.github.com`. |
| **Session Signing Secret**<br/>*(`[HIDDEN SERVER SECRET]`)* | **Server / Edge Runtime** | Resolved inside `getAuthSecret()` (`src/lib/auth/session.ts`) via private server environment configuration. | Used with Web Crypto `crypto.subtle` (`HMAC` + `SHA-256`) to sign and verify `unicodetrack_session` and `unicode_owner_session` cookies in both Node.js and Edge Runtime. |
| **System Owner Secret**<br/>*(`[HIDDEN SERVER SECRET]`)* | **Server-Only** | Verified server-side in `src/app/api/system-admin/auth/route.ts` to authenticate the `/UniCodeAdmin` Site Owner console and mint an `httpOnly` session cookie. | Checked strictly on the server before issuing an HMAC-signed owner cookie. |
| **GitHub OAuth Credentials**<br/>*(`[HIDDEN SERVER SECRET]` — Template)* | **Template (`.env.example`)** | Reserved in `.env.example` for optional GitHub OAuth extensions; not directly referenced in current `src/` route handlers. | Kept server-side for future OAuth/webhook integration. |

---

## 3. Centralized AI Engine & Model Failover Architecture

All live LLM calls pass through a single gateway in `src/services/ai/gemini-client.ts` using `@google/genai`:

### 3.1 Key Validation & SDK Instantiation
1. `getGeminiApiKey()` reads the server-side AI API key from private environment configuration.
2. `createGeminiClient()` instantiates `new GoogleGenAI({ apiKey })`, returning `null` if no valid key is configured.
3. Callers either return a structured HTTP error (for mandatory live-AI tasks like `/api/ai/evaluate`, `/api/ai/review-code`, `/api/ai/analyze-er-diagram`, `/api/ai/translate-document`) or invoke a **deterministic/heuristic fallback** (for quiz evaluation, error diagnosis, project summaries, marks reports, and Docker entrypoint detection).

### 3.2 Multi-Model Failover & Timeout Loop (`callLiveGemini`)

```mermaid
sequenceDiagram
    participant Service as AI Service / Route
    participant Client as callLiveGemini (gemini-client.ts)
    participant API as Google Gemini API

    Service->>Client: contents, config, timeoutMs, models?
    Client->>Client: getGeminiApiKey() -> createGeminiClient()
    alt No API Key
        Client-->>Service: Throw "AI API key is not configured"
    end
    loop For each model in candidateModels
        Client->>API: ai.models.generateContent({ model, contents, config })
        Note over Client,API: Guarded by Promise.race(timeoutMs)
        alt Response has text
            API-->>Client: { text, response }
            Client-->>Service: { text, model, response }
        else Timeout / 404 / Rate Limit / Error
            Client->>Client: Record firstNonNotFoundError & warn
            Note over Client: Retry next model in chain
        end
    end
    Client-->>Service: Throw firstNonNotFoundError || lastError
```

### 3.3 Active Model Priority Chains

- **Default `ACTIVE_MODELS` chain** (`src/services/ai/gemini-client.ts`, default `25,000ms` timeout):
  1. `gemini-3.1-flash-lite` *(fastest, lowest-latency default)*
  2. `gemini-3.6-flash`
  3. `gemini-3.5-flash-lite`
  4. `gemini-3.5-flash`
  5. `gemini-3.7-flash`
  6. `gemini-3.8-flash`

- **Specialized per-feature overrides:**
  - **Voice Project Assistant (`src/services/ai/voice-project-assistant.ts`):**
    - With audio (`audioBase64`): `["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash"]` (`8,500ms` timeout)
    - Text-only: `["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash-lite"]` (`4,500ms` timeout)
  - **Marks Report Narrative (`src/services/ai/marks-report.ts`):**
    - `["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash"]` (`14,000ms` timeout, `maxOutputTokens: 2400`)
  - **Docker Entrypoint Detector (`src/services/ai/detect-entrypoint.ts`):**
    - `["gemini-3-flash-preview", "gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"]` (`6,000ms` timeout; bypassed in `<1ms` when deterministic repo heuristics are unambiguous)

---

## 4. How Each Subsystem Uses AI

| Subsystem | Route / Service | Input Modality & Source | AI Output & Post-Processing | Offline / Error Fallback |
| :--- | :--- | :--- | :--- | :--- |
| **Project Requirements** | `/api/ai/generate-requirements`<br/>`src/services/ai/gemini.ts` | Lecturer prompt + metadata (`topic`, `difficulty`, `technologies`, `teamSize`, `courseCode`) | 12-section GitHub-flavored Markdown specification | Explicit error returned (`prompts.ts` contains a fallback template builder) |
| **Voice Project Assistant** | `/api/ai/voice-project-assistant`<br/>`src/services/ai/voice-project-assistant.ts` | Browser audio (`inlineData`, e.g., `audio/webm`) or text + live wizard form state + available depts/batches/courses | Strict JSON: `heardTranscript`, `spokenResponse`, `action`, `autoMinimize`, `suggestedStep`, `fieldUpdates` sanitized against real DB options & 100-mark sum normalization | Client instant-command matcher (`voice-assistant-commands.ts`) + retry voice prompt |
| **Group Roster Extraction** | `/api/ai/extract-groups`<br/>`src/services/ai/extract-groups.ts` | PDF/Image (`inlineData` Vision OCR) or extracted text (`unpdf`) + Supabase `students` table | Zod-validated `GeminiGroupExtractionResponseSchema` -> Priority 1 (ID), Priority 2 (Email), Priority 3 (Unambiguous Name) matching + duplicate/ambiguity blocking | `OcrRequiredError` (`422`) on sparse PDFs; deterministic regex parser helper in service |
| **Project Code Review & General Eval** | `/api/ai/review-code`<br/>`/api/ai/evaluate`<br/>`src/services/ai/code-review.ts` | **Server-fetched** GitHub files (up to 30 source files, 15k chars/file), branches, commits, rubric, & requirements | Structured JSON (`temperature: 0.2`) citing file paths, functions, line ranges, commits; scores clamped `[0, maxMarks]` & summed in TypeScript | Requires live key & verifiable GitHub repo (`422` if GitHub cannot verify repo) |
| **ER Diagram vs. SQL Check** | `/api/ai/analyze-er-diagram`<br/>`src/services/ai/er-diagram-analysis.ts` | ER submission metadata + **server-fetched** `.sql` DDL files from GitHub | Zod-validated (`erDiagramAnalysisResponseSchema`) issue list, normalization checks, & criterion scores clamped/summed server-side | Requires live key & linked GitHub repo |
| **Similarity & Viva Integrity** | `/api/ai/check-similarity`<br/>`src/services/ai/similarity-checker.ts` | GitHub archives (`downloadGitHubRepoToTemp` via server token) or quiz answers | 1) Token-normalized **Winnowing k-gram** fingerprinting + commit forensics (local)<br/>2) Gemini classifies flagged pairs (`likely_copied`, `shared_boilerplate`, `coincidental_structure`) & generates 3 **viva questions** per target | Full Winnowing + heuristic commit risk profile still returned if Gemini is unavailable |
| **Marks Sheet Narratives** | `/api/ai/generate-marks-report`<br/>`src/services/ai/marks-report.ts` | Finalized/provisional marks, criteria, commits, & deliverables (capped at 20 targets per prompt) | JSON executive overview & formal criterion remarks **without altering numeric marks** | `buildDeterministicMarksReport()` computes grades (`A+`..`F`), standings, and narratives locally |
| **Quiz PDF Scanner** | `/api/ai/scan-quiz-pdf` | Uploaded PDF extracted via `unpdf` (up to 18,000 chars) | JSON verifying valid CS coding questions (`valid: true/false`), sequential prompts, marks, & starter code | Strict regex fallback only when coding keywords + explicit `Question N` markers exist; rejects non-exam PDFs (`422`) |
| **Quiz Evaluator** | `/api/ai/evaluate-quiz` | Quiz questions, lecturer evaluation instructions (strict or pattern-lenient), & student answers | JSON per-question marks, errors, remarks, and optimal reference `modelAnswer` | Adaptive rule-based evaluator honoring lecturer leniency keywords |
| **Code Error Tutor** | `/api/ai/diagnose-error`<br/>`src/services/ai/code-tutor.ts` | Language (`C`, `Java`, `Python`), multi-file source code, exit code, & compiler stderr | Zod-validated `CodeDiagnosisSchema` (`errorSummary`, `teachingExplanation`, `bugs[]` with line numbers, `correctedCode`, `keyTakeaway`) | Regex trace parser (`gcc`, Python traceback, `javac`) extracts line numbers & errors offline |
| **Multilingual Summaries & Docs** | `/api/ai/project-summary`<br/>`/api/ai/translate-document` | Project spec text or original stored file (`PDF` via `unpdf`, `DOCX` via `zlib`, `TXT`, or `inlineData` Vision for scanned PDFs/images) | English (`en`), Sinhala (`si` / `සිංහල`), or Tamil (`ta` / `தமிழ்`) summary or full translation | Pre-translated Sinhala/Tamil/English fallback for summaries; clear HTTP error for missing file/key on full doc translation |
| **Docker Entrypoint Detection** | `/api/docker/run`<br/>`src/services/ai/detect-entrypoint.ts` | Downloaded repo file tree, manifests (`pom.xml`, `package.json`, etc.), and candidate main snippets | JSON `DetectedRunPlan` (`language`, `runtimeMode`, `sourceRoot`, `entrypoint`, `needsDatabase`, `exposedPort`) | `<1ms` heuristic detector runs first for unambiguous repos and serves as fallback |

---

## 5. Key Architectural & Security Guarantees

1. **Zero Client-Side Secret Exposure:**
   - All privileged AI, database service-role, GitHub token, session-signing, and system-owner secrets are strictly server-only (`src/services/**`, `src/lib/**`, `src/app/api/**`) and are never exposed in client bundles.
   - `scripts/test-integration-review.ts` automatically scans every `.ts`/`.tsx` file in `src/` to verify the privileged database service key never has a `NEXT_PUBLIC_` prefix and `"use client"` files never import `@/lib/supabase/admin`.
2. **Evidence Integrity (Anti-Spoofing):**
   - `/api/ai/review-code` and `/api/ai/analyze-er-diagram` explicitly ignore browser-provided source files or SQL payloads and re-fetch source code and `.sql` schemas directly from GitHub on the server using the server-side GitHub token when configured.
3. **Deterministic Grading Authority:**
   - Gemini outputs are validated with **Zod** (`extract-groups`, `er-diagram-analysis`, `code-tutor`) or strict JSON parsing, individual criterion scores are clamped to `[0, maxMarks]`, and total marks are always calculated in server TypeScript code.
4. **Stateless Cryptographic Session Layer:**
   - Login routes issue `httpOnly`, `SameSite=Lax` cookies (`unicodetrack_session`) signed with HMAC-SHA256 via Web Crypto (`src/lib/auth/session.ts`), verified in Edge Middleware (`src/middleware.ts`) before any `/dashboard/*` page renders.
5. **Graceful Degradation Under Key/Network Outages:**
   - Every Gemini call is bounded by a `Promise.race` timeout (`4.5s`–`45s`) and cascades across up to 6 models before falling back to local parsers/rules where safe, preventing cascading UI hangs.
