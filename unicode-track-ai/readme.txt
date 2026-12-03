================================================================================
UNICODETRACK AI — SYSTEM STATUS, PROGRESS & SETUP GUIDE (readme.txt)
================================================================================

1. PROJECT OVERVIEW
--------------------------------------------------------------------------------
UniCodeTrack AI is a multi-tenant academic platform for universities to manage
departments, courses, lecturers, enrolled students, GitHub-connected coding
projects, live practical coding quizzes, AI-assisted grading, and sandboxed code
execution.

Access Roles:
  - Site Owner        (/UniCodeAdmin)
  - University Admin  (/dashboard/departments, courses, lecturers, students, settings)
  - Lecturer          (/dashboard/projects, evaluation, quizzes, test, profile)
  - Student           (/dashboard/projects, quizzes, test, notifications, profile)


2. CURRENT IMPLEMENTATION PROGRESS
--------------------------------------------------------------------------------
[COMPLETED / ACTIVE MODULES]

  A. Multi-Tenant Administration & Onboarding
     - Site Owner console at /UniCodeAdmin for universities, faculties, and admins.
     - Admin management for Departments, Courses, Lecturers, and Students scoped
       by University + Faculty + Admin Email in Supabase PostgreSQL.

  B. Authentication & Password Lifecycle
     - HMAC-SHA256 signed session cookies (unicodetrack_session) + Next.js Edge
       middleware route protection and role-based URL enforcement.
     - Auto-assigned default password ("12345678") when admins create lecturer or
       student accounts (no admin password input needed).
     - Mandatory first-login password reset (/change-password) for new users
       (both students and lecturers), blocking access until updated.
     - Password updates available in Settings (/dashboard/settings) and Profile
       (/dashboard/profile) for admins, lecturers, and students.

  C. Academic Projects & Document Translation
     - 4-step Project Creation Wizard supporting Group & Individual projects,
       custom deliverable time windows (GitHub Repo, Proposal, ER Diagram, Final
       Report), and Gemini AI student roster extraction (PDF, Image, Text).
     - Original lecturer-uploaded project specification files stored in private
       Supabase Storage (project-specifications bucket) and downloadable in
       original format by students.
     - Integrated Translate modal for students: translates the original uploaded
       document content into Sinhala or Tamil via Gemini AI and allows download
       (UTF-8 text/markdown or Unicode-rendered multi-page PDF).
     - Student dashboard focused directly on assigned projects, notifications,
       quizzes, code playground, and profile.

  D. Evaluation, GitHub Telemetry & Docker Execution Sandbox
     - Live GitHub repository inspection (branches, commit history, member
       contributions, pull requests, and source file browser).
     - Gemini AI evaluations:
         * Comprehensive project evaluation (/api/ai/evaluate)
         * Code & rubric review (/api/ai/review-code)
         * ER diagram vs SQL DDL consistency check (/api/ai/analyze-er-diagram)
     - Batch evaluation (evaluate all groups in one click) and PDF report export.
     - Sandboxed Docker execution runner (unicodetrack-runner:latest) supporting:
         * C / C++ (GCC / G++ / Make)
         * Java & Maven projects (CLI + Swing/AWT GUI via Xvfb + x11vnc + noVNC)
         * Python scripts & Tkinter GUI apps
         * Node.js / Express / React / Next.js & static HTML web apps with live
           preview port forwarding
         * Automatic MariaDB schema seeding when .sql files are present

  E. Live Practical Coding Quizzes
     - Lecturer creates coding quizzes with PDF question scanning via Gemini AI
       (unpdf + Gemini), language selection (C, Java, Python), duration, and custom
       evaluation requirements.
     - Waiting Lobby with a 4-digit join code, real-time joined student counter,
       and strict matching by University/Faculty, Department, and Batch.
     - Start Quiz lock: once started, late students cannot join and see that the
       quiz has already started.
     - Student examination workspace: code-writing editor (code execution
       disabled inside quiz), Next/Previous navigation, Submit button on final
       question, and strict single-submission lock (no re-join after submit).
     - Automatic submission on timer expiration preserving latest typed code.
     - 8-second Gemini AI evaluation screen grading code strictly per lecturer
       criteria, followed by marks breakdown, mistakes/errors, correct reference
       code, and summary for the student.
     - Marks stored in Supabase (quiz_submissions); Past Quizzes archive kept
       exclusively for lecturers with PDF marks sheet export; completed quizzes
       automatically disappear from the student dashboard after 10 minutes.

  F. Code Runner Playground & Notifications
     - Standalone online code runner (/dashboard/test) for C, Java, and Python
       with Gemini AI Error Tutor diagnosis (/api/ai/diagnose-error).
     - Live student notification bell, toast alerts, and notification feed powered
       by Supabase Realtime and BroadcastChannel.

[PENDING MODULE]

  * Hackathon Module (/dashboard/hackathons, /hackathons, /api/hackathons)
    Status: PENDING (scheduled for remaining implementation & final verification).


3. TECHNOLOGIES USED
--------------------------------------------------------------------------------
Frontend & UI:
  - Next.js 16.4.6 (App Router, Turbopack, Cache Components, Partial Prefetching)
  - React 19.3.0 & React DOM 19.3.0
  - TypeScript (^5)
  - Tailwind CSS 4.3.3 (@tailwindcss/turbopack)
  - Lucide React (^1.84.0) — UI icons
  - React Hook Form (^7.92.0) & @hookform/resolvers (^7.0.10) — Form handling
  - Recharts (^3.11.3) — Analytics & charts

Backend, Database & Security:
  - Next.js Route Handlers & Edge Middleware
  - Supabase (@supabase/supabase-js ^2.120.0, @supabase/ssr ^0.12.7):
      * PostgreSQL database (institutions, users, projects, groups, quizzes,
        submissions, notifications)
      * Supabase Auth
      * Supabase Storage (project-specifications & group-assignments buckets)
      * Supabase Realtime (live quiz & notification updates)
  - Zod (^4.6.7) — Runtime schema validation
  - Custom HMAC-SHA256 stateless session tokens via Web Crypto API

Artificial Intelligence:
  - Google Gemini API via @google/genai (^3.6.1) with automatic multi-model
    failover (gemini-3.5-flash, gemini-3.5-flash-lite, gemini-3.1-flash-lite,
    gemini-3.6-flash, gemini-3.7-flash, gemini-3.8-flash, gemini-2.5-flash,
    gemini-2.0-flash)

Document Processing & PDF Export:
  - unpdf (^2.2.2) — Server-side PDF text extraction
  - jspdf (^4.2.1) — Official marks sheets, evaluation reports & translated PDFs
  - HTML5 Canvas 2D — Unicode Sinhala & Tamil text rendering for PDF export
  - Node.js zlib — .docx XML text extraction

Code Execution Sandbox & Infrastructure:
  - Docker Desktop CLI (unicodetrack-runner:latest built from Ubuntu base)
  - Compilers & Runtimes in Container:
      * gcc, g++, make (C/C++)
      * default-jdk, maven (Java CLI, Maven & Swing/AWT)
      * python3, python3-pip, python3-tk (Python & Tkinter)
      * nodejs, npm (Node.js, Express, React, Next.js)
      * mariadb-server (Embedded SQL database testing)
      * xvfb, openbox, x11vnc, novnc, websockify (Live desktop GUI streaming)
  - GitHub REST API — Repository trees, commits, branches, pull requests


4. HOW TO RUN THE PROJECT LOCALLY
--------------------------------------------------------------------------------
Prerequisites:
  1. Node.js (v20+ recommended) and npm
  2. Docker Desktop (required for running/evaluating student repositories in
     the sandboxed evaluation runner)
  3. Supabase project (PostgreSQL + Auth + Storage + Realtime)
  4. Google Gemini API key (https://aistudio.google.com/app/apikey)
  5. Optional: GitHub Personal Access Token (repo scope) for higher API limits

Step 1 — Configure Environment Variables:
  Copy ".env.example" to ".env.local" in the project root and set:
    NEXT_PUBLIC_SUPABASE_URL=<your-supabase-project-url>
    NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-key>
    SUPABASE_SERVICE_ROLE_KEY=<your-supabase-service-role-key>
    GEMINI_API_KEY=<your-gemini-api-key>
    GITHUB_TOKEN=<optional-github-token>
    NEXT_PUBLIC_APP_URL=http://localhost:3000

Step 2 — Setup Supabase Database Schema:
  Run the schema SQL files inside "supabase/" (starting with
  "supabase/full_schema_setup.sql" and migrations in "supabase/migrations/")
  in your Supabase SQL Editor.

Step 3 — Install Node Dependencies:
  npm install

Step 4 — Build the Docker Evaluation Runner Image (for Project Evaluation):
  Make sure Docker Desktop is running, then build the sandbox image from the
  project root:
  docker build -t unicodetrack-runner:latest -f docker/runner.Dockerfile .

Step 5 — Start the Application:
  Development mode:
    npm run dev
  Then open http://localhost:3000 in your browser.

  Production build & start:
    npm run build
    npm run start

Verification Commands:
  - TypeScript type check:  npx tsc --noEmit
  - ESLint check:           npm run lint
  - Production build check: npm run build
================================================================================
