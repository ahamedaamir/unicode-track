# UniCodeTrack AI — Live Database Seed & Test Data Record (`test.md`)

> **Generated From Live Supabase Snapshot & API Execution Logs**  
> **Supabase Project:** `https://dotyuywvtshkqnejoslt.supabase.co`  
> **Initial Seed Window:** `2026-12-09T13:53:22.115Z` to `2026-12-09T14:13:15.446Z` (Requirements & Multilingual Summary Verified: `2026-12-09T14:25-14:26Z`)

## 1. Database Summary Counts (`fac-dd0b9d6092e4`)

| Table | Records Created | Scope / Notes |
|---|---|---|
| `universities` | 1 | `uni-684a77cce9e4` — NovaTech Sample University |
| `faculties` | 1 | `fac-dd0b9d6092e4` — Faculty of Computing & Engineering |
| `faculty_admins` | 1 | `cf00eb85-881f-4cd4-ba52-721895f8110e` — `admin@sampleuni.edu` (Display/Username: `admin`) |
| `departments` | 3 | Computer Science, Software Engineering, Data Science & AI |
| `courses` | 6 | `CSC2010`, `CSC3040`, `SEN2020`, `SEN3050`, `DSC2030`, `DSC4010` |
| `lecturers` | 6 | Assigned across all 3 departments & 6 courses |
| `students` | 120 | 104 CS (Y3S2), 8 SE (Y2S1), 8 DS (Y4S1) |
| `projects` | 1 | `proj-su-csc3040` — Smart Campus Resource & Lab Booking System |
| `project_groups` | 26 | Extracted via AI & confirmed with 26 isolated workspaces |
| `group_members` | 104 | 4 members per group across 26 groups (all 104 CS Y3S2 students) |
| `project_evaluations` | 26 | AI-evaluated + finalized marks stored per group |
| `evaluation_criterion_scores` | 104 | 4 rubric criteria per evaluation (26 × 4) |
| `quizzes` | 1 | `quiz-su-csc3040-1` — Join PIN `4826` (Status: `finished`) |
| `quiz_questions` | 3 | 3 Python algorithmic questions (10 marks each = 30 max) |
| `quiz_submissions` | 104 | All 104 CS Y3S2 students joined, submitted & graded |

## 2. University, Faculty & Administrator Credentials

| Entity | Database ID | Key Fields |
|---|---|---|
| **University** | `uni-684a77cce9e4` | Name: `NovaTech Sample University`, Location: `Colombo, Sri Lanka` |
| **Faculty** | `fac-dd0b9d6092e4` | Name: `Faculty of Computing & Engineering`, University ID: `uni-684a77cce9e4` |
| **Faculty Admin** | `cf00eb85-881f-4cd4-ba52-721895f8110e` | Full Name / Username: `admin`, Login Email: `admin@sampleuni.edu`, Password: `20042004`, Auth User ID: `undefined` |

> **Note on Username vs. Email:** Supabase Auth (`auth.users`) and `/login` strictly require an RFC-valid email address (`emailRegex`). The Faculty Administrator profile stores `full_name = "admin"` and authenticates with `admin@sampleuni.edu` / `20042004`.

## 3. Departments (3)

| ID | Department Name | Faculty ID | Admin Email |
|---|---|---|---|
| `dept-su-cs` | Department of Computer Science | `fac-dd0b9d6092e4` | `admin@sampleuni.edu` |
| `dept-su-ds` | Department of Data Science & AI | `fac-dd0b9d6092e4` | `admin@sampleuni.edu` |
| `dept-su-se` | Department of Software Engineering | `fac-dd0b9d6092e4` | `admin@sampleuni.edu` |

## 4. Courses (6)

| ID | Code | Course Name | Department | Year | Semester |
|---|---|---|---|---|---|
| `crs-su-csc2010` | `CSC2010` | Data Structures & Algorithms | Department of Computer Science | 2 | 1 |
| `crs-su-csc3040` | `CSC3040` | Software Engineering Capstone | Department of Computer Science | 3 | 2 |
| `crs-su-dsc2030` | `DSC2030` | Applied Machine Learning | Department of Data Science & AI | 2 | 1 |
| `crs-su-dsc4010` | `DSC4010` | Deep Learning & NLP | Department of Data Science & AI | 4 | 1 |
| `crs-su-sen2020` | `SEN2020` | Object-Oriented Software Design | Department of Software Engineering | 2 | 1 |
| `crs-su-sen3050` | `SEN3050` | Distributed Cloud Systems | Department of Software Engineering | 3 | 2 |

## 5. Lecturers (6)

| ID | Full Name | Email | Default Password | Position | Department | Assigned Courses | Status |
|---|---|---|---|---|---|---|---|
| `lec-su-1` | Dr. Nimal Perera | `nimal.perera@sampleuni.edu` | `12345678` | Senior | Department of Computer Science | `["CSC2010","CSC3040"]` | Active |
| `lec-su-2` | Prof. Kavitha Silva | `kavitha.silva@sampleuni.edu` | `12345678` | Senior | Department of Computer Science | `["CSC3040"]` | Pending First Login |
| `lec-su-3` | Dr. Roshan Jayawardena | `roshan.j@sampleuni.edu` | `12345678` | Senior | Department of Software Engineering | `["SEN2020","SEN3050"]` | Active |
| `lec-su-4` | Ms. Dilani Fernando | `dilani.f@sampleuni.edu` | `12345678` | Probationary | Department of Software Engineering | `["SEN2020"]` | Pending First Login |
| `lec-su-5` | Dr. Aravinthan Kumar | `aravinthan.k@sampleuni.edu` | `12345678` | Senior | Department of Data Science & AI | `["DSC2030","DSC4010"]` | Active |
| `lec-su-6` | Mr. Tharindu Bandara | `tharindu.b@sampleuni.edu` | `12345678` | Probationary | Department of Data Science & AI | `["DSC2030"]` | Pending First Login |

## 6. All 120 Enrolled Students

| # | DB ID | Student ID | Full Name | Email | Department | Batch | Default Password | Role |
|---|---|---|---|---|---|---|---|---|
| 1 | `std-su-001` | `SU2026001` | Kasun Perera | `su2026001@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 2 | `std-su-002` | `SU2026002` | Nethmi Dissanayake | `su2026002@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 3 | `std-su-003` | `SU2026003` | Tharushi Wijesinghe | `su2026003@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 4 | `std-su-004` | `SU2026004` | Kavindu Amarasinghe | `su2026004@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 5 | `std-su-005` | `SU2026005` | Dilshan Bandara | `su2026005@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 6 | `std-su-006` | `SU2026006` | Hasini Kumara | `su2026006@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 7 | `std-su-007` | `SU2026007` | Sahan Mendis | `su2026007@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 8 | `std-su-008` | `SU2026008` | Amaya Silva | `su2026008@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 9 | `std-su-009` | `SU2026009` | Isuru Rajapaksha | `su2026009@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 10 | `std-su-010` | `SU2026010` | Oshadi Karunaratne | `su2026010@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 11 | `std-su-011` | `SU2026011` | Pasindu Ranasinghe | `su2026011@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 12 | `std-su-012` | `SU2026012` | Ravindu Wickramasinghe | `su2026012@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 13 | `std-su-013` | `SU2026013` | Sanduni Ratnayake | `su2026013@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 14 | `std-su-014` | `SU2026014` | Chamath De Silva | `su2026014@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 15 | `std-su-015` | `SU2026015` | Malithi Fernando | `su2026015@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 16 | `std-su-016` | `SU2026016` | Dinuka Gunawardena | `su2026016@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 17 | `std-su-017` | `SU2026017` | Hiruni Pathirana | `su2026017@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 18 | `std-su-018` | `SU2026018` | Shehan Samaraweera | `su2026018@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 19 | `std-su-019` | `SU2026019` | Anushka Senanayake | `su2026019@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 20 | `std-su-020` | `SU2026020` | Nipun Alwis | `su2026020@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 21 | `std-su-021` | `SU2026021` | Sachini Subasinghe | `su2026021@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 22 | `std-su-022` | `SU2026022` | Bhanuka Jayawardena | `su2026022@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 23 | `std-su-023` | `SU2026023` | Thilini Herath | `su2026023@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 24 | `std-su-024` | `SU2026024` | Charith Liyanage | `su2026024@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 25 | `std-su-025` | `SU2026025` | Dilhara Perera | `su2026025@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 26 | `std-su-026` | `SU2026026` | Gayan Dissanayake | `su2026026@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 27 | `std-su-027` | `SU2026027` | Imesha Wijesinghe | `su2026027@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 28 | `std-su-028` | `SU2026028` | Janith Amarasinghe | `su2026028@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 29 | `std-su-029` | `SU2026029` | Kaveesha Bandara | `su2026029@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 30 | `std-su-030` | `SU2026030` | Lahiru Kumara | `su2026030@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 31 | `std-su-031` | `SU2026031` | Madhavi Mendis | `su2026031@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 32 | `std-su-032` | `SU2026032` | Nuwan Silva | `su2026032@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 33 | `std-su-033` | `SU2026033` | Paboda Rajapaksha | `su2026033@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 34 | `std-su-034` | `SU2026034` | Rukshan Karunaratne | `su2026034@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 35 | `std-su-035` | `SU2026035` | Sewwandi Ranasinghe | `su2026035@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 36 | `std-su-036` | `SU2026036` | Supun Wickramasinghe | `su2026036@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 37 | `std-su-037` | `SU2026037` | Upeksha Ratnayake | `su2026037@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 38 | `std-su-038` | `SU2026038` | Vimukthi De Silva | `su2026038@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 39 | `std-su-039` | `SU2026039` | Yasiru Fernando | `su2026039@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 40 | `std-su-040` | `SU2026040` | Zainab Gunawardena | `su2026040@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 41 | `std-su-041` | `SU2026041` | Aamir Pathirana | `su2026041@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 42 | `std-su-042` | `SU2026042` | Razim Samaraweera | `su2026042@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 43 | `std-su-043` | `SU2026043` | Aysha Senanayake | `su2026043@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 44 | `std-su-044` | `SU2026044` | Fathima Alwis | `su2026044@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 45 | `std-su-045` | `SU2026045` | Hassan Subasinghe | `su2026045@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 46 | `std-su-046` | `SU2026046` | Ibrahim Jayawardena | `su2026046@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 47 | `std-su-047` | `SU2026047` | Khadija Herath | `su2026047@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 48 | `std-su-048` | `SU2026048` | Mohamed Liyanage | `su2026048@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 49 | `std-su-049` | `SU2026049` | Nadia Perera | `su2026049@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 50 | `std-su-050` | `SU2026050` | Omar Dissanayake | `su2026050@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 51 | `std-su-051` | `SU2026051` | Riyaz Wijesinghe | `su2026051@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 52 | `std-su-052` | `SU2026052` | Salma Amarasinghe | `su2026052@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 53 | `std-su-053` | `SU2026053` | Tariq Bandara | `su2026053@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 54 | `std-su-054` | `SU2026054` | Yusuf Kumara | `su2026054@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 55 | `std-su-055` | `SU2026055` | Achini Mendis | `su2026055@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 56 | `std-su-056` | `SU2026056` | Buddhika Silva | `su2026056@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 57 | `std-su-057` | `SU2026057` | Chathura Rajapaksha | `su2026057@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 58 | `std-su-058` | `SU2026058` | Dinesh Karunaratne | `su2026058@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 59 | `std-su-059` | `SU2026059` | Erandi Ranasinghe | `su2026059@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 60 | `std-su-060` | `SU2026060` | Gayani Wickramasinghe | `su2026060@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 61 | `std-su-061` | `SU2026061` | Harsha Ratnayake | `su2026061@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 62 | `std-su-062` | `SU2026062` | Indika De Silva | `su2026062@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 63 | `std-su-063` | `SU2026063` | Jayantha Fernando | `su2026063@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 64 | `std-su-064` | `SU2026064` | Kalani Gunawardena | `su2026064@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 65 | `std-su-065` | `SU2026065` | Lakshitha Pathirana | `su2026065@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 66 | `std-su-066` | `SU2026066` | Manoj Samaraweera | `su2026066@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 67 | `std-su-067` | `SU2026067` | Nadeesha Senanayake | `su2026067@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 68 | `std-su-068` | `SU2026068` | Pradeep Alwis | `su2026068@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 69 | `std-su-069` | `SU2026069` | Ruwan Subasinghe | `su2026069@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 70 | `std-su-070` | `SU2026070` | Shalini Jayawardena | `su2026070@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 71 | `std-su-071` | `SU2026071` | Thushara Herath | `su2026071@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 72 | `std-su-072` | `SU2026072` | Udara Liyanage | `su2026072@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 73 | `std-su-073` | `SU2026073` | Vikum Perera | `su2026073@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 74 | `std-su-074` | `SU2026074` | Wathsala Dissanayake | `su2026074@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 75 | `std-su-075` | `SU2026075` | Yohan Wijesinghe | `su2026075@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 76 | `std-su-076` | `SU2026076` | Anjali Amarasinghe | `su2026076@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 77 | `std-su-077` | `SU2026077` | Bimsara Bandara | `su2026077@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 78 | `std-su-078` | `SU2026078` | Chamod Kumara | `su2026078@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 79 | `std-su-079` | `SU2026079` | Deshan Mendis | `su2026079@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 80 | `std-su-080` | `SU2026080` | Eshani Silva | `su2026080@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 81 | `std-su-081` | `SU2026081` | Gihan Rajapaksha | `su2026081@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 82 | `std-su-082` | `SU2026082` | Hansika Karunaratne | `su2026082@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 83 | `std-su-083` | `SU2026083` | Ishan Ranasinghe | `su2026083@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 84 | `std-su-084` | `SU2026084` | Janani Wickramasinghe | `su2026084@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 85 | `std-su-085` | `SU2026085` | Kusal Ratnayake | `su2026085@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 86 | `std-su-086` | `SU2026086` | Lihini De Silva | `su2026086@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 87 | `std-su-087` | `SU2026087` | Menaka Fernando | `su2026087@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 88 | `std-su-088` | `SU2026088` | Nirmal Gunawardena | `su2026088@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 89 | `std-su-089` | `SU2026089` | Piumi Pathirana | `su2026089@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 90 | `std-su-090` | `SU2026090` | Rashmi Samaraweera | `su2026090@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 91 | `std-su-091` | `SU2026091` | Sanjeewa Senanayake | `su2026091@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 92 | `std-su-092` | `SU2026092` | Tharaka Alwis | `su2026092@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 93 | `std-su-093` | `SU2026093` | Udeshika Subasinghe | `su2026093@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 94 | `std-su-094` | `SU2026094` | Vihanga Jayawardena | `su2026094@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 95 | `std-su-095` | `SU2026095` | Waruna Herath | `su2026095@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 96 | `std-su-096` | `SU2026096` | Yashodha Liyanage | `su2026096@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 97 | `std-su-097` | `SU2026097` | Akila Perera | `su2026097@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 98 | `std-su-098` | `SU2026098` | Binuri Dissanayake | `su2026098@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 99 | `std-su-099` | `SU2026099` | Chanaka Wijesinghe | `su2026099@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 100 | `std-su-100` | `SU2026100` | Devindi Amarasinghe | `su2026100@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 101 | `std-su-101` | `SU2026101` | Eranga Bandara | `su2026101@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 102 | `std-su-102` | `SU2026102` | Gavindu Kumara | `su2026102@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 103 | `std-su-103` | `SU2026103` | Heshan Mendis | `su2026103@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 104 | `std-su-104` | `SU2026104` | Inoka Silva | `su2026104@sampleuni.edu` | Department of Computer Science | Y3S2 (3.2) | `12345678` | student |
| 105 | `std-su-105` | `SU2026105` | Jehan Rajapaksha | `su2026105@sampleuni.edu` | Department of Software Engineering | Y2S1 (2.1) | `12345678` | student |
| 106 | `std-su-106` | `SU2026106` | Kanchana Karunaratne | `su2026106@sampleuni.edu` | Department of Software Engineering | Y2S1 (2.1) | `12345678` | student |
| 107 | `std-su-107` | `SU2026107` | Lasith Ranasinghe | `su2026107@sampleuni.edu` | Department of Software Engineering | Y2S1 (2.1) | `12345678` | student |
| 108 | `std-su-108` | `SU2026108` | Maheshi Wickramasinghe | `su2026108@sampleuni.edu` | Department of Software Engineering | Y2S1 (2.1) | `12345678` | student |
| 109 | `std-su-109` | `SU2026109` | Nalin Ratnayake | `su2026109@sampleuni.edu` | Department of Software Engineering | Y2S1 (2.1) | `12345678` | student |
| 110 | `std-su-110` | `SU2026110` | Pavithra De Silva | `su2026110@sampleuni.edu` | Department of Software Engineering | Y2S1 (2.1) | `12345678` | student |
| 111 | `std-su-111` | `SU2026111` | Ramesh Fernando | `su2026111@sampleuni.edu` | Department of Software Engineering | Y2S1 (2.1) | `12345678` | student |
| 112 | `std-su-112` | `SU2026112` | Sasindu Gunawardena | `su2026112@sampleuni.edu` | Department of Software Engineering | Y2S1 (2.1) | `12345678` | student |
| 113 | `std-su-113` | `SU2026113` | Thisara Pathirana | `su2026113@sampleuni.edu` | Department of Data Science & AI | Y4S1 (4.1) | `12345678` | student |
| 114 | `std-su-114` | `SU2026114` | Umesh Samaraweera | `su2026114@sampleuni.edu` | Department of Data Science & AI | Y4S1 (4.1) | `12345678` | student |
| 115 | `std-su-115` | `SU2026115` | Vidura Senanayake | `su2026115@sampleuni.edu` | Department of Data Science & AI | Y4S1 (4.1) | `12345678` | student |
| 116 | `std-su-116` | `SU2026116` | Wijitha Alwis | `su2026116@sampleuni.edu` | Department of Data Science & AI | Y4S1 (4.1) | `12345678` | student |
| 117 | `std-su-117` | `SU2026117` | Yashika Subasinghe | `su2026117@sampleuni.edu` | Department of Data Science & AI | Y4S1 (4.1) | `12345678` | student |
| 118 | `std-su-118` | `SU2026118` | Ashen Jayawardena | `su2026118@sampleuni.edu` | Department of Data Science & AI | Y4S1 (4.1) | `12345678` | student |
| 119 | `std-su-119` | `SU2026119` | Chamodi Herath | `su2026119@sampleuni.edu` | Department of Data Science & AI | Y4S1 (4.1) | `12345678` | student |
| 120 | `std-su-120` | `SU2026120` | Danushka Liyanage | `su2026120@sampleuni.edu` | Department of Data Science & AI | Y4S1 (4.1) | `12345678` | student |

## 7. Sample Project & Rubric (`proj-su-csc3040`)

| Field | Value |
|---|---|
| **Project ID** | `proj-su-csc3040` |
| **Title** | Smart Campus Resource & Lab Booking System |
| **Course** | `CSC3040` (Software Engineering Capstone) |
| **Department** | Department of Computer Science (`dept-su-cs`) |
| **Batch / Type** | Batch `undefined` / `group` (Archived) |
| **Created By Lecturer** | Dr. Nimal Perera (`undefined`) |
| **Requirements Length** | 6308 characters (Generated by Gemini via `POST /api/ai/generate-requirements`) |

### Rubric Criteria (100 Marks Total)

| # | Criterion Title | Max Marks |
|---|---|---|
| 1 | Proposal Alignment & Architecture | 25 |
| 2 | Code Implementation & Quality | 35 |
| 3 | ER Diagram & Database Correctness | 20 |
| 4 | Final Report & System Documentation | 20 |

<details>
<summary>Stored Gemini-Generated Project Requirements Specification (6,308 chars — click to expand)</summary>

# 1. Project Title
**SmartCampus: An Integrated Resource Allocation and Laboratory Management System**

## 2. Project Overview
The SmartCampus Resource & Lab Booking System is an enterprise-grade platform designed to streamline the logistical overhead of university facilities. As academic institutions grow, the manual coordination of laboratory spaces, specialized equipment, and lecture halls often leads to double-booking, inefficient utilization, and administrative bottlenecks. This project requires students to engineer a centralized web-based solution that digitizes the scheduling lifecycle—from request and automated conflict detection to final approval and usage analytics.

## 3. Problem Statement
Current manual or fragmented booking processes (often relying on email chains or disparate spreadsheets) suffer from significant inefficiencies: lack of real-time visibility, absence of automated authorization workflows, and a failure to capture data-driven insights regarding facility usage. These gaps result in scheduling conflicts, unauthorized access, and a lack of accountability, ultimately hindering academic research and curriculum delivery.

## 4. Project Objectives
1. **Automated Resource Management:** Develop a real-time booking engine that enforces temporal and spatial availability constraints.
2. **Access Control Implementation:** Build a granular Role-Based Access Control (RBAC) system to distinguish between students, faculty, and administrative staff.
3. **Workflow Digitization:** Implement a multi-stage approval workflow for high-demand resources requiring departmental sign-off.
4. **Data Visualization:** Create an analytics dashboard to provide administrators with actionable insights into facility utilization rates.
5. **Containerized Deployment:** Ensure system portability and environment parity through full Docker containerization.

## 5. Target Users & Stakeholders
*   **Students:** Can browse available resources and submit booking requests for authorized sessions.
*   **Lecturers:** Can reserve labs for classes, approve student project bookings, and manage equipment under their supervision.
*   **Department Administrators:** Oversee all resources, resolve booking conflicts, and audit system usage via analytics.
*   **System Admins:** Manage user accounts, system configuration, and infrastructure maintenance.

## 6. Functional Requirements
*   **FR-1:** User registration and authentication via OAuth/SSO (email-based validation).
*   **FR-2:** Real-time search/filter functionality for rooms/equipment based on type, capacity, and availability.
*   **FR-3:** Automated booking validation to prevent temporal conflicts for the same resource.
*   **FR-4:** Multi-tiered approval workflow (e.g., student request → lecturer notification → approval).
*   **FR-5:** Personalized user dashboards showing active, pending, and historical booking status.
*   **FR-6:** Analytics dashboard generating reports on peak usage times and resource popularity.
*   **FR-7:** Admin management module for CRUD operations on resource metadata (room capacity, equipment status).

## 7. Non-Functional Requirements
*   **Performance:** The system shall respond to booking queries within 200ms under a load of 50 concurrent users.
*   **Security:** Enforce TLS encryption for all data in transit; implement JWT-based session management and SQL injection protection.
*   **Scalability:** The backend must be horizontally scalable via Docker/Kubernetes container orchestration.
*   **Availability:** The system shall maintain a 99% uptime during university operating hours.
*   **Usability:** The interface must adhere to WCAG 2.1 AA accessibility standards for screen readers and navigation.

## 8. System Features & Architecture
*   **Architecture:** Decoupled Client-Server architecture utilizing a RESTful or GraphQL API pattern.
*   **Data Model:** Relational schema including `Users`, `Resources`, `Bookings`, `Approvals`, and `Logs`.
*   **Service Modules:**
    *   *Identity Service:* Manages authentication and RBAC roles.
    *   *Booking Engine:* Handles conflict detection logic.
    *   *Analytics Service:* Aggregates historical database logs for visualization.
*   **Integrations:** Supabase Auth for security, PostgreSQL for transactional integrity.

## 9. Technical Requirements & Toolchain
*   **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS.
*   **Backend:** Next.js Serverless Functions or Node.js/Express API.
*   **Database:** PostgreSQL (via Supabase).
*   **Deployment:** Docker / Docker Compose for local/staging environments.
*   **Versioning:** Git (GitHub) following Conventional Commits standards.

## 10. Expected Deliverables
*   **Milestone 1:** System Architecture Design Document, Database ERD, and low-fidelity UI/UX wireframes.
*   **Milestone 2:** Functional prototype featuring CRUD operations, RBAC authentication, and conflict detection logic (documented via GitHub commits/PRs).
*   **Final Release:** Fully deployed containerized system, comprehensive automated test suite (Unit & Integration), and a formal Capstone Report (PDF) covering technical challenges and post-mortem analysis.

## 11. Project Constraints & Assumptions
*   **Regulatory:** The system must comply with institutional data privacy policies regarding student academic records.
*   **Technical:** No legacy system integration is required; this is a greenfield project.
*   **Computational:** The system will assume a maximum of 5,000 concurrent resource entries.
*   **Ethics:** Students must implement "Fair Use" policies to prevent resource hoarding.

## 12. Evaluation Criteria & Grading Rubric
*   **System Architecture (25%):** Depth of database design, modularity of code, and implementation of design patterns.
*   **Feature Completeness (30%):** Adherence to FR-1 through FR-7 and robustness of the booking conflict logic.
*   **Git Attribution & Collaboration (20%):** Evaluation of commit frequency, branch management, and equitable distribution of labor.
*   **Testing & Documentation (15%):** Quality of test coverage (Jest/Cypress) and clarity of the technical project documentation.
*   **Final Defense & Presentation (10%):** Ability to explain architectural choices, handle peer questioning, and perform a successful live demonstration.

</details>

## 8. Student Groups (26 Groups, 104 Members) & Stored AI Evaluations

| Group # | Group ID | Group Name | Members (`student_id`) | Tier | Linked GitHub Repo | AI Score | Final Score | AI Model / Source | Summary Excerpt |
|---|---|---|---|---|---|---:|---:|---|---|
| 1 | `grp-proj-su-csc3040-1` | Team Nova-01 | `SU2026001`, `SU2026002`, `SU2026003`, `SU2026004` | high | `https://github.com/novatech-csc3040/team-nova-01` | 77/100 | 77/100 | `evaluation-fallback` (fallback) | Evaluated 3 uploaded deliverable(s) and 3 source file(s) with linked GitHub repository.... |
| 2 | `grp-proj-su-csc3040-2` | Team Nova-02 | `SU2026005`, `SU2026006`, `SU2026007`, `SU2026008` | high | `https://github.com/novatech-csc3040/team-nova-02` | 92/100 | 92/100 | `gemini-3.1-flash-lite` (gemini) | The team successfully delivered a high-quality, functional Smart Campus Resource & Lab Booking System. The dat... |
| 3 | `grp-proj-su-csc3040-3` | Team Nova-03 | `SU2026009`, `SU2026010`, `SU2026011`, `SU2026012` | high | `https://github.com/novatech-csc3040/team-nova-03` | 88/100 | 88/100 | `gemini-3.1-flash-lite` (gemini) | The team demonstrated a high level of technical competency, particularly in database management and backend va... |
| 4 | `grp-proj-su-csc3040-4` | Team Nova-04 | `SU2026013`, `SU2026014`, `SU2026015`, `SU2026016` | high | `https://github.com/novatech-csc3040/team-nova-04` | 77/100 | 77/100 | `evaluation-fallback` (fallback) | Evaluated 3 uploaded deliverable(s) and 3 source file(s) with linked GitHub repository.... |
| 5 | `grp-proj-su-csc3040-5` | Team Nova-05 | `SU2026017`, `SU2026018`, `SU2026019`, `SU2026020` | high | `https://github.com/novatech-csc3040/team-nova-05` | 77/100 | 77/100 | `evaluation-fallback` (fallback) | Evaluated 3 uploaded deliverable(s) and 3 source file(s) with linked GitHub repository.... |
| 6 | `grp-proj-su-csc3040-6` | Team Nova-06 | `SU2026021`, `SU2026022`, `SU2026023`, `SU2026024` | high | `https://github.com/novatech-csc3040/team-nova-06` | 95/100 | 95/100 | `gemini-3.5-flash-lite` (gemini) | The group delivered an exceptional project for CSC3040, demonstrating robust understanding of full-stack devel... |
| 7 | `grp-proj-su-csc3040-7` | Team Nova-07 | `SU2026025`, `SU2026026`, `SU2026027`, `SU2026028` | high | `https://github.com/novatech-csc3040/team-nova-07` | 95/100 | 95/100 | `gemini-3.5-flash-lite` (gemini) | Team Nova has delivered an exceptionally well-engineered Smart Campus Resource & Lab Booking System for CSC304... |
| 8 | `grp-proj-su-csc3040-8` | Team Nova-08 | `SU2026029`, `SU2026030`, `SU2026031`, `SU2026032` | high | `https://github.com/novatech-csc3040/team-nova-08` | 95/100 | 95/100 | `gemini-3.5-flash-lite` (gemini) | The student group delivered an exceptionally well-engineered Smart Campus Resource & Lab Booking System for CS... |
| 9 | `grp-proj-su-csc3040-9` | Team Nova-09 | `SU2026033`, `SU2026034`, `SU2026035`, `SU2026036` | high | `https://github.com/novatech-csc3040/team-nova-09` | 88/100 | 88/100 | `gemini-3.1-flash-lite` (gemini) | Team Nova has delivered a robust and technically proficient booking system that adheres well to database norma... |
| 10 | `grp-proj-su-csc3040-10` | Team Nova-10 | `SU2026037`, `SU2026038`, `SU2026039`, `SU2026040` | high | `https://github.com/novatech-csc3040/team-nova-10` | 77/100 | 77/100 | `evaluation-fallback` (fallback) | Evaluated 3 uploaded deliverable(s) and 3 source file(s) with linked GitHub repository.... |
| 11 | `grp-proj-su-csc3040-11` | Team Nova-11 | `SU2026041`, `SU2026042`, `SU2026043`, `SU2026044` | medium | `https://github.com/novatech-csc3040/team-nova-11` | 45/100 | 45/100 | `gemini-3.5-flash-lite` (gemini) | The group has made a foundational start by submitting the proposal, ER diagram, and setting up an Express API ... |
| 12 | `grp-proj-su-csc3040-12` | Team Nova-12 | `SU2026045`, `SU2026046`, `SU2026047`, `SU2026048` | medium | `https://github.com/novatech-csc3040/team-nova-12` | 35/100 | 35/100 | `gemini-3.1-flash-lite` (gemini) | The project is in a very early, incomplete stage. The team has established a basic server structure, but the c... |
| 13 | `grp-proj-su-csc3040-13` | Team Nova-13 | `SU2026049`, `SU2026050`, `SU2026051`, `SU2026052` | medium | `https://github.com/novatech-csc3040/team-nova-13` | 45/100 | 45/100 | `gemini-3.5-flash-lite` (gemini) | The group has made a modest start by uploading a proposal and ER diagram, along with a rudimentary Express ser... |
| 14 | `grp-proj-su-csc3040-14` | Team Nova-14 | `SU2026053`, `SU2026054`, `SU2026055`, `SU2026056` | medium | `https://github.com/novatech-csc3040/team-nova-14` | 40/100 | 40/100 | `gemini-3.5-flash-lite` (gemini) | The team successfully uploaded the project proposal and ER diagram, establishing a basic Express API skeleton ... |
| 15 | `grp-proj-su-csc3040-15` | Team Nova-15 | `SU2026057`, `SU2026058`, `SU2026059`, `SU2026060` | medium | `https://github.com/novatech-csc3040/team-nova-15` | 45/100 | 45/100 | `gemini-3.5-flash-lite` (gemini) | The team successfully initiated the repository, set up an Express API skeleton, and uploaded the project propo... |
| 16 | `grp-proj-su-csc3040-16` | Team Nova-16 | `SU2026061`, `SU2026062`, `SU2026063`, `SU2026064` | medium | `https://github.com/novatech-csc3040/team-nova-16` | 77/100 | 77/100 | `evaluation-fallback` (fallback) | Evaluated 2 uploaded deliverable(s) and 2 source file(s) with linked GitHub repository.... |
| 17 | `grp-proj-su-csc3040-17` | Team Nova-17 | `SU2026065`, `SU2026066`, `SU2026067`, `SU2026068` | medium | `https://github.com/novatech-csc3040/team-nova-17` | 77/100 | 77/100 | `evaluation-fallback` (fallback) | Evaluated 2 uploaded deliverable(s) and 2 source file(s) with linked GitHub repository.... |
| 18 | `grp-proj-su-csc3040-18` | Team Nova-18 | `SU2026069`, `SU2026070`, `SU2026071`, `SU2026072` | medium | `https://github.com/novatech-csc3040/team-nova-18` | 45/100 | 45/100 | `gemini-3.5-flash-lite` (gemini) | The team has initiated the project by uploading a proposal and ER diagram, along with a rudimentary Express se... |
| 19 | `grp-proj-su-csc3040-19` | Team Nova-19 | `SU2026073`, `SU2026074`, `SU2026075`, `SU2026076` | medium | `https://github.com/novatech-csc3040/team-nova-19` | 77/100 | 77/100 | `evaluation-fallback` (fallback) | Evaluated 2 uploaded deliverable(s) and 2 source file(s) with linked GitHub repository.... |
| 20 | `grp-proj-su-csc3040-20` | Team Nova-20 | `SU2026077`, `SU2026078`, `SU2026079`, `SU2026080` | medium | `https://github.com/novatech-csc3040/team-nova-20` | 45/100 | 45/100 | `gemini-3.5-flash-lite` (gemini) | Team Nova-20 has established a basic Express skeleton and uploaded initial proposal and ER diagram deliverable... |
| 21 | `grp-proj-su-csc3040-21` | Team Nova-21 | `SU2026081`, `SU2026082`, `SU2026083`, `SU2026084` | partial | `https://github.com/novatech-csc3040/team-nova-21` | 27/100 | 27/100 | `gemini-3.5-flash-lite` (gemini) | The group submitted a project proposal and initialized a basic Flask endpoint, but failed to deliver the final... |
| 22 | `grp-proj-su-csc3040-22` | Team Nova-22 | `SU2026085`, `SU2026086`, `SU2026087`, `SU2026088` | partial | `https://github.com/novatech-csc3040/team-nova-22` | 15/100 | 15/100 | `gemini-3.1-flash-lite` (gemini) | The project is significantly incomplete and lacks the required core components, documentation, and database de... |
| 23 | `grp-proj-su-csc3040-23` | Team Nova-23 | `SU2026089`, `SU2026090`, `SU2026091`, `SU2026092` | partial | `https://github.com/novatech-csc3040/team-nova-23` | 32/100 | 32/100 | `gemini-3.5-flash-lite` (gemini) | The group submitted a project proposal and a rudimentary Flask application skeleton with a single hardcoded en... |
| 24 | `grp-proj-su-csc3040-24` | Team Nova-24 | `SU2026093`, `SU2026094`, `SU2026095`, `SU2026096` | partial | `https://github.com/novatech-csc3040/team-nova-24` | 15/100 | 15/100 | `gemini-3.1-flash-lite` (gemini) | The project submission is critically incomplete, lacking essential database design, system documentation, and ... |
| 25 | `grp-proj-su-csc3040-25` | Team Nova-25 | `SU2026097`, `SU2026098`, `SU2026099`, `SU2026100` | proposal_only | `None` | 15/100 | 15/100 | `gemini-3.1-flash-lite` (gemini) | The project submission is highly incomplete, consisting only of a proposal document with no supporting impleme... |
| 26 | `grp-proj-su-csc3040-26` | Team Nova-26 | `SU2026101`, `SU2026102`, `SU2026103`, `SU2026104` | no_submission | `None` | 0/100 | 0/100 | `evaluation-policy-no-submission` (deterministic) | No GitHub repository or deliverables were submitted by this group yet. Marks set to 0 across criteria pending ... |

### 8.1 Stored Criterion-Level Breakdown (`evaluation_criterion_scores`, Sampled Across All 5 Submission Tiers)

| Group | Evaluation ID | Criterion | Max | Awarded | Feedback Excerpt |
|---|---|---|---:|---:|---|
| G1 (Team Nova-01) | `e3dc7fe0-9d74-4d47-99f6-49b317c41081` | Proposal Alignment & Architecture | 25 | 19 | Submitted documentation deliverable verified. |
| G1 (Team Nova-01) | `e3dc7fe0-9d74-4d47-99f6-49b317c41081` | Code Implementation & Quality | 35 | 26 | Evaluated 3 repository file(s) with sandbox execution output. |
| G1 (Team Nova-01) | `e3dc7fe0-9d74-4d47-99f6-49b317c41081` | ER Diagram & Database Correctness | 20 | 16 | Database/ER artifact observed. |
| G1 (Team Nova-01) | `e3dc7fe0-9d74-4d47-99f6-49b317c41081` | Final Report & System Documentation | 20 | 16 | GitHub repository linked (4 commit(s) observed). |
| G2 (Team Nova-02) | `2ae505a4-d519-440e-aae7-c4321a01fc84` | Proposal Alignment & Architecture | 25 | 25 | Project architecture aligns well with the proposal; implementation reflects the planned 5-table sche |
| G2 (Team Nova-02) | `2ae505a4-d519-440e-aae7-c4321a01fc84` | Code Implementation & Quality | 35 | 32 | Code is clean and modular. The use of PostgreSQL tstzrange in src/app/api/bookings/route.ts provides |
| G2 (Team Nova-02) | `2ae505a4-d519-440e-aae7-c4321a01fc84` | ER Diagram & Database Correctness | 20 | 20 | The sql/schema.sql file is well-structured, implements 3NF, correctly uses PRIMARY/FOREIGN KEY const |
| G2 (Team Nova-02) | `2ae505a4-d519-440e-aae7-c4321a01fc84` | Final Report & System Documentation | 20 | 15 | Deliverables were successfully uploaded. Documentation is clear, although the repository README coul |
| G6 (Team Nova-06) | `8ca0d667-d76f-4b66-9752-36e1fd9a5daa` | Proposal Alignment & Architecture | 25 | 24 | Proposal uploaded as Group_6_Proposal.pdf. Architecture successfully aligns with the smart campus re |
| G6 (Team Nova-06) | `8ca0d667-d76f-4b66-9752-36e1fd9a5daa` | Code Implementation & Quality | 35 | 34 | Clean implementation in src/app/api/bookings/route.ts featuring robust time-interval overlap checkin |
| G6 (Team Nova-06) | `8ca0d667-d76f-4b66-9752-36e1fd9a5daa` | ER Diagram & Database Correctness | 20 | 19 | ER diagram uploaded (Group_6_ER.png). SQL schema in sql/schema.sql accurately implements all 5 norma |
| G6 (Team Nova-06) | `8ca0d667-d76f-4b66-9752-36e1fd9a5daa` | Final Report & System Documentation | 20 | 18 | Final report uploaded (Group_6_FinalReport.pdf). Documentation is thorough, detailing the architectu |
| G11 (Team Nova-11) | `99e39d82-8880-47f4-8550-75d64bc602f2` | Proposal Alignment & Architecture | 25 | 15 | The proposal was uploaded (Group_11_Proposal.pdf), and a basic Express API skeleton was initialized  |
| G11 (Team Nova-11) | `99e39d82-8880-47f4-8550-75d64bc602f2` | Code Implementation & Quality | 35 | 15 | In src/routes/bookings.js, the implementation is incomplete, leaving explicit TODO comments for crit |
| G11 (Team Nova-11) | `99e39d82-8880-47f4-8550-75d64bc602f2` | ER Diagram & Database Correctness | 20 | 15 | The ER diagram was uploaded (Group_11_ER.png) and schema.sql creates basic 'labs' and 'bookings' tab |
| G11 (Team Nova-11) | `99e39d82-8880-47f4-8550-75d64bc602f2` | Final Report & System Documentation | 20 | 0 | The Final Report was not uploaded by the deadline, resulting in zero marks for this section due to m |
| G21 (Team Nova-21) | `f72e49b8-1ba9-4570-a753-e6b9ef672d48` | Proposal Alignment & Architecture | 25 | 18 | The project proposal was successfully uploaded as Group_21_Proposal.pdf. However, GitHub telemetry s |
| G21 (Team Nova-21) | `f72e49b8-1ba9-4570-a753-e6b9ef672d48` | Code Implementation & Quality | 35 | 9 | The repository only contains a single minimal file (index.py) with a basic Flask endpoint returning  |
| G21 (Team Nova-21) | `f72e49b8-1ba9-4570-a753-e6b9ef672d48` | ER Diagram & Database Correctness | 20 | 0 | No ER diagram was uploaded, and no database schema, models, or migration files exist in the reposito |
| G21 (Team Nova-21) | `f72e49b8-1ba9-4570-a753-e6b9ef672d48` | Final Report & System Documentation | 20 | 0 | The final report was not uploaded, and the repository lacks README instructions, system documentatio |
| G25 (Team Nova-25) | `b71f965f-cc05-43a4-85cf-e9860eef04be` | Proposal Alignment & Architecture | 25 | 15 | The project proposal 'Team_Nova_25_Proposal.pdf' was submitted; however, there is no evidence of arc |
| G25 (Team Nova-25) | `b71f965f-cc05-43a4-85cf-e9860eef04be` | Code Implementation & Quality | 35 | 0 | No source code files were uploaded, no GitHub repository link was provided, and no commits or branch |
| G25 (Team Nova-25) | `b71f965f-cc05-43a4-85cf-e9860eef04be` | ER Diagram & Database Correctness | 20 | 0 | The ER Diagram was not uploaded, making it impossible to evaluate the database schema or data modeli |
| G25 (Team Nova-25) | `b71f965f-cc05-43a4-85cf-e9860eef04be` | Final Report & System Documentation | 20 | 0 | No final report or system documentation was provided for this assessment. |
| G26 (Team Nova-26) | `d8b1364f-589e-48e6-9d68-e862ff614ab7` | Proposal Alignment & Architecture | 25 | 0 | No GitHub repository, source code, or deliverables were submitted for "Proposal Alignment & Architec |
| G26 (Team Nova-26) | `d8b1364f-589e-48e6-9d68-e862ff614ab7` | Code Implementation & Quality | 35 | 0 | No GitHub repository, source code, or deliverables were submitted for "Code Implementation & Quality |
| G26 (Team Nova-26) | `d8b1364f-589e-48e6-9d68-e862ff614ab7` | ER Diagram & Database Correctness | 20 | 0 | No GitHub repository, source code, or deliverables were submitted for "ER Diagram & Database Correct |
| G26 (Team Nova-26) | `d8b1364f-589e-48e6-9d68-e862ff614ab7` | Final Report & System Documentation | 20 | 0 | No GitHub repository, source code, or deliverables were submitted for "Final Report & System Documen |

## 9. Coding Quiz (`quiz-su-csc3040-1`) & 104 Student Participations

| Field | Value |
|---|---|
| **Quiz ID** | `quiz-su-csc3040-1` |
| **Title** | Data Structures & Algorithmic Logic Practical |
| **Course / Batch** | `CSC3040` / Batch `3.2` |
| **Lecturer** | undefined (`undefined`) |
| **4-Digit Join PIN** | `4826` |
| **Status** | `finished` |
| **Total Participants** | 104 / 104 CS Batch 3.2 students |
| **Score Statistics** | Avg: **24.41/30** \| High: **30/30** \| Low: **2/30** |

### 9.1 Stored Quiz Questions (3)

| Q# | Question ID | Language | Max Marks | Prompt |
|---|---|---|---:|---|
| Q1 | `q-su-1` | python | 10 | Write a Python function `two_sum(nums, target)` that returns the indices of two numbers in `nums` that add up to `target` in O(n) time using a dictionary. |
| Q2 | `q-su-2` | python | 10 | Write a recursive Python function `binary_search(arr, low, high, target)` that returns the index of `target` in a sorted list `arr`, or -1 if not found. |
| Q3 | `q-su-3` | python | 10 | Write a Python function `is_balanced(s)` using a list as a stack to check whether brackets `()`, `{}`, `[]` in string `s` are balanced. |

### 9.2 All 104 Quiz Submissions Stored in `quiz_submissions`

| # | Student ID | Full Name | Email | Auto-Submitted | Time Spent (s) | Q1 | Q2 | Q3 | Total Score | Max | Evaluation Feedback Excerpt |
|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | `SU2026001` | Kasun Perera | `su2026001@sampleuni.edu` | false | 600 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 2 | `SU2026002` | Nethmi Dissanayake | `su2026002@sampleuni.edu` | false | 637 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 3 | `SU2026003` | Tharushi Wijesinghe | `su2026003@sampleuni.edu` | false | 674 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 4 | `SU2026004` | Kavindu Amarasinghe | `su2026004@sampleuni.edu` | false | 711 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 5 | `SU2026005` | Dilshan Bandara | `su2026005@sampleuni.edu` | false | 748 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 6 | `SU2026006` | Hasini Kumara | `su2026006@sampleuni.edu` | false | 785 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 7 | `SU2026007` | Sahan Mendis | `su2026007@sampleuni.edu` | false | 822 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 8 | `SU2026008` | Amaya Silva | `su2026008@sampleuni.edu` | false | 859 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 9 | `SU2026009` | Isuru Rajapaksha | `su2026009@sampleuni.edu` | false | 896 | 10 | 10 | 6 | 26 | 30 | Solid performance across hash maps and recursion. Stack implementation needs improvement to sup |
| 10 | `SU2026010` | Oshadi Karunaratne | `su2026010@sampleuni.edu` | true | 933 | 2 | 1 | 0 | 3 | 30 | Incomplete submission. Needs to review required data structures and algorithms. |
| 11 | `SU2026011` | Pasindu Ranasinghe | `su2026011@sampleuni.edu` | false | 970 | 10 | 10 | 10 | 30 | 30 | Outstanding submission with optimal implementations across all questions. |
| 12 | `SU2026012` | Ravindu Wickramasinghe | `su2026012@sampleuni.edu` | false | 1007 | 10 | 10 | 10 | 30 | 30 | Outstanding submission with optimal implementations across all questions. |
| 13 | `SU2026013` | Sanduni Ratnayake | `su2026013@sampleuni.edu` | false | 1044 | 10 | 10 | 10 | 30 | 30 | Outstanding submission with optimal implementations across all questions. |
| 14 | `SU2026014` | Chamath De Silva | `su2026014@sampleuni.edu` | false | 1081 | 10 | 10 | 10 | 30 | 30 | Outstanding submission with optimal implementations across all questions. |
| 15 | `SU2026015` | Malithi Fernando | `su2026015@sampleuni.edu` | false | 1118 | 7 | 10 | 8 | 25 | 30 | Good performance overall. Pay attention to time complexity constraints (O(n) for Q1) and strict |
| 16 | `SU2026016` | Dinuka Gunawardena | `su2026016@sampleuni.edu` | false | 1155 | 7 | 10 | 8 | 25 | 30 | Good performance overall. Pay attention to time complexity constraints (O(n) for Q1) and strict |
| 17 | `SU2026017` | Hiruni Pathirana | `su2026017@sampleuni.edu` | false | 1192 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 18 | `SU2026018` | Shehan Samaraweera | `su2026018@sampleuni.edu` | false | 1229 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 19 | `SU2026019` | Anushka Senanayake | `su2026019@sampleuni.edu` | false | 1266 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 20 | `SU2026020` | Nipun Alwis | `su2026020@sampleuni.edu` | true | 1303 | 9 | 9 | 0 | 18 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 18/30. |
| 21 | `SU2026021` | Sachini Subasinghe | `su2026021@sampleuni.edu` | false | 1340 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 22 | `SU2026022` | Bhanuka Jayawardena | `su2026022@sampleuni.edu` | false | 1377 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 23 | `SU2026023` | Thilini Herath | `su2026023@sampleuni.edu` | false | 1414 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 24 | `SU2026024` | Charith Liyanage | `su2026024@sampleuni.edu` | false | 1451 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 25 | `SU2026025` | Dilhara Perera | `su2026025@sampleuni.edu` | false | 1488 | 5 | 10 | 5 | 20 | 30 | Solid performance on recursion, but needs to focus on time complexity optimization and precise  |
| 26 | `SU2026026` | Gayan Dissanayake | `su2026026@sampleuni.edu` | false | 1525 | 5 | 10 | 5 | 20 | 30 | Good foundation, but must implement robust logic for matching pairs and utilize hash maps for t |
| 27 | `SU2026027` | Imesha Wijesinghe | `su2026027@sampleuni.edu` | false | 1562 | 5 | 10 | 5 | 20 | 30 | Good overall grasp of recursion, but need to improve on algorithmic efficiency and data structu |
| 28 | `SU2026028` | Janith Amarasinghe | `su2026028@sampleuni.edu` | false | 1599 | 10 | 9 | 3 | 22 | 30 | Strong performance on hash map logic, but recursion base cases and stack validation need more r |
| 29 | `SU2026029` | Kaveesha Bandara | `su2026029@sampleuni.edu` | false | 1636 | 10 | 9 | 3 | 22 | 30 | Solid algorithm usage for Q1, but must improve boundary and input validation for Q2 and Q3. |
| 30 | `SU2026030` | Lahiru Kumara | `su2026030@sampleuni.edu` | true | 1673 | 2 | 0 | 0 | 2 | 30 | Performance significantly below requirements; please review fundamental lecture materials. |
| 31 | `SU2026031` | Madhavi Mendis | `su2026031@sampleuni.edu` | false | 610 | 10 | 10 | 10 | 30 | 30 | Outstanding performance. You have mastered the core data structures and algorithmic logic requi |
| 32 | `SU2026032` | Nuwan Silva | `su2026032@sampleuni.edu` | false | 647 | 10 | 10 | 10 | 30 | 30 | Outstanding performance. Your solutions are clean, efficient, and demonstrate a deep understand |
| 33 | `SU2026033` | Paboda Rajapaksha | `su2026033@sampleuni.edu` | false | 684 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 34 | `SU2026034` | Rukshan Karunaratne | `su2026034@sampleuni.edu` | false | 721 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 35 | `SU2026035` | Sewwandi Ranasinghe | `su2026035@sampleuni.edu` | false | 758 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 36 | `SU2026036` | Supun Wickramasinghe | `su2026036@sampleuni.edu` | false | 795 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 37 | `SU2026037` | Upeksha Ratnayake | `su2026037@sampleuni.edu` | false | 832 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 38 | `SU2026038` | Vimukthi De Silva | `su2026038@sampleuni.edu` | false | 869 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 39 | `SU2026039` | Yasiru Fernando | `su2026039@sampleuni.edu` | false | 906 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 40 | `SU2026040` | Zainab Gunawardena | `su2026040@sampleuni.edu` | true | 943 | 9 | 9 | 0 | 18 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 18/30. |
| 41 | `SU2026041` | Aamir Pathirana | `su2026041@sampleuni.edu` | false | 980 | 10 | 10 | 10 | 30 | 30 | Excellent performance. All algorithmic requirements met perfectly. |
| 42 | `SU2026042` | Razim Samaraweera | `su2026042@sampleuni.edu` | false | 1017 | 10 | 10 | 10 | 30 | 30 | Perfect submission. Well done. |
| 43 | `SU2026043` | Aysha Senanayake | `su2026043@sampleuni.edu` | false | 1054 | 10 | 10 | 10 | 30 | 30 | Excellent understanding of data structures. |
| 44 | `SU2026044` | Fathima Alwis | `su2026044@sampleuni.edu` | false | 1091 | 10 | 10 | 10 | 30 | 30 | High proficiency in algorithmic implementation. |
| 45 | `SU2026045` | Hassan Subasinghe | `su2026045@sampleuni.edu` | false | 1128 | 5 | 10 | 5 | 20 | 30 | Good fundamental understanding, but failed to optimize complexity on Q1 and logic on Q3. |
| 46 | `SU2026046` | Ibrahim Jayawardena | `su2026046@sampleuni.edu` | false | 1165 | 5 | 10 | 5 | 20 | 30 | Performance is adequate but needs attention to detail on O(n) requirements and stack comparison |
| 47 | `SU2026047` | Khadija Herath | `su2026047@sampleuni.edu` | false | 1202 | 5 | 10 | 5 | 20 | 30 | Algorithmic logic is clear, but needs improvement in complexity awareness and data structure us |
| 48 | `SU2026048` | Mohamed Liyanage | `su2026048@sampleuni.edu` | false | 1239 | 9 | 10 | 2 | 21 | 30 | Strong coding ability in Q1 and Q2, but Q3 implementation was far too simplistic for the requir |
| 49 | `SU2026049` | Nadia Perera | `su2026049@sampleuni.edu` | false | 1276 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 50 | `SU2026050` | Omar Dissanayake | `su2026050@sampleuni.edu` | true | 1313 | 9 | 9 | 0 | 18 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 18/30. |
| 51 | `SU2026051` | Riyaz Wijesinghe | `su2026051@sampleuni.edu` | false | 1350 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 52 | `SU2026052` | Salma Amarasinghe | `su2026052@sampleuni.edu` | false | 1387 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 53 | `SU2026053` | Tariq Bandara | `su2026053@sampleuni.edu` | false | 1424 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 54 | `SU2026054` | Yusuf Kumara | `su2026054@sampleuni.edu` | false | 1461 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 55 | `SU2026055` | Achini Mendis | `su2026055@sampleuni.edu` | false | 1498 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 56 | `SU2026056` | Buddhika Silva | `su2026056@sampleuni.edu` | false | 1535 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 57 | `SU2026057` | Chathura Rajapaksha | `su2026057@sampleuni.edu` | false | 1572 | 5 | 10 | 8 | 23 | 30 | Good performance on recursion and basic stack logic. Need to focus on time complexity constrain |
| 58 | `SU2026058` | Dinesh Karunaratne | `su2026058@sampleuni.edu` | false | 1609 | 10 | 10 | 5 | 25 | 30 | Strong performance on algorithmic logic for Hash Maps and Binary Search. Stack implementation i |
| 59 | `SU2026059` | Erandi Ranasinghe | `su2026059@sampleuni.edu` | false | 1646 | 10 | 10 | 5 | 25 | 30 | Demonstrates good grasp of search and hashing; improvement needed on data structure handling fo |
| 60 | `SU2026060` | Gayani Wickramasinghe | `su2026060@sampleuni.edu` | true | 1683 | 2 | 0 | 0 | 2 | 30 | Significant portions of the quiz were missing or incorrect. Please review the course materials  |
| 61 | `SU2026061` | Harsha Ratnayake | `su2026061@sampleuni.edu` | false | 620 | 10 | 10 | 10 | 30 | 30 | Outstanding submission. Excellent demonstration of efficient algorithmic patterns. |
| 62 | `SU2026062` | Indika De Silva | `su2026062@sampleuni.edu` | false | 657 | 10 | 10 | 10 | 30 | 30 | Excellent work. All solutions are highly efficient and correct. |
| 63 | `SU2026063` | Jayantha Fernando | `su2026063@sampleuni.edu` | false | 694 | 10 | 10 | 10 | 30 | 30 | Outstanding work, all concepts correctly applied. |
| 64 | `SU2026064` | Kalani Gunawardena | `su2026064@sampleuni.edu` | false | 731 | 10 | 10 | 10 | 30 | 30 | Excellent performance throughout the quiz. |
| 65 | `SU2026065` | Lakshitha Pathirana | `su2026065@sampleuni.edu` | false | 768 | 5 | 10 | 5 | 20 | 30 | Good performance on recursive logic, but needs to focus on optimal time complexity for hash map |
| 66 | `SU2026066` | Manoj Samaraweera | `su2026066@sampleuni.edu` | false | 805 | 5 | 10 | 5 | 20 | 30 | Similar to Student 1, requires better understanding of hash map lookups and robust stack valida |
| 67 | `SU2026067` | Nadeesha Senanayake | `su2026067@sampleuni.edu` | false | 842 | 5 | 10 | 5 | 20 | 30 | Consistency across logic and mistakes observed. |
| 68 | `SU2026068` | Pradeep Alwis | `su2026068@sampleuni.edu` | false | 879 | 10 | 8 | 3 | 21 | 30 | Strong grasp of hash maps but lacks robustness in recursion base cases and general stack handli |
| 69 | `SU2026069` | Ruwan Subasinghe | `su2026069@sampleuni.edu` | false | 916 | 10 | 8 | 3 | 21 | 30 | Good start, please prioritize edge cases in recursive functions. |
| 70 | `SU2026070` | Shalini Jayawardena | `su2026070@sampleuni.edu` | true | 953 | 2 | 0 | 0 | 2 | 30 | Substantial parts of the quiz were missing or incomplete. |
| 71 | `SU2026071` | Thushara Herath | `su2026071@sampleuni.edu` | false | 990 | 10 | 10 | 10 | 30 | 30 | Excellent submission, demonstrates a high proficiency in the covered topics. |
| 72 | `SU2026072` | Udara Liyanage | `su2026072@sampleuni.edu` | false | 1027 | 10 | 10 | 10 | 30 | 30 | Outstanding submission. Very precise code. |
| 73 | `SU2026073` | Vikum Perera | `su2026073@sampleuni.edu` | false | 1064 | 10 | 10 | 10 | 30 | 30 | Excellent performance. All algorithmic requirements met perfectly. |
| 74 | `SU2026074` | Wathsala Dissanayake | `su2026074@sampleuni.edu` | false | 1101 | 10 | 10 | 10 | 30 | 30 | High quality submission across all topics. |
| 75 | `SU2026075` | Yohan Wijesinghe | `su2026075@sampleuni.edu` | false | 1138 | 5 | 9 | 7 | 21 | 30 | Good foundation, but must focus on optimizing time complexity and handling complex stack valida |
| 76 | `SU2026076` | Anjali Amarasinghe | `su2026076@sampleuni.edu` | false | 1175 | 5 | 9 | 7 | 21 | 30 | Correctly identified recursive and stack usage, but failed O(n) time complexity and comprehensi |
| 77 | `SU2026077` | Bimsara Bandara | `su2026077@sampleuni.edu` | false | 1212 | 5 | 9 | 7 | 21 | 30 | Basic logic is present, but missing specific data structure pattern requirements. |
| 78 | `SU2026078` | Chamod Kumara | `su2026078@sampleuni.edu` | false | 1249 | 10 | 9 | 5 | 24 | 30 | Strong on algorithm usage but weak on robust input handling and edge cases. |
| 79 | `SU2026079` | Deshan Mendis | `su2026079@sampleuni.edu` | false | 1286 | 10 | 9 | 5 | 24 | 30 | Code is efficient but brittle regarding required input constraints. |
| 80 | `SU2026080` | Eshani Silva | `su2026080@sampleuni.edu` | true | 1323 | 2 | 1 | 0 | 3 | 30 | Submission is highly incomplete. Please revise all course material regarding basic algorithms. |
| 81 | `SU2026081` | Gihan Rajapaksha | `su2026081@sampleuni.edu` | false | 1360 | 10 | 10 | 10 | 30 | 30 | Excellent performance across all data structures and algorithmic tasks. |
| 82 | `SU2026082` | Hansika Karunaratne | `su2026082@sampleuni.edu` | false | 1397 | 10 | 10 | 10 | 30 | 30 | Consistent and correct application of required algorithms. |
| 83 | `SU2026083` | Ishan Ranasinghe | `su2026083@sampleuni.edu` | false | 1434 | 10 | 10 | 10 | 30 | 30 | Strong grasp of required data structures. |
| 84 | `SU2026084` | Janani Wickramasinghe | `su2026084@sampleuni.edu` | false | 1471 | 10 | 10 | 10 | 30 | 30 | Excellent understanding of core algorithms. |
| 85 | `SU2026085` | Kusal Ratnayake | `su2026085@sampleuni.edu` | false | 1508 | 5 | 10 | 5 | 20 | 30 | Good fundamental logic, but struggled with optimal data structure utilization for Q1 and edge-c |
| 86 | `SU2026086` | Lihini De Silva | `su2026086@sampleuni.edu` | false | 1545 | 5 | 10 | 5 | 20 | 30 | Functionally acceptable but missed constraints on time complexity and logic validation. |
| 87 | `SU2026087` | Menaka Fernando | `su2026087@sampleuni.edu` | false | 1582 | 5 | 10 | 5 | 20 | 30 | Code functions but lacks necessary algorithmic efficiency and validation rigor. |
| 88 | `SU2026088` | Nirmal Gunawardena | `su2026088@sampleuni.edu` | false | 1619 | 9 | 8 | 3 | 20 | 30 | Shows good start but requires more attention to robust validation and comprehensive edge case h |
| 89 | `SU2026089` | Piumi Pathirana | `su2026089@sampleuni.edu` | false | 1656 | 10 | 9 | 5 | 24 | 30 | Solid performance on search and hashing, but bracket validation logic needs to handle type matc |
| 90 | `SU2026090` | Rashmi Samaraweera | `su2026090@sampleuni.edu` | true | 1693 | 2 | 0 | 0 | 2 | 30 | Submission is incomplete. Please ensure all sections are addressed in future assignments. |
| 91 | `SU2026091` | Sanjeewa Senanayake | `su2026091@sampleuni.edu` | false | 630 | 10 | 10 | 10 | 30 | 30 | Excellent work. You have demonstrated a clear understanding of hash maps, recursion, and stack  |
| 92 | `SU2026092` | Tharaka Alwis | `su2026092@sampleuni.edu` | false | 667 | 10 | 10 | 10 | 30 | 30 | Excellent performance throughout the quiz. |
| 93 | `SU2026093` | Udeshika Subasinghe | `su2026093@sampleuni.edu` | false | 704 | 10 | 10 | 10 | 30 | 30 | Excellent work. |
| 94 | `SU2026094` | Vihanga Jayawardena | `su2026094@sampleuni.edu` | false | 741 | 10 | 10 | 10 | 30 | 30 | Excellent work. |
| 95 | `SU2026095` | Waruna Herath | `su2026095@sampleuni.edu` | false | 778 | 7 | 10 | 8 | 25 | 30 | Good overall effort. Please focus on optimizing algorithm time complexity (hash map usage) and  |
| 96 | `SU2026096` | Yashodha Liyanage | `su2026096@sampleuni.edu` | false | 815 | 7 | 10 | 8 | 25 | 30 | Good overall effort. Focus on optimizing time complexity to O(n) and implementing strict bracke |
| 97 | `SU2026097` | Akila Perera | `su2026097@sampleuni.edu` | false | 852 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 98 | `SU2026098` | Binuri Dissanayake | `su2026098@sampleuni.edu` | false | 889 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 99 | `SU2026099` | Chanaka Wijesinghe | `su2026099@sampleuni.edu` | false | 926 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 100 | `SU2026100` | Devindi Amarasinghe | `su2026100@sampleuni.edu` | true | 963 | 9 | 9 | 0 | 18 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 18/30. |
| 101 | `SU2026101` | Eranga Bandara | `su2026101@sampleuni.edu` | false | 1000 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 102 | `SU2026102` | Gavindu Kumara | `su2026102@sampleuni.edu` | false | 1037 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 103 | `SU2026103` | Heshan Mendis | `su2026103@sampleuni.edu` | false | 1074 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
| 104 | `SU2026104` | Inoka Silva | `su2026104@sampleuni.edu` | false | 1111 | 9 | 9 | 9 | 27 | 30 | Evaluated 3 question(s) strictly according to lecturer criteria. Total score: 27/30. |
