<div align="center">

  <img src="docs/assets/unicode-track-logo.webp" alt="UniCodeTrack AI logo" width="760" />

  <h1>UniCodeTrack AI</h1>
  <p><strong>BUILD · TRACK · EVALUATE</strong></p>
  <p><em>AI-powered academic project management, coding assessment, and hackathon platform</em></p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-App_Router-black?logo=next.js" alt="Next.js" />
    <img src="https://img.shields.io/badge/TypeScript-blue?logo=typescript" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?logo=supabase" alt="Supabase" />
    <img src="https://img.shields.io/badge/Google-Gemini-4285F4?logo=google" alt="Google Gemini" />
    <img src="https://img.shields.io/badge/Docker-Execution-2496ED?logo=docker" alt="Docker" />
  </p>
</div>

---

## 1. About the project

**UniCodeTrack AI** is a university-focused platform that brings academic software project management, student collaboration, GitHub monitoring, practical coding assessments, and AI-assisted evaluation into one workspace.

Universities often manage project briefs, student groups, submissions, repositories, quizzes, and marks using separate tools and manual processes. UniCodeTrack AI aims to make these workflows more organized and transparent while reducing repetitive work for lecturers.

The platform connects university administrators, lecturers, and students through faculty-scoped workspaces. Lecturers can create individual or group projects, collect deliverables, inspect GitHub activity, run supported projects in Docker, and use Google Gemini to assist with rubric-based assessment.

**Our mission:** Help universities build, track, and evaluate student software projects with clarity, evidence, and responsible AI assistance.

## 2. The problem we address

- Project instructions and submissions can be scattered across documents and messaging platforms.
- Forming student groups from class lists or PDFs can be time-consuming.
- Lecturers may need to manually download repositories, configure environments, and inspect code.
- Reviewing contributions across many GitHub repositories can be difficult.
- Practical coding assessments and detailed feedback require significant time.
- Organizing academic projects and hackathon activities across different groups can become complex.

UniCodeTrack AI brings these activities together in a centralized academic workspace.

## 3. How it works

### 3.1 University and faculty setup

1. A university administrator registers a university and selects its faculty.
2. The administrator creates departments and courses for that university-faculty workspace.
3. The administrator creates lecturer and student accounts.
4. Lecturers and students sign in using the accounts created for them.
5. User records and access are associated with the relevant university and faculty.

### 3.2 Lecturer creates a project

Lecturers can create projects manually or use the newly implemented **AI Voice Project Assistant**.

#### AI Voice Project Assistant

The assistant provides a conversational way to create an academic project:

1. The lecturer starts the voice-assisted project creation flow.
2. The assistant speaks with the lecturer and asks for the information needed to configure the project.
3. It listens to the lecturer's spoken responses and helps populate project details.
4. It can help set the project schedule, including starting and ending times, based on the lecturer's instructions.
5. The lecturer can review the generated project details and make changes before publishing.

The assistant is designed to make project setup more natural and reduce the amount of manual form filling.

> **Development status:** The voice-assisted project creation feature has been newly implemented and is working. It is currently under testing, so its behaviour and reliability are still being validated.

#### Project configuration

A lecturer can configure:

- Project title and description.
- Department, student batch, and course.
- Individual or group project type.
- Project specification PDF.
- Project starting and ending date/time.
- Assessment criteria and marks for each criterion.
- Required deliverables and submission settings.

For group projects, the lecturer can upload a group-list PDF, image, or text. Gemini extracts group and member information. The application attempts to match extracted students with registered student records. Ambiguous, missing, or duplicate matches can be flagged for lecturer review.

### 3.3 Students complete projects

When the scheduled project becomes available, assigned students can:

- View the project brief, schedule, and requirements.
- See their assigned group members, when it is a group project.
- Submit the deliverables enabled by the lecturer.
- Add a GitHub repository link.
- Upload documents such as project proposals, ER diagrams, and final reports.
- Access supported AI document summaries and translations.

### 3.4 Lecturer monitors and evaluates projects

When a student or group provides a GitHub repository link, lecturers can inspect repository content and development activity, including branches and commits.

The platform can download supported repositories into its Docker execution environment so lecturers can run and inspect submitted projects from within the platform.

The lecturer defines the assessment rubric when creating the project. Gemini assists with evaluating submitted work against those lecturer-defined criteria. The lecturer can inspect the evaluation, review evidence, adjust marks, and finalize results. Marks reports can be generated as PDF documents.

### 3.5 Live practical coding quizzes

Lecturers can create practical quizzes by uploading a question-paper PDF and configuring quiz settings.

1. Gemini extracts supported coding questions from the PDF.
2. The lecturer reviews the generated questions and starts the quiz.
3. A four-digit session code is shown to eligible students.
4. Students join the live quiz and answer within the configured time.
5. Gemini assists in evaluating each student's answers and explaining syntax or logic mistakes.
6. Lecturers can review the results and marks.

## 4. Main features

| Feature | Description |
|---|---|
| University and faculty workspaces | Organize institutional data and access by university and faculty |
| Academic administration | Manage departments, courses, lecturers, and students |
| AI voice-assisted project creation | Conversational assistant listens, asks setup questions, and helps configure project details and schedule times; currently under testing |
| Academic project management | Create individual or group projects with batches, courses, schedules, rubrics, and deliverables |
| AI group extraction | Extract group lists from PDFs, images, or text and match members to registered students |
| Student project workspace | View assigned projects, group members, schedules, and submissions |
| GitHub integration | Inspect repository files, branches, commits, and contribution activity |
| Docker project runner | Run supported student projects in a containerized environment |
| AI-assisted project evaluation | Review code and submissions against lecturer-defined assessment criteria |
| ER diagram analysis | Analyze submitted ER diagrams against SQL definitions available in a linked repository |
| Similarity and viva support | Identify potential code-similarity signals and prepare viva questions for lecturer review |
| Live coding quizzes | Run timed practical quizzes using a four-digit session code |
| AI Code Error Tutor | Explain supported C, Java, and Python errors and suggest corrections |
| Document assistance | Summarize and translate supported project documents into English, Sinhala, or Tamil |
| PDF marks reports | Generate assessment reports for lecturer review |

## 5. Google Gemini AI integration

Google Gemini is integrated through a centralized server-side AI service layer using Google's `@google/genai` SDK.

Gemini is used for tasks including:

- Conversational voice-assisted project creation.
- Extracting student groups and members from uploaded documents.
- Generating structured project requirements.
- Reviewing source code and assisting with rubric-based evaluation.
- Analyzing ER diagram submissions against repository SQL definitions.
- Extracting coding questions from quiz PDFs.
- Evaluating practical quiz answers and explaining mistakes.
- Diagnosing code errors and suggesting corrections.
- Summarizing and translating project documents.
- Generating marks-report explanations.
- Supporting code-similarity review and viva-question generation.
- Helping detect project entry points and runtime requirements.

### 5.1 Gemini models configured in the project

The supplied AI integration architecture documents the following default model priority chain:

| Priority | Model ID | Configured purpose |
|---:|---|---|
| 1 | `gemini-3.1-flash-lite` | Default fast, low-latency model |
| 2 | `gemini-3.6-flash` | Fallback model |
| 3 | `gemini-3.5-flash-lite` | Fallback model |
| 4 | `gemini-3.5-flash` | Fallback model |
| 5 | `gemini-3.7-flash` | Fallback model |
| 6 | `gemini-3.8-flash` | Final model in the documented default chain |

Some AI features define their own model preferences and timeout settings. For example:

- **Voice Project Assistant:** Uses a feature-specific chain, with separate preferences for audio input and text-only requests.
- **Marks Report Generator:** Uses a specialized chain and output-token limit.
- **Docker Entrypoint Detector:** Uses a specialized chain, while deterministic repository checks handle clear cases first.

The shared Gemini client attempts models in priority order when a request fails, times out, or encounters an unavailable model. The configured model IDs reflect the supplied project architecture; actual availability depends on the Google AI API project and Google's current model access. Verify model availability and quotas in your own Google AI environment before deployment.

### 5.2 Responsible AI-assisted assessment

AI-generated evaluation is intended to **assist lecturers, not replace academic judgement**.

- The lecturer defines the criteria and maximum marks.
- AI responses are validated before being used by the application.
- Criterion scores are constrained to their configured mark ranges.
- Total marks are calculated by application logic.
- Lecturers can review and adjust marks before finalizing results.
- Similarity indicators support further investigation and are not automatic misconduct decisions.

## 6. Technology stack

| Area | Technologies |
|---|---|
| Frontend | Next.js App Router, React, TypeScript |
| Styling and UI | Tailwind CSS, shadcn/ui, Lucide React |
| Backend | Next.js Route Handlers and Middleware |
| Database | Supabase PostgreSQL |
| Authentication and access | Application sessions, role checks, PostgreSQL Row-Level Security |
| File storage | Supabase Storage |
| AI integration | Google Gemini API, `@google/genai` |
| Voice interaction | Browser audio input with Gemini-powered voice assistant |
| Version control integration | GitHub REST API |
| Code execution | Docker-based runner and local compiler/runtime support |
| Document processing | `unpdf` and document parsing utilities |
| Charts | Recharts |
| Development IDE | Google Antigravity |
| Source control | Git and GitHub |

## 7. System architecture

```mermaid
flowchart TD
    U[University Admin / Lecturer / Student] --> WEB[Next.js Web Application]
    WEB --> AUTH[Session and Access Layer]
    AUTH --> API[Next.js API Routes]
    API --> DB[(Supabase PostgreSQL and Storage)]
    API --> AI[Central Gemini AI Service]
    API --> GH[GitHub REST API]
    API --> DOCKER[Docker Execution Runner]
    AI --> API
    GH --> API
    DOCKER --> API
    DB --> WEB
```

### Server-side security

Sensitive credentials are kept on the server. Browser components do not directly receive privileged Gemini, GitHub, session-signing, or Supabase service-role secrets. Requests that need privileged operations pass through Next.js server routes and the application's access-control layer.

## 8. Supported coding workflows

- **Standalone coding and practical quizzes:** C, Java, and Python.
- **Docker-based project execution:** Supports configured project types and runtime modes. Execution depends on repository structure, dependencies, and runner configuration.
- **Web application projects:** The runner is designed for supported Node.js and web application workflows, including Next.js projects.

Docker Desktop is required for local container-based project execution. The standalone code playground also requires the relevant compiler or runtime tools.

## 9. User roles

| Role | Responsibilities |
|---|---|
| Site Owner | Manage platform-level settings and university/faculty onboarding |
| University/Faculty Admin | Manage departments, courses, lecturers, and students within the faculty |
| Lecturer | Create projects manually or with the AI voice assistant, create quizzes, monitor submissions, inspect GitHub activity, and evaluate student work |
| Student | Access assigned projects, collaborate with group members, submit deliverables, connect repositories, and participate in quizzes |

## 10. Getting started

### Prerequisites

Install the following:

- Node.js 20 or later
- npm
- Git
- A Supabase project
- A Google Gemini API key
- Docker Desktop (for Docker-based project execution)
- Relevant local compilers/runtimes if using the standalone code playground:
  - GCC for C
  - JDK for Java
  - Python 3 for Python

An optional GitHub access token can be configured for API rate limits and private repository access, according to the application's supported configuration.

### 10.1 Clone the repository

Replace the URL and folder name with the repository details for your checkout.

```bash
git clone https://github.com/ahamedaamir/unicode-track.git
cd unicode-track
```

### 10.2 Install dependencies

```bash
npm install
```

### 10.3 Configure environment variables

Create a `.env.local` file in the project root. Use the repository's `.env.example` as the source of truth for the exact environment variable names.

The public Supabase connection values typically include:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Configure the private server-side credentials required by your checkout, including the Gemini API key, Supabase service-role key, session-signing secret, site-owner authentication secret, and optional GitHub access token.

> **Security:** Never put private credentials in `NEXT_PUBLIC_` variables. Never commit `.env.local`, API keys, passwords, or private tokens to GitHub.

### 10.4 Set up the database

1. Open your Supabase project.
2. Open the SQL Editor.
3. Apply the database setup SQL and migrations included in the repository.
4. Apply migrations in the correct chronological order.
5. Confirm that required storage buckets and access policies are configured.
6. Add seed data only if needed for your development environment.

Use the schema and migrations from the same version of the repository. Check the current repository files for the exact setup SQL filename and migration order.

### 10.5 Build the Docker runner

If your checkout includes the documented Docker runner file, start Docker Desktop and run:

```bash
docker build -t unicodetrack-runner:latest -f docker/runner.Dockerfile .
```

### 10.6 Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 10.7 Run project checks

The supplied project architecture documents an integration/security review script and TypeScript/build checks. Run the commands supported by your current checkout:

```bash
npx tsx scripts/test-integration-review.ts
npx tsc --noEmit
npm run build
npm run lint
```

## 11. Development environment

The team used **Google Antigravity** as its AI-assisted development IDE while building UniCodeTrack AI.

Git and GitHub were used for source control and collaborative development. Antigravity is a development tool, not a runtime dependency: contributors can use another compatible IDE or code editor.

## 12. Project structure

The following is a high-level view of the application's main areas. Exact folders may evolve during development.

```text
unicode-track-ai/
├── docker/
├── public/
├── scripts/
├── supabase/
│   ├── migrations/
│   └── seed.sql
└── src/
    ├── app/
    │   ├── (auth)/
    │   ├── (public)/
    │   ├── dashboard/
    │   └── api/
    │       ├── ai/
    │       ├── auth/
    │       ├── docker/
    │       ├── github/
    │       ├── projects/
    │       └── quizzes/
    ├── components/
    ├── context/
    ├── lib/
    ├── services/
    │   ├── ai/
    │   └── github/
    └── types/
```

## 13. Current development status

The academic project-management workflow, GitHub integration, AI-assisted evaluation, Docker execution workflow, and practical coding quiz features are part of the documented project implementation.

The **AI Voice Project Assistant** has been newly implemented and is working, but remains under testing.

The **Hackathon Management** module is currently under development and should be considered subject to end-to-end verification before being described as production-ready.

## 14. Team ALOGORYTHM

Built with dedication by **ALOGORYTHM**.

| Team member |
|---|
| Aamir |
| Razim |
| Aysha |

## 15. Development workflow

The team uses Git branches to organize collaborative development.

| Branch | Purpose |
|---|---|
| `main` | Stable, production-ready code |
| `develop` | Shared integration branch |
| `aamir` | Aamir's development branch |
| `razim` | Razim's development branch |
| `aysha` | Aysha's development branch |

Typical workflow:

1. Work on your assigned branch.
2. Commit and push your changes.
3. Open a pull request into `develop`.
4. Test the integrated changes.
5. Merge verified changes into `main`.

## 16. Roadmap

- [x] University and faculty administration
- [x] Lecturer and student account workflows
- [x] Academic project creation and assignment
- [x] AI-assisted group extraction and student matching
- [x] GitHub repository inspection
- [x] AI-assisted project evaluation
- [x] Docker-based project execution workflow
- [x] Practical coding quiz workflow
- [x] AI voice-assisted project creation (implemented; testing in progress)
- [ ] Complete end-to-end verification of hackathon management
- [ ] Expand automated test coverage and improve lint quality
- [ ] Continue improving deployment readiness and operational monitoring

The roadmap reflects the current documented development snapshot and should be updated as implementation changes.

## 17. License

This project is developed by Team ALOGORYTHM. A formal open-source license has not yet been specified.

---

<div align="center">

  <h3>UniCodeTrack AI</h3>
  <strong>BUILD · TRACK · EVALUATE</strong>
  <p><em>Bringing academic software projects, collaboration, and AI-assisted evaluation together.</em></p>

</div>
