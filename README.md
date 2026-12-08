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

## Platform preview

The screenshots below use the supplied numbered filenames and follow the platform workflow: overview, lecturer project setup, student project work, document support, Docker execution, and assessment.

### Application and lecturer workspace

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

Universities often manage project briefs, student groups, submissions, GitHub repositories, practical assessments, and marks using separate tools and manual processes. This can make it difficult for lecturers to follow student progress and assess each group's actual contribution.

**UniCodeTrack AI brings these workflows into one university-focused platform.**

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

### 1. University and faculty setup

1. A university administrator registers a university and faculty.
2. The administrator creates the faculty's departments and courses.
3. The administrator creates lecturer and student accounts.
4. Lecturers and students sign in using the accounts provisioned for them.
5. Records and access are scoped to the relevant university/faculty.

Newly provisioned lecturer and student accounts use an initial password and are required to change it after their first sign-in.

### 2. Lecturer creates and manages a project

This workflow brings project setup, group creation, student submissions, project execution, and assessment together in one place.

#### 2.1 Create the project details

The lecturer starts by entering the project information, including its title, description, department, student batch, course, project type, schedule, and required deliverables.

<p align="center">
  <img src="docs/assets/03-lecturer-create-project-details.png" alt="Lecturer enters project details" width="900" />
</p>

#### 2.2 Create a project using the AI voice assistant

Lecturers can also use the AI voice assistant to create a project without manually typing all the project information. The lecturer can provide project details through voice input and use the assistant to help prepare the project information.

<p align="center">
  <img src="docs/assets/02-ai-voice-project-assistant.png" alt="AI voice assistant for project creation" width="900" />
</p>

> **Development note:** The voice-assisted project creation feature has been tested and is still under development. Its functionality is being refined.

#### 2.3 Upload a student-group PDF and create separate groups

Instead of manually entering every group and member, the lecturer can upload a student-group list as a PDF. Gemini AI reads the document, extracts the group names and their student members, and helps create separate group workspaces in the platform. Extracted students are matched with registered student records; unclear or unmatched entries can be reviewed by the lecturer.

<p align="center">
  <img src="docs/assets/05-lecturer-ai-group-extraction.png" alt="Gemini AI extracts student groups and members from the uploaded document" width="900" />
</p>

The following is an example of the student-group PDF uploaded by the lecturer:

<p align="center">
  <img src="docs/assets/15-student-group-list-document.png" alt="Example of an uploaded student group-list PDF" width="760" />
</p>

The following screenshot shows the separate groups created from the uploaded group information:

<p align="center">
  <img src="docs/assets/14-lecturer-evaluations-and-marks.png" alt="Separate student groups created for the project" width="900" />
</p>

This saves lecturers from manually reading a group-list document and creating each group and membership one by one. It can reduce repetitive administrative work, speed up project setup, and give each group its own workspace sooner.

#### 2.4 Upload project requirements and define the marking rubric

The lecturer can upload the project-requirements PDF and configure the assessment requirements in the platform. Each requirement can be assigned a mark, with the rubric configured against a total of 100 marks. These lecturer-defined requirements and marks are then used later when evaluating the submitted projects.

<p align="center">
  <img src="docs/assets/04-lecturer-evaluation-rubric-criteria.png" alt="Lecturer defines project requirements and marks for each criterion" width="900" />
</p>

Defining the rubric before students begin helps make the expected work and assessment criteria clear. It also gives the later AI-assisted evaluation a lecturer-defined basis for reviewing each group's work.

#### 2.5 Students work in separate group workspaces

Once the project and groups are set up, students can access their own group workspace. Group members can view the project information, coordinate their work, and follow the checklist and tasks for the project.

<p align="center">
  <img src="docs/assets/08-student-group-and-checklist.png" alt="Student group workspace and project checklist" width="900" />
</p>

Students can upload the deliverables requested by the lecturer, such as project documents and other required files, through their workspace.

<p align="center">
  <img src="docs/assets/09-student-deliverables-submission.png" alt="Students submit the required project deliverables" width="900" />
</p>

Keeping group workspaces and deliverables in one platform makes it easier for students to understand what they need to submit and helps lecturers find each group's submitted work without searching across separate channels.

#### 2.6 Students translate project requirements into Sinhala or Tamil

Students can use Gemini AI to translate the project-requirements document in their workspace into Sinhala or Tamil.

<p align="center">
  <img src="docs/assets/10-document-translation-sinhala.png" alt="Project requirements translated into Sinhala" width="760" />
</p>

<p align="center">
  <img src="docs/assets/11-document-translation-tamil.png" alt="Project requirements translated into Tamil" width="760" />
</p>

This helps students understand project instructions and assessment expectations in a language they are more comfortable with. It can reduce misunderstandings about requirements and help students focus on completing the project.

#### 2.7 Lecturer reviews GitHub contributions and runs student projects locally

Students provide their GitHub repository links as part of their project submission. Using these submitted repository links, the platform fetches GitHub activity and displays the contributions made by individual group members. Lecturers can review each member's contribution to the project from one place, making it easier to monitor participation across groups without opening and checking every repository separately.

<p align="center">
  <img src="docs/assets/20-github%20contribution%20in.png" alt="GitHub contribution activity for individual members of a student group" width="900" />
</p>

This centralized contribution view helps lecturers save time, compare member activity, and get a clearer picture of how students have participated in their group's development work.

After reviewing GitHub contributions, lecturers can also inspect the submitted repository code and run supported student projects through the platform's local Docker workflow.

<p align="center">
  <img src="docs/assets/13-docker-sandbox-live-gui.png" alt="Student Java Faculty Management System running in the local Docker sandbox" width="900" />
</p>

When the lecturer chooses to run a submitted project, Gemini AI helps inspect the project to identify its programming language and required dependencies. The Docker runner then prepares and runs the project in a container on the lecturer's own desktop or laptop.

**Important — local demo, not a hosted execution service:** This is a demonstration project. Student projects are run using the lecturer's local Docker environment; they are not executed on a hosted UniCodeTrack server. The current runner has been developed for Java, Python, C, and Next.js projects. A Java Faculty Management System repository submitted as a student project has been tested running through this workflow. The Docker project runner is still being enhanced, and execution can depend on a repository's structure and dependencies.

This workflow can save lecturers time because they can inspect several groups' repositories and run their projects from one platform, rather than repeatedly downloading code, installing dependencies, and configuring separate environments manually. It also helps lecturers review the submitted code alongside the running application.

#### 2.8 Evaluate one group's project with Gemini AI

After students submit their deliverables and the project duration has ended, the lecturer can evaluate the group's work against the requirements and marking rubric defined when the project was created.

Gemini AI assists by reviewing the group's code and submitted deliverables against the lecturer's project requirements. For each requirement, it provides a suggested mark, feedback, and reasoning explaining why that mark was given. It also prepares an overall summary for the group.

<p align="center">
  <img src="docs/assets/16-ai-assisted-criterion-marks.png" alt="AI-assisted marks for individual project requirements" width="900" />
</p>

<p align="center">
  <img src="docs/assets/17-ai-evaluation-feedback.png" alt="AI evaluation feedback and reasoning for a group's project" width="900" />
</p>

The lecturer remains responsible for the final result. They can review the AI's reasoning and feedback, edit the suggested marks when necessary, and confirm the assessment. This makes the AI an assessment assistant rather than a replacement for the lecturer's academic judgement.

#### 2.9 Evaluate all groups in one action

Lecturers do not need to open and evaluate every group separately. They can use the **Evaluate Every Group** action to start Gemini-assisted evaluation for all project groups. The system assesses each group's code and deliverables against the same lecturer-defined project requirements and produces marks and feedback for the groups.

<p align="center">
  <img src="docs/assets/18-one-click-all-groups-evaluation.png" alt="Evaluate all project groups with one action" width="900" />
</p>

The lecturer can also use the **Similarity Check with AI** action to help identify cases where multiple groups may have submitted the same or similar files or links. Similarity results are indicators for lecturer review and should not be treated as an automatic finding of misconduct.

After evaluation, the platform stores the group's marks and feedback so the lecturer can review the assessment record. The following image is an example of stored evaluation results for Group 1:

<p align="center">
  <img src="docs/assets/19-group1-evaluation-feedback-example.png" alt="Example of saved Group 1 marks and evaluation feedback" width="900" />
</p>

Evaluating groups in one action can reduce repetitive marking work, help apply the same rubric consistently across groups, and give lecturers a quicker overview of group performance. Criterion-level reasoning and feedback also make it easier for lecturers to review, adjust, and explain the final marks.

### 3. Lecturer runs practical coding quizzes

Lecturers can create a practical quiz by uploading a question paper, choosing supported quiz settings, and opening a live quiz session. The system generates a four-digit join code for eligible students.

Gemini can extract coding questions from the uploaded PDF. Students join the session, complete the questions within the time limit, and submit their answers. Gemini-assisted evaluation provides question-level marks and explanations of errors. Lecturers can review results and export marks.

## Main features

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

Google Gemini is integrated through a server-side AI service layer. The main AI-assisted workflows are:

- **Voice-assisted project creation:** Helps lecturers prepare project information using voice input instead of entering every detail manually. This feature has been tested and remains under development.
- **Student-group extraction:** Reads uploaded group-list documents, extracts group and member details, and helps create separate group workspaces.
- **Project assessment:** Reviews submitted code and deliverables against the lecturer-defined rubric and suggests marks, criterion-level feedback, reasoning, and a group summary. Lecturers can review and edit suggested marks.
- **Batch group evaluation:** Helps lecturers initiate evaluation for all groups in a project rather than starting each group's assessment separately.
- **Similarity assistance:** Helps flag potentially similar files or links submitted by different groups for lecturer review.
- **Docker project preparation:** Helps inspect a repository to identify its programming language and required dependencies before the local Docker runner attempts execution.
- **Document translation and support:** Summarizes and translates project requirements into Sinhala or Tamil to help students understand the brief.
- **Other learning and assessment tools:** Analyzes ER diagrams against repository SQL definitions, extracts coding questions from quiz PDFs, evaluates practical quiz answers, explains code errors, and can generate viva questions for lecturer follow-up.

### Responsible AI-assisted assessment

AI-generated marks are **recommendations for lecturer review**, not an automatic replacement for academic judgement.

The application validates structured AI responses, checks criterion scores against their maximum marks, and calculates totals in application code. Lecturers retain the ability to review and adjust marks before finalization. Similarity indicators are intended to support further review, not to make automatic misconduct decisions.

## Technology stack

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

### Detailed system architecture

<p align="center">
  <img src="docs/assets/unicodetrack-architecture.png" alt="Detailed UniCodeTrack AI system architecture" width="1000" />
</p>

**Security boundaries:** Gemini credentials, privileged database credentials, GitHub tokens, and session-signing secrets are kept on the server. Browser requests are handled through application APIs and database access policies.

## Supported coding workflows

- **Practical quiz and standalone code playground:** C, Java, and Python.
- **Docker project evaluation:** The current local demo runner has been developed for Java, Python, C, and Next.js projects. Actual execution depends on the repository structure, dependencies, and runner configuration.
- **Web projects:** The runner includes a workflow for supported Node.js and Next.js applications.

Docker is required for the container-based project evaluation workflow. In this demo, project containers run on the lecturer's own desktop or laptop; this is not a hosted project-execution service. The standalone code playground uses the relevant local compiler/runtime tools.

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
│       ├── 03-lecturer-create-project-details.png
│       ├── 04-lecturer-evaluation-rubric-criteria.png
│       ├── 05-lecturer-ai-group-extraction.png
│       ├── 08-student-group-and-checklist.png
│       ├── 09-student-deliverables-submission.png
│       ├── 10-document-translation-sinhala.png
│       ├── 11-document-translation-tamil.png
│       ├── 13-docker-sandbox-live-gui.png
│       ├── 14-lecturer-evaluations-and-marks.png
│       ├── 15-student-group-list-document.png
│       ├── 16-ai-assisted-criterion-marks.png
│       ├── 17-ai-evaluation-feedback.png
│       ├── 18-one-click-all-groups-evaluation.png
│       └── 19-group1-evaluation-feedback-example.png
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

The core academic workflows documented above include university/faculty administration, project management, GitHub integration, AI-assisted evaluation, local Docker-based code execution, and practical quizzes. The voice-assisted project creation feature and Docker project runner are still being enhanced.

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
