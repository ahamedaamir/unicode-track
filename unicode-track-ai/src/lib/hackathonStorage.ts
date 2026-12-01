import { Hackathon, HackathonTeam, HackathonSubmission, HackathonEvaluation, HackathonStatus } from "@/types/hackathon";

const STORAGE_KEY = "unicodetrack_hackathons_store_v1";
const DELETED_IDS_KEY = "unicodetrack_hackathons_deleted_v1";

function broadcastHackathonsUpdate(notify = false) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event("unicodetrack_hackathons_updated"));
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel("unicodetrack_hackathons_channel");
      bc.postMessage({ type: "hackathons_updated" });
      bc.close();
      if (notify) {
        const nbc = new BroadcastChannel("unicodetrack_notifications_channel");
        nbc.postMessage({ type: "notifications_updated" });
        nbc.close();
      }
    }
  } catch {}
}

function getDeletedIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(DELETED_IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch {}
  return new Set();
}

function addDeletedId(id: string) {
  if (typeof window === "undefined") return;
  try {
    const set = getDeletedIds();
    set.add(id);
    localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

export const initialHackathons: Hackathon[] = [
  {
    id: "unihacks-ai-2026",
    title: "UniHacks AI Global 2026",
    tagline: "Build impactful artificial intelligence solutions addressing planetary-scale challenges.",
    description: "Build impactful artificial intelligence solutions addressing real-world challenges in climate resilience, precision medicine, and intelligent accessibility. Teams will architect multi-agent systems, multimodal pipelines, or edge neural models.",
    theme: "Artificial Intelligence for Social Good & Global Resilience",
    organizer: "Faculty of Computing & Google DevFest",
    organizerEmail: "faculty.cs@university.edu",
    targetDepartment: "All Departments",
    targetBatch: "All Batches",
    status: "active",
    startDate: "2026-11-28T09:00",
    endDate: "2026-12-01T18:00",
    registrationDeadline: "2026-11-29T23:59",
    duration: "48-Hour Sprint",
    prizePool: "$15,000 in Prizes & Cloud Credits",
    minTeamSize: 1,
    maxTeamSize: 4,
    categories: ["Generative AI", "Climate Systems", "Healthcare Tech", "EdTech"],
    rules: [
      "All code and prototypes must be committed to a public GitHub repository.",
      "Teams can consist of 1 to 4 enrolled university students.",
      "Pre-existing foundational models or public APIs (Cloud AI, Vertex AI, HuggingFace) are permitted, but application logic must be original.",
      "Final submission must contain a valid repository URL, a demonstration video/link, and a comprehensive README.",
      "Plagiarism or undisclosed code theft will result in immediate disqualification."
    ],
    bannerGradient: "from-emerald-600/30 via-teal-900/20 to-transparent",
    createdAt: "2026-11-25T10:00:00Z",
    teams: [
      {
        teamId: "team-neural-pulse",
        teamName: "NeuralPulse AI",
        leaderName: "Kamal Perera",
        leaderEmail: "kamal.p@university.edu",
        registeredAt: "2026-11-26T14:20:00Z",
        members: [
          { name: "Kamal Perera", email: "kamal.p@university.edu", studentId: "TG/2021/042" },
          { name: "Devinda Silva", email: "devinda.s@university.edu", studentId: "TG/2021/045" },
          { name: "Shenali Fernando", email: "shenali.f@university.edu", studentId: "TG/2021/088" }
        ],
        submission: {
          projectTitle: "EcoScan: Multimodal Carbon Leakage Telemetry",
          repoUrl: "https://github.com/neuralpulse/ecoscan-telemetry",
          demoUrl: "https://ecoscan-demo.vercel.app",
          description: "An edge-deployed machine vision and acoustic telemetry pipeline that monitors municipal industrial zones for anomalous methane and carbon emissions in near real-time.",
          techStack: ["Next.js", "Python", "PyTorch", "FastAPI", "TailwindCSS"],
          submittedAt: "2026-11-28T16:45:00Z"
        }
      },
      {
        teamId: "team-synthetix",
        teamName: "Synthetix Agents",
        leaderName: "Aamina Razik",
        leaderEmail: "aamina.r@university.edu",
        registeredAt: "2026-11-27T09:15:00Z",
        members: [
          { name: "Aamina Razik", email: "aamina.r@university.edu", studentId: "IT21045230" },
          { name: "Tariq Mansoor", email: "tariq.m@university.edu", studentId: "IT21045238" }
        ]
      }
    ]
  },
  {
    id: "greentech-cup-2026",
    title: "GreenTech Campus Innovation Cup",
    tagline: "IoT telemetry and smart campus energy optimization.",
    description: "Develop IoT telemetry pipelines and algorithmic models to reduce university carbon footprint, manage renewable microgrids, and optimize campus chilled-water energy circulation.",
    theme: "Sustainable Smart Campus & Renewable IoT",
    organizer: "Faculty of Environmental Engineering",
    organizerEmail: "env.engineering@university.edu",
    targetDepartment: "Engineering & Technology",
    targetBatch: "Year 2 & Year 3",
    status: "upcoming",
    startDate: "2026-12-10T08:00",
    endDate: "2026-12-12T17:00",
    registrationDeadline: "2026-12-08T23:59",
    duration: "36-Hour Hackathon",
    prizePool: "$8,000 in Research Grants",
    minTeamSize: 2,
    maxTeamSize: 4,
    categories: ["Clean Energy", "Smart Campus IoT", "Circular Economy"],
    rules: [
      "Projects must incorporate hardware simulation or live campus sensor API data feeds.",
      "Cross-departmental teams are encouraged (e.g. Computing + Electrical Engineering).",
      "Mentors will be available on Discord throughout the sprint.",
      "Submissions will be evaluated on sustainability impact, technical feasibility, and prototype completeness."
    ],
    bannerGradient: "from-green-600/30 via-emerald-900/20 to-transparent",
    createdAt: "2026-11-26T11:00:00Z",
    teams: [
      {
        teamId: "team-volt-runners",
        teamName: "VoltRunners",
        leaderName: "Kavindu Wickramasinghe",
        leaderEmail: "kavindu.w@university.edu",
        registeredAt: "2026-11-27T16:00:00Z",
        members: [
          { name: "Kavindu Wickramasinghe", email: "kavindu.w@university.edu", studentId: "EG/2022/104" },
          { name: "Nuwan Bandara", email: "nuwan.b@university.edu", studentId: "EG/2022/112" }
        ]
      }
    ]
  },
  {
    id: "web3-security-sprint",
    title: "NextGen Web3 & Security Sprint",
    tagline: "Architect zero-knowledge proof protocols and resilient cryptographic storage.",
    description: "Architect zero-knowledge proof verification protocols, cryptographic storage abstractions, and resilient decentralized authentication frameworks for modern student credentials.",
    theme: "Decentralized Trust, Privacy Preserving Cryptography & Cybersecurity",
    organizer: "Department of Information Assurance & ACM Chapter",
    organizerEmail: "info.assurance@university.edu",
    targetDepartment: "Computer Science",
    targetBatch: "All Batches",
    status: "judging",
    startDate: "2026-11-20T10:00",
    endDate: "2026-11-22T20:00",
    registrationDeadline: "2026-11-19T23:59",
    duration: "48-Hour Sprint",
    prizePool: "$12,500 in Prizes & Bounties",
    minTeamSize: 1,
    maxTeamSize: 3,
    categories: ["Zero-Knowledge", "Cryptography", "Decentralized ID"],
    rules: [
      "Smart contracts must include formal fuzzing or unit test suites with >= 85% branch coverage.",
      "No proprietary closed-source SDKs allowed.",
      "Submissions are tested by the faculty security review board against simulated replay and reentrancy vectors."
    ],
    bannerGradient: "from-purple-600/30 via-indigo-900/20 to-transparent",
    createdAt: "2026-11-15T09:00:00Z",
    teams: [
      {
        teamId: "team-zk-cipher",
        teamName: "ZK-Cipher Labs",
        leaderName: "Dineth Mendis",
        leaderEmail: "dineth.m@university.edu",
        registeredAt: "2026-11-18T10:00:00Z",
        members: [
          { name: "Dineth Mendis", email: "dineth.m@university.edu", studentId: "CS/2021/014" },
          { name: "Sachini Gamage", email: "sachini.g@university.edu", studentId: "CS/2021/019" }
        ],
        submission: {
          projectTitle: "VeriGrad: ZK-SNARK University Credential Verifier",
          repoUrl: "https://github.com/zkcipher/verigrad-zk-protocol",
          demoUrl: "https://verigrad.zkproofs.dev",
          description: "Allows graduates to mathematically prove GPA benchmarks and degree conferrals to global employers without revealing individual course grades or sensitive personal identifiers.",
          techStack: ["Circom", "SnarkJS", "Rust", "TypeScript", "Next.js"],
          submittedAt: "2026-11-22T19:30:00Z"
        },
        evaluation: {
          score: 96,
          feedback: "Exceptional mathematical rigor and production-ready Circom circuits. The smart contract gas profiling is well within optimal limits.",
          rank: "1st Place (Winner)",
          gradedBy: "Dr. Aamir (Faculty Security Lead)",
          gradedAt: "2026-11-23T14:10:00Z"
        }
      },
      {
        teamId: "team-quantum-shield",
        teamName: "QuantumShield",
        leaderName: "Thilina Jayasuriya",
        leaderEmail: "thilina.j@university.edu",
        registeredAt: "2026-11-18T14:30:00Z",
        members: [
          { name: "Thilina Jayasuriya", email: "thilina.j@university.edu", studentId: "CS/2021/031" }
        ],
        submission: {
          projectTitle: "Post-Quantum Dilithium Lattice Vault",
          repoUrl: "https://github.com/thilina/quantum-dilithium-vault",
          demoUrl: "https://dilithium-vault.dev",
          description: "Post-quantum cryptographic key exchange and verifiable message authentication implementation using NIST PQC round 3 standards.",
          techStack: ["Rust", "WebAssembly", "React"],
          submittedAt: "2026-11-22T18:45:00Z"
        },
        evaluation: {
          score: 91,
          feedback: "Strong implementation of lattice-based signature algorithms. Clean WebAssembly bridge for browser verification.",
          rank: "2nd Place (Runner-up)",
          gradedBy: "Dr. Aamir (Faculty Security Lead)",
          gradedAt: "2026-11-23T15:00:00Z"
        }
      }
    ]
  }
];

export function getHackathons(): Hackathon[] {
  if (typeof window === "undefined") {
    return initialHackathons;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initialHackathons));
      return initialHackathons;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initialHackathons));
    return initialHackathons;
  } catch {
    return initialHackathons;
  }
}

export function saveHackathons(hackathons: Hackathon[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(hackathons));
    broadcastHackathonsUpdate(false);
  } catch (err) {
    console.error("Failed to save hackathons:", err);
  }
}

export async function syncHackathonsFromServer(adminEmail?: string): Promise<Hackathon[] | null> {
  if (typeof window === "undefined") return null;
  try {
    const qs = adminEmail ? `?adminEmail=${encodeURIComponent(adminEmail)}` : "";
    const res = await fetch(`/api/hackathons${qs}`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success || !data?.supabaseConfigured || !Array.isArray(data.hackathons)) {
      return null;
    }

    const deletedIds = getDeletedIds();
    const remoteList: Hackathon[] = data.hackathons;
    const map = new Map<string, Hackathon>();
    for (const h of remoteList) {
      if (!deletedIds.has(h.id)) {
        map.set(h.id, h);
      }
    }
    for (const seed of initialHackathons) {
      if (!deletedIds.has(seed.id) && !map.has(seed.id)) {
        map.set(seed.id, seed);
      }
    }

    const merged = Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return null;
  }
}

export function getHackathonById(id: string): Hackathon | undefined {
  const all = getHackathons();
  return all.find((h) => h.id === id);
}

export function createHackathon(
  data: Omit<Hackathon, "id" | "teams" | "createdAt">
): Hackathon {
  const current = getHackathons();
  const id = `hackathon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const newHackathon: Hackathon = {
    ...data,
    id,
    teams: [],
    createdAt: new Date().toISOString()
  };
  const updated = [newHackathon, ...current];
  saveHackathons(updated);

  if (typeof window !== "undefined") {
    fetch("/api/hackathons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hackathon: newHackathon }),
    })
      .then(() => broadcastHackathonsUpdate(true))
      .catch(() => {});
  }

  return newHackathon;
}

export function updateHackathon(
  id: string,
  partial: Partial<Hackathon>
): boolean {
  const current = getHackathons();
  const idx = current.findIndex((h) => h.id === id);
  if (idx === -1) return false;
  current[idx] = { ...current[idx], ...partial };
  saveHackathons(current);

  if (typeof window !== "undefined") {
    fetch("/api/hackathons", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hackathon: current[idx] }),
    })
      .then(() => broadcastHackathonsUpdate(false))
      .catch(() => {});
  }

  return true;
}

export function deleteHackathon(id: string): boolean {
  const current = getHackathons();
  const filtered = current.filter((h) => h.id !== id);
  if (filtered.length === current.length) return false;
  addDeletedId(id);
  saveHackathons(filtered);

  if (typeof window !== "undefined") {
    fetch(`/api/hackathons?id=${encodeURIComponent(id)}`, { method: "DELETE" })
      .then(() => broadcastHackathonsUpdate(false))
      .catch(() => {});
  }

  return true;
}

export function registerTeam(
  hackathonId: string,
  team: Omit<HackathonTeam, "teamId" | "registeredAt">
): { success: boolean; error?: string; team?: HackathonTeam } {
  const current = getHackathons();
  const hackathon = current.find((h) => h.id === hackathonId);
  if (!hackathon) {
    return { success: false, error: "Hackathon not found" };
  }

  // Check if student or any member already registered in a team
  const normalizedLeaderEmail = team.leaderEmail.toLowerCase().trim();
  const memberEmails = team.members.map((m) => m.email.toLowerCase().trim());
  const allEmails = [normalizedLeaderEmail, ...memberEmails];

  for (const existingTeam of hackathon.teams) {
    const existingLeader = existingTeam.leaderEmail.toLowerCase().trim();
    const existingMembers = existingTeam.members.map((m) => m.email.toLowerCase().trim());
    const existingAll = [existingLeader, ...existingMembers];

    const duplicate = allEmails.find((email) => existingAll.includes(email));
    if (duplicate) {
      return {
        success: false,
        error: `Student ${duplicate} is already registered in team "${existingTeam.teamName}".`
      };
    }
  }

  const teamId = `team-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const newTeam: HackathonTeam = {
    ...team,
    teamId,
    registeredAt: new Date().toISOString()
  };

  hackathon.teams.push(newTeam);
  saveHackathons(current);
  if (typeof window !== "undefined") {
    fetch("/api/hackathons", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hackathon }),
    }).catch(() => {});
  }
  return { success: true, team: newTeam };
}

export function submitProject(
  hackathonId: string,
  teamId: string,
  submission: HackathonSubmission
): { success: boolean; error?: string } {
  const current = getHackathons();
  const hackathon = current.find((h) => h.id === hackathonId);
  if (!hackathon) return { success: false, error: "Hackathon not found" };

  const team = hackathon.teams.find((t) => t.teamId === teamId);
  if (!team) return { success: false, error: "Team not found" };

  team.submission = submission;
  saveHackathons(current);
  if (typeof window !== "undefined") {
    fetch("/api/hackathons", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hackathon }),
    }).catch(() => {});
  }
  return { success: true };
}

export function evaluateTeam(
  hackathonId: string,
  teamId: string,
  evaluation: HackathonEvaluation
): { success: boolean; error?: string } {
  const current = getHackathons();
  const hackathon = current.find((h) => h.id === hackathonId);
  if (!hackathon) return { success: false, error: "Hackathon not found" };

  const team = hackathon.teams.find((t) => t.teamId === teamId);
  if (!team) return { success: false, error: "Team not found" };

  team.evaluation = evaluation;
  saveHackathons(current);
  if (typeof window !== "undefined") {
    fetch("/api/hackathons", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hackathon }),
    }).catch(() => {});
  }
  return { success: true };
}

export function getStudentTeam(
  hackathon: Hackathon,
  studentEmail: string
): HackathonTeam | undefined {
  if (!studentEmail) return undefined;
  const email = studentEmail.toLowerCase().trim();
  return hackathon.teams.find(
    (t) =>
      t.leaderEmail.toLowerCase().trim() === email ||
      t.members.some((m) => m.email.toLowerCase().trim() === email)
  );
}
