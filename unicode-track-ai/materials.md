# UniCodeTrack AI — Ready-to-Upload Materials (`materials.md`)

Use the exact blocks below to test or demonstrate **Group Creation**, **Quiz Creation**, and **Project Requirements Generation / Upload** inside UniCodeTrack AI.

---

## 1. Materials for Group Creation (`POST /api/ai/extract-groups`)

### 1.1 Copy-Paste Raw Roster Text (26 Groups, 104 CS Batch 3.2 Students)
> Paste directly into **Assign Groups -> Paste Group List** (or save as `.pdf` / `.png` and upload via **Upload Group Sheet**).

```text
CSC3040 - Software Engineering Capstone (Batch 3.2) Group Allocation Sheet

Group 1 (Team Nova-01): SU2026001 - Kasun Perera, SU2026002 - Nethmi Dissanayake, SU2026003 - Tharindu Jayasinghe, SU2026004 - Dilini Wickramasinghe
Group 2 (Team Nova-02): SU2026005 - Ravindu Bandara, SU2026006 - Sachini Senanayake, SU2026007 - Kavindu Wijesinghe, SU2026008 - Sanduni Herath
Group 3 (Team Nova-03): SU2026009 - Hasitha Gunasekara, SU2026010 - Oshadi Ranasinghe, SU2026011 - Chathura Karunaratne, SU2026012 - Ishara Fernando
Group 4 (Team Nova-04): SU2026013 - Dinuka Silva, SU2026014 - Pavithra Rajapaksa, SU2026015 - Malith Gamage, SU2026016 - Hiruni Samarasinghe
Group 5 (Team Nova-05): SU2026017 - Nipun Rathnayake, SU2026018 - Buddhika Liyanage, SU2026019 - Pasindu Ekanayake, SU2026020 - Amaya De Silva
Group 6 (Team Nova-06): SU2026021 - Janith Kumara, SU2026022 - Tharushi Jayawardena, SU2026023 - Supun Weerasinghe, SU2026024 - Madhushi Abeysekera
Group 7 (Team Nova-07): SU2026025 - Sahan Rodrigo, SU2026026 - Gayani Pathirana, SU2026027 - Lahiru Mendis, SU2026028 - Nadeesha Alwis
Group 8 (Team Nova-08): SU2026029 - Yasiru Amarasinghe, SU2026030 - Kavindi Premaratne, SU2026031 - Shehan Nanayakkara, SU2026032 - Anushka Fonseka
Group 9 (Team Nova-09): SU2026033 - Nuwan Cooray, SU2026034 - Ruwini Peiris, SU2026035 - Ashan Vithanage, SU2026036 - Chamodi Munasinghe
Group 10 (Team Nova-10): SU2026037 - Roshan Kodituwakku, SU2026038 - Bhagya Hettiarachchi, SU2026039 - Kalana Gunawardena, SU2026040 - Dulanja Tennakoon
Group 11 (Team Nova-11): SU2026041 - Praveen Ariyaratne, SU2026042 - Shashini Hapuarachchi, SU2026043 - Udesh Madhushanka, SU2026044 - Kaveesha Chandrasekara
Group 12 (Team Nova-12): SU2026045 - Thisara Samarakoon, SU2026046 - Menaka Dharmasena, SU2026047 - Gayan Kalubowila, SU2026048 - Lakshani Perera
Group 13 (Team Nova-13): SU2026049 - Vimukthi Dissanayake, SU2026050 - Hansika Jayasinghe, SU2026051 - Dulaj Wickramasinghe, SU2026052 - Rashmi Bandara
Group 14 (Team Nova-14): SU2026053 - Charith Senanayake, SU2026054 - Imasha Wijesinghe, SU2026055 - Thilina Herath, SU2026056 - Sewmini Gunasekara
Group 15 (Team Nova-15): SU2026057 - Avishka Ranasinghe, SU2026058 - Nisansala Karunaratne, SU2026059 - Isuru Fernando, SU2026060 - Malki Silva
Group 16 (Team Nova-16): SU2026061 - Pubudu Rajapaksa, SU2026062 - Chathurika Gamage, SU2026063 - Sajith Samarasinghe, SU2026064 - Harshani Rathnayake
Group 17 (Team Nova-17): SU2026065 - Eranga Liyanage, SU2026066 - Piyumi Ekanayake, SU2026067 - Duminda De Silva, SU2026068 - Kanchana Kumara
Group 18 (Team Nova-18): SU2026069 - Chamara Jayawardena, SU2026070 - Dilshan Weerasinghe, SU2026071 - Vinuri Abeysekera, SU2026072 - Bhanuka Rodrigo
Group 19 (Team Nova-19): SU2026073 - Sasanka Pathirana, SU2026074 - Devmini Mendis, SU2026075 - Randika Alwis, SU2026076 - Senuri Amarasinghe
Group 20 (Team Nova-20): SU2026077 - Akila Premaratne, SU2026078 - Udari Nanayakkara, SU2026079 - Milan Fonseka, SU2026080 - Shalini Cooray
Group 21 (Team Nova-21): SU2026081 - Dasun Peiris, SU2026082 - Hashini Vithanage, SU2026083 - Kusal Munasinghe, SU2026084 - Nimasha Kodituwakku
Group 22 (Team Nova-22): SU2026085 - Pramitha Hettiarachchi, SU2026086 - Savindi Gunawardena, SU2026087 - Yohan Tennakoon, SU2026088 - Tharaka Ariyaratne
Group 23 (Team Nova-23): SU2026089 - Deshan Hapuarachchi, SU2026090 - Mihiri Madhushanka, SU2026091 - Nadun Chandrasekara, SU2026092 - Poornima Samarakoon
Group 24 (Team Nova-24): SU2026093 - Geeth Dharmasena, SU2026094 - Ravindi Kalubowila, SU2026095 - Vishwa Perera, SU2026096 - Chamathka Dissanayake
Group 25 (Team Nova-25): SU2026097 - Dineth Jayasinghe, SU2026098 - Sithumi Wickramasinghe, SU2026099 - Ashen Bandara, SU2026100 - Manisha Senanayake
Group 26 (Team Nova-26): SU2026101 - Ruwan Wijesinghe, SU2026102 - Nayomi Herath, SU2026103 - Kalum Gunasekara, SU2026104 - Thilini Ranasinghe
```

### 1.2 Duplicate-Student Conflict Test Snippet (Expected HTTP `400` Block on Confirm)
```text
Group 1: SU2026001 - Kasun Perera, SU2026002 - Nethmi Dissanayake
Group 2: SU2026001 - Kasun Perera, SU2026003 - Tharindu Jayasinghe
```

---

## 2. Materials for Quiz Creation (`POST /api/quizzes` & `POST /api/ai/scan-quiz-pdf`)

### 2.1 Quiz Metadata & AI Evaluation Guideline Preset

| Field | Value |
|---|---|
| **Quiz Title** | `Data Structures & Algorithmic Logic Practical` |
| **Course / Batch** | `CSC3040` / `Batch 3.2` |
| **Topic** | `Algorithms, Arrays, Recursion & Stacks in Python` |
| **Time Limit** | `15 Minutes` |
| **Language** | `Python` |
| **Max Score** | `30 Marks` (3 Questions × 10 Marks) |
| **AI Evaluation Requirements** | `Grade strictly on O(n) / O(log n) algorithmic logic, clean stack/dictionary usage, base-case recursion termination, and boundary checks. Award partial marks for sound logical structure.` |

### 2.2 Ready-to-Convert Exam PDF Content (`/api/ai/scan-quiz-pdf`)
> Export or save this block as `CSC3040_Practical_Quiz.pdf` to test AI PDF Question Extraction.

```text
NOVATECH SAMPLE UNIVERSITY — DEPARTMENT OF COMPUTER SCIENCE
CSC3040: SOFTWARE ENGINEERING & ALGORITHMIC PRACTICAL QUIZ
Time Allowed: 15 Minutes | Total Marks: 30 | Language: Python 3

Question 1 [10 Marks]
Write a Python function `two_sum(nums, target)` that returns the indices [i, j] of two distinct numbers in `nums` that add up to `target` in O(n) average time using a hash map (dictionary). Return [] if no valid pair exists.

Question 2 [10 Marks]
Implement a recursive function `binary_search(arr, low, high, target)` that returns the index of `target` in a sorted list `arr`, or `-1` if the target is not present. Ensure proper base-case termination when `low > high`.

Question 3 [10 Marks]
Write a Python function `is_balanced(s)` using a stack (list) to verify whether a string containing `(`, `)`, `{`, `}`, `[`, `]` has balanced and properly nested brackets. Return True if balanced, otherwise False.
```

### 2.3 Starter Code & Reference Solutions

| Q# | Starter Code | Optimal Reference Solution |
|---|---|---|
| **Q1** | `def two_sum(nums, target):` *(pass)* | Hash map single-pass lookup (`seen = {}`), `O(n)` time, `O(n)` space |
| **Q2** | `def binary_search(arr, low, high, target):` *(pass)* | Midpoint calculation `(low + high) // 2` with `low > high` base case, `O(log n)` time |
| **Q3** | `def is_balanced(s):` *(pass)* | Stack push on `'({['`, dictionary bracket pair check on `')}]'`, `len(stack) == 0` return |

---

## 3. Materials for Project Requirements (`POST /api/ai/generate-requirements` & PDF Spec)

### 3.1 Lecturer AI Prompt Parameters (Tested on Live Server -> `6,308` chars in `11.06s`)

| Field | Input Value |
|---|---|
| **`topic` / Title** | `Smart Campus Resource & Lab Booking System` |
| **`courseCode`** | `CSC3040` |
| **`department`** | `Department of Computer Science` |
| **`projectType`** | `Full-Stack Web Application` |
| **`difficulty`** | `Intermediate` |
| **`technologies`** | `Next.js, TypeScript, PostgreSQL, Supabase, Docker` |
| **`teamSize`** | `4 members per group` |
| **`prompt`** | `Build a Smart Campus Resource & Lab Booking System for university students and lecturers with role-based authentication, real-time room and equipment conflict detection, approval workflows, analytics dashboard, and Dockerized deployment.` |

### 3.2 Complete Uploadable Project Specification Document (Save as `CSC3040_Project_Spec.pdf`)

```markdown
# CSC3040 Software Engineering Capstone — Project Specification
## Smart Campus Resource & Lab Booking System

### 1. Problem Overview
Universities manage shared computing laboratories, hardware kits, and seminar rooms across multiple departments. Manual spreadsheet booking causes double-bookings, missing equipment accountability, and slow faculty approvals. Each 4-member team must design, implement, containerize, and test a full-stack Smart Campus Resource & Lab Booking System.

### 2. Mandatory Functional Requirements
1. Role-Based Access Control (RBAC):
   - Students can browse rooms/equipment, view real-time availability calendars, submit booking requests, and cancel upcoming bookings.
   - Lecturers can approve/reject laboratory reservations for their courses and flag maintenance downtime.
   - Faculty Admins can register rooms, lab equipment inventory, capacity limits, and view utilization analytics.
2. Atomic Conflict Detection Engine:
   - Prevent overlapping time-slot reservations on the same room or piece of equipment at both API and PostgreSQL transaction/constraint level.
3. Approval Workflow & Audit Trail:
   - Record every state transition (`PENDING -> APPROVED / REJECTED / CANCELLED`) with timestamp and actor ID.
4. Utilization Analytics Dashboard:
   - Display peak lab hours, department usage breakdown, and equipment health status.

### 3. Technical & Architecture Deliverables
- Database Design: Normalized relational schema (>= 3NF) with `schema.sql` migration scripts and an Entity-Relationship (ER) diagram.
- Source Repository: Structured GitHub repository with feature branches (`main`, `dev`, `feature/*`), clear commit messages from all 4 team members, and automated API/unit tests.
- Containerization: Reproducible `Dockerfile` / `docker-compose.yml` for one-command execution.
- Reports: Technical Project Proposal (PDF), ER Diagram Export (PDF/PNG), and Final Engineering Report (PDF).
```

### 3.3 Weighted Grading Rubric (100 Marks Total)

| Criterion # | Criterion Title | Max Marks | Key Evaluation Evidence Checked by Gemini AI |
|---:|---|---:|---|
| 1 | **Proposal Alignment & System Architecture** | 25 | Proposal PDF uploaded, modular backend/frontend separation, RBAC guards |
| 2 | **Core Booking API & Conflict Detection Logic** | 35 | Working booking/conflict endpoints, edge-case validation, sandbox execution logs |
| 3 | **Database Schema, ER Diagram & Normalization** | 20 | ER diagram deliverable + `.sql` schema constraints, foreign keys, 3NF |
| 4 | **GitHub Commit Hygiene, Testing & Documentation** | 20 | Multi-member Git commits, feature branches, tests, and Final Report PDF |

### 3.4 Sample Student Project Submission Tiers Used in Live Benchmarking

| Submission Tier | Example Group | GitHub Repo & Files Included | Uploaded Deliverables | Observed AI Score |
|---|---|---|---|---:|
| **High Quality** | `Team Nova-02`, `06–08` | `booking.ts`, `schema.sql`, `conflict.test.ts`, `Dockerfile` + 12 commits across 3 branches + clean test output | Proposal + ER Diagram + Final Report | **88 – 95 / 100** |
| **Medium Quality** | `Team Nova-11`..`20` | Partial booking routes without `schema.sql` / tests + 4 commits on `main` | Proposal only (ER & Final Report missing) | **35 – 45 / 100** *(77 fallback)* |
| **Partial / Starter** | `Team Nova-21`..`24` | README + minimal stub code, 1 commit | Proposal only | **15 – 32 / 100** |
| **Proposal Only** | `Team Nova-25` | No GitHub URL, no source files | Proposal PDF uploaded only | **15 / 100** |
| **No Submission** | `Team Nova-26` | None | None | **0 / 100** *(deterministic policy)* |
