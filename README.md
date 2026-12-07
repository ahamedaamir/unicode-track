<div align="center">

  <img src="docs/assets/unicode-track-logo.webp" alt="UniCodeTrack AI logo" width="760" />

  <h1>UniCodeTrack AI</h1>
  <p><strong>Build · Track · Evaluate</strong></p>
  <p>An AI-assisted academic project management and coding assessment platform for universities.</p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-16-black?logo=next.js" alt="Next.js" />
    <img src="https://img.shields.io/badge/TypeScript-5-blue?logo=typescript" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?logo=supabase" alt="Supabase" />
    <img src="https://img.shields.io/badge/Google-Gemini-4285F4?logo=google" alt="Google Gemini" />
    <img src="https://img.shields.io/badge/Docker-Sandbox-2496ED?logo=docker" alt="Docker" />
  </p>
</div>

---

## Platform at a glance

UniCodeTrack AI brings project setup, student collaboration, code execution, and academic assessment into one connected workspace.

**Explore the platform:** follow the workflow below, then visit the dedicated AI Features section to see the AI-powered tools grouped together.

<p align="center">
  <img src="docs/assets/01-platform-overview-workspace.png" alt="UniCodeTrack AI landing page" width="900" />
</p>


---

## Contents

- [About UniCodeTrack AI](#about-unicodetrack-ai)
- [The problem we address](#the-problem-we-address)
- [How the platform works](#how-the-platform-works)
- [Main features](#main-features)
- [AI capabilities](#ai-capabilities)
  - [AI features in action](#ai-features-in-action)
- [Technology stack](#technology-stack)
- [Architecture](#architecture-at-a-glance)
- [Supported coding workflows](#supported-coding-workflows)
- [User roles](#user-roles)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Testing and verification](#testing-and-verification)
- [Current development status](#current-development-status)
- [Team and development workflow](#team-alogorythm)

---

## About UniCodeTrack AI

Managing a university software project often involves many separate tasks: sharing project briefs, forming student groups, collecting submissions, checking GitHub repositories, running code, and awarding marks. When these tasks happen in different tools, tracking progress and evaluating each group's contribution becomes difficult.

**UniCodeTrack AI brings these academic project workflows together in one university-focused platform.**

It connects university administrators, lecturers, and students through faculty-scoped workspaces. Lecturers can create individual or group coding projects, collect deliverables, inspect GitHub activity, run submitted projects in an isolated Docker environment, and use Google Gemini to assist with rubric-based assessment. The platform also includes live practical coding quizzes and student code-learning support.

> **Our goal:** Make academic software projects easier to organize, easier to monitor, and fairer to evaluate.

## The problem we address

- Project information and submission requirements can be scattered across documents and messaging platforms.
- Creating student groups from class lists or PDFs can take time.
- Lecturers may need to manually download repositories, configure environments, and inspect code.
- GitHub activity can be difficult to review across many groups.
- Practical coding assessments and feedback require significant lecturer time.

UniCodeTrack AI aims to reduce this workload while keeping lecturers in control of academic decisions.

## How the platform works

The platform follows a simple journey: set up the university, create a project, let students work, and review the submitted work.

### 1. University and faculty setup

1. A university administrator registers a university and faculty.
2. The administrator creates the faculty's departments and courses.
3. The administrator creates lecturer and student accounts.
4. Lecturers and students sign in using the accounts provisioned for them.
5. Records and access are scoped to the relevant university/faculty.

Newly provisioned lecturer and student accounts use an initial password and are required to change it after their first sign-in.

### 2. Lecturer creates a project

The lecturer enters the project information and defines how the work will be assessed.

<p align="center">
  <img src="docs/assets/03-lecturer-create-project-details.png" alt="Lecturer creates project details" width="900" />
</p>

<p align="center">
  <img src="docs/assets/04-lecturer-evaluation-rubric-criteria.png" alt="Project requirements and marking criteria" width="900" />
</p>

A lecturer creates a project by configuring:

- Project title and description.
- Department, student batch, and course.
- Individual or group project type.
- Project specification document.
- Start and end dates.
- Assessment criteria and marks.
- Required deliverables and their submission windows.

For group projects, the lecturer can upload a student-group list. Gemini extracts the group and member information from supported PDFs, images, or text. The system then attempts to match the extracted students with registered student records. Ambiguous, missing, or duplicate matches are flagged for lecturer review rather than silently assigned.

### 3. Students complete their projects

Students use their workspace to find assigned projects, collaborate with group members, and submit the required deliverables.

<p align="center">
  <img src="docs/assets/07-student-my-projects.png" alt="Student my projects page" width="900" />
</p>

<p align="center">
  <img src="docs/assets/06-student-workspace-dashboard.png" alt="Student workspace dashboard" width="900" />
</p>

<p align="center">
  <img src="docs/assets/08-student-group-and-checklist.png" alt="Student group workspace and checklist" width="900" />
</p>

<p align="center">
  <img src="docs/assets/09-student-deliverables-submission.png" alt="Student deliverables submission" width="900" />
</p>

When the project becomes available, assigned students can:

- View the project brief and schedule.
- See their assigned group members, where applicable.
- Submit the deliverables enabled by the lecturer.
- Provide a GitHub repository link.
- Upload project documents such as proposals, ER diagrams, and final reports.
- Use AI tools to summarize or translate project specifications into Sinhala or Tamil. See [AI features in action](#ai-features-in-action) for examples.

### 4. Lecturer runs and reviews submitted projects

Lecturers can inspect repository activity and run supported submissions in the Docker-based execution environment.

<p align="center">
  <img src="docs/assets/12-lecturer-docker-run-console.png" alt="Lecturer Docker run console" width="900" />
</p>

<p align="center">
  <img src="docs/assets/13-docker-sandbox-live-gui.png" alt="Docker sandbox live GUI" width="900" />
</p>

When students connect a GitHub repository, lecturers can inspect repository files and development activity, including branches and commits. The platform can download a repository into its execution environment so the lecturer can run and inspect the submitted project.

The lecturer defines the assessment rubric when creating the project. Gemini can then assist with evaluating the submitted work against those lecturer-defined criteria. The lecturer can review the evidence, adjust marks, and finalize the assessment. Marks reports can be exported as PDF documents.


### 5. Lecturer runs practical coding quizzes

Lecturers can create a practical quiz by uploading a question paper, choosing supported quiz settings, and opening a live quiz session. The system generates a four-digit join code for eligible students.

Gemini can extract coding questions from the uploaded PDF. Students join the session, complete the questions within the time limit, and submit their answers. Gemini-assisted evaluation provides question-level marks and explanations of errors. Lecturers can review results and export marks.

---

## Main features

The platform combines academic administration, project collaboration, code execution, and assessment in one place.

| Feature | What it does |
|---|---|
| University/faculty workspaces | Separates institutional data and user access by faculty |
| Academic administration | Manage departments, courses, lecturers, and students |
| Project creation | Configure project details, batches, courses, schedules, rubrics, and deliverables |
| AI group extraction | Extract group lists from PDFs, images, or text and match them to registered students |
| Student project workspace | View assigned projects, group members, schedules, and submissions |
| GitHub integration | Inspect repository files, branches, commits, and contribution activity |
| Docker project runner | Run supported student projects in an isolated container environment |
| AI-assisted evaluation | Review code and submissions against lecturer-defined criteria |
| ER diagram analysis | Compare submitted ER diagram information with SQL definitions from a linked repository |
| Academic integrity support | Identify code similarity signals and generate viva questions for lecturer follow-up |
| Live coding quizzes | Run timed practical quizzes using a four-digit session code |
| AI Code Error Tutor | Explain common C, Java, and Python errors and suggest corrections |
| Sinhala and Tamil support | Summarize and translate project documents for students |
| PDF reports | Generate marks reports for lecturer review and record keeping |

## AI capabilities

Google Gemini is integrated through a server-side AI service layer. It is used for tasks such as:

- Extracting student groups from uploaded documents.
- Generating project requirements from lecturer input.
- Assisting with code review and rubric-based project evaluation.
- Analyzing ER diagrams against repository SQL definitions.
- Extracting coding questions from quiz PDFs.
- Evaluating practical quiz answers and explaining mistakes.
- Producing code-error explanations and corrected examples.
- Summarizing and translating project documents.
- Supporting project creation through a voice assistant.
- Helping identify potentially similar submissions and generating viva questions.

### AI features in action

The screenshots below show the AI-assisted capabilities in the order users encounter them.

#### AI voice project assistant

Lecturers can use the voice assistant to help create project details through a guided conversation.

<p align="center">
  <img src="docs/assets/02-ai-voice-project-assistant.png" alt="AI voice project assistant helping a lecturer create a project" width="900" />
</p>

#### AI student-group extraction

Gemini extracts student names and group structure from uploaded documents. The extracted information is matched against registered student records for lecturer review.

<p align="center">
  <img src="docs/assets/05-lecturer-ai-group-extraction.png" alt="AI-extracted student groups in the lecturer workspace" width="900" />
</p>

#### AI document translation

Students can use AI support to understand project specifications in Sinhala and Tamil.

<details>
  <summary>View Sinhala translation example</summary>
  <p align="center">
    <img src="docs/assets/10-document-translation-sinhala.png" alt="Project document translated into Sinhala" width="850" />
  </p>
</details>

<details>
  <summary>View Tamil translation example</summary>
  <p align="center">
    <img src="docs/assets/11-document-translation-tamil.png" alt="Project document translated into Tamil" width="850" />
  </p>
</details>

#### AI-assisted evaluation and marks

Gemini assists with evaluating submitted work against the lecturer's rubric. The lecturer reviews the evidence and remains responsible for final marks.

<p align="center">
  <img src="docs/assets/14-lecturer-evaluations-and-marks.png" alt="Lecturer review of AI-assisted evaluation and marks" width="900" />
</p>

### Responsible AI-assisted assessment

AI-generated marks are **recommendations for lecturer review**, not an automatic replacement for academic judgement.

The application validates structured AI responses, checks criterion scores against their maximum marks, and calculates totals in application code. Lecturers retain the ability to review and adjust marks before finalization. Similarity indicators are intended to support further review, not to make automatic misconduct decisions.

## Technology stack

The application uses the following technologies:

| Area | Technologies |
|---|---|
| Frontend | Next.js App Router, React, TypeScript |
| Styling and UI | Tailwind CSS, Lucide React |
| Backend | Next.js Route Handlers and Middleware |
| Database | Supabase PostgreSQL |
| Authentication and access | Application sessions, role checks, PostgreSQL Row-Level Security |
| File storage | Supabase Storage |
| AI | Google Gemini API using `@google/genai` |
| Source control integration | GitHub REST API |
| Code execution | Docker-based runner and local compiler/runtime support |
| Document processing | `unpdf`, document parsing utilities |
| Charts | Recharts |

## Architecture at a glance

```mermaid
flowchart TD
    A[University Admin / Lecturer / Student] --> B[Next.js Web Application]
    B --> C[Next.js API and Session Layer]
    C --> D[(Supabase PostgreSQL, Auth and Storage)]
    C --> E[Google Gemini AI Services]
    C --> F[GitHub API]
    C --> G[Docker Execution Runner]
    D --> B
    E --> C
    F --> C
    G --> C
```

**Security boundaries:** Gemini credentials, privileged database credentials, GitHub tokens, and session-signing secrets are kept on the server. Browser requests are handled through application APIs and database access policies.

## Supported coding workflows

- **Practical quiz and standalone code playground:** C, Java, and Python.
- **Docker project evaluation:** The runner includes support for multiple project types and runtime modes. Actual execution depends on the repository structure, dependencies, and runner configuration.
- **Web projects:** The runner is designed to support supported Node.js and web application workflows, including Next.js projects.

Docker is required for the container-based project evaluation workflow. The standalone code playground uses the relevant local compiler/runtime tools.

## User roles

| Role | Main responsibilities |
|---|---|
| Site Owner | Onboard and manage university/faculty tenants and platform-level settings |
| University/Faculty Admin | Manage departments, courses, lecturers, and students within the faculty |
| Lecturer | Create projects and quizzes, monitor submissions, inspect GitHub activity, and assess student work |
| Student | Access assigned projects, submit deliverables, connect repositories, and participate in quizzes |

## Getting started

### Prerequisites

Install the following before running the application:

- Node.js 20 or later
- npm
- Git
- A Supabase project
- A Google Gemini API key
- Docker Desktop (for Docker-based project execution)
- Relevant local compilers/runtimes if you plan to use the standalone code playground:
  - GCC for C
  - JDK for Java
  - Python 3 for Python

An optional GitHub access token can be configured for higher API rate limits and access to private repositories.

### 1. Clone the repository

Replace the URL below with the repository URL provided by your team:

```bash
git clone <YOUR_REPOSITORY_URL>
cd <YOUR_PROJECT_FOLDER>
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env.local` file in the project root. Use the project's `.env.example` as the source of truth for the exact variable names required by your current checkout.

At minimum, configure the public Supabase connection values:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Also configure the private server-side credentials required by the project, including:

- Google Gemini API key
- Supabase service-role key
- Session-signing secret
- Site-owner authentication secret
- Optional GitHub access token

**Important:** Use the exact private variable names shown in `.env.example` and the relevant server configuration. Never add private secrets to `NEXT_PUBLIC_` variables, commit `.env.local`, or share credentials in screenshots or public repositories.

### 4. Set up the database

1. Open the Supabase project.
2. Go to the SQL Editor.
3. Run `supabase/full_schema_setup.sql`.
4. Apply the SQL migrations in `supabase/migrations/` in chronological order.
5. Confirm that the required private storage buckets are configured.
6. Add seed data only if needed for your development environment.

Use the schema and migrations from the same version of the repository. Do not apply migrations out of order.

### 5. Build the Docker runner

Make sure Docker Desktop is running, then execute this command from the project root:

```bash
docker build -t unicodetrack-runner:latest -f docker/runner.Dockerfile .
```

### 6. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 7. Verify the application

The project includes an integration and security review script. Run:

```bash
npx tsx scripts/test-integration-review.ts
npx tsc --noEmit
npm run build
```

Run the lint command as part of your quality checks:

```bash
npm run lint
```

See the current test and verification section below for the recorded results from the documented project snapshot.

---

## Project structure

The main application code is organized approximately as follows:

```text
unicode-track-ai/
├── docs/
│   └── assets/
│       ├── 01-platform-overview-workspace.png
│       ├── 02-ai-voice-project-assistant.png
│       └── ... (through 14-lecturer-evaluations-and-marks.png)
├── docker/
│   └── runner.Dockerfile
├── scripts/
│   └── test-integration-review.ts
├── supabase/
│   ├── full_schema_setup.sql
│   ├── seed.sql
│   └── migrations/
└── src/
    ├── app/
    │   ├── (auth)/
    │   ├── (public)/
    │   ├── UniCodeAdmin/
    │   ├── dashboard/
    │   └── api/
    │       ├── academic/
    │       ├── ai/
    │       ├── auth/
    │       ├── code/
    │       ├── docker/
    │       ├── github/
    │       ├── hackathons/
    │       ├── notifications/
    │       ├── projects/
    │       ├── quizzes/
    │       └── system-admin/
    ├── components/
    ├── context/
    ├── lib/
    ├── services/
    │   ├── ai/
    │   └── github/
    └── types/
```

## Testing and verification

The following results are recorded in the supplied project documentation for that project snapshot:

| Check | Recorded result |
|---|---|
| Integration and security review script | 21 passed, 0 failed |
| TypeScript check (`npx tsc --noEmit`) | Passed |
| Production build (`npm run build`) | Passed |
| ESLint (`npm run lint`) | Not passing at that snapshot: 670 problems (377 errors and 293 warnings) |

These are historical recorded results, not a guarantee that the current checkout has the same results. Re-run the commands above after making changes.

## Current development status

The core academic workflows documented above include university/faculty administration, project management, GitHub integration, AI-assisted evaluation, code execution, and practical quizzes.

The **Hackathon Management** area is under development and requires final end-to-end verification. Its presence in the codebase should not be interpreted as a fully verified production workflow.

## Team ALOGORYTHM

Built by **ALOGORYTHM**.

| Team member |
|---|
| Aamir |
| Razim |
| Aysha |

## Development workflow

The team uses Git branches to organize development. The documented branch roles are:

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

## Roadmap

- [x] Faculty-scoped university administration
- [x] Lecturer and student account workflows
- [x] Academic project creation and assignment
- [x] Group extraction and student matching assistance
- [x] GitHub repository inspection
- [x] AI-assisted project and quiz evaluation workflows
- [x] Docker-based project execution workflow
- [x] Practical coding quiz workflow
- [ ] Complete end-to-end verification of hackathon management
- [ ] Continue improving automated tests, lint quality, and deployment readiness

The roadmap reflects the documented implementation snapshot and should be updated as features change.

## Contributing

Contributions from the team are welcome. Before opening a pull request:

1. Keep changes focused and use the team's branch workflow.
2. Run the relevant type checks and tests.
3. Never commit API keys, passwords, private tokens, or `.env.local`.
4. Include clear notes for database schema or migration changes.

## License

This project is developed by Team ALOGORYTHM. A formal open-source license has not yet been specified.

---

<div align="center">

  **UniCodeTrack AI**

  *Build · Track · Evaluate*

  <sub>Helping universities manage software projects with clarity, evidence, and AI assistance.</sub>

</div>
