export type HackathonStatus = "upcoming" | "active" | "judging" | "ended";

export interface HackathonTeamMember {
  name: string;
  email: string;
  studentId?: string;
}

export interface HackathonSubmission {
  projectTitle: string;
  repoUrl: string;
  demoUrl?: string;
  description: string;
  submittedAt: string;
  techStack: string[];
}

export interface HackathonEvaluation {
  score: number; // 0 - 100
  feedback: string;
  rank?: "1st Place (Winner)" | "2nd Place (Runner-up)" | "3rd Place" | "Honorable Mention" | "Participant";
  gradedBy: string;
  gradedAt: string;
}

export interface HackathonTeam {
  teamId: string;
  teamName: string;
  leaderName: string;
  leaderEmail: string;
  members: HackathonTeamMember[];
  registeredAt: string;
  submission?: HackathonSubmission;
  evaluation?: HackathonEvaluation;
}

export interface Hackathon {
  id: string;
  title: string;
  tagline: string;
  description: string;
  theme: string;
  organizer: string;
  organizerEmail: string;
  departmentId?: string;
  targetDepartment?: string;
  targetBatch?: string;
  adminEmail?: string;
  status: HackathonStatus;
  startDate: string; // ISO or YYYY-MM-DD
  endDate: string; // ISO or YYYY-MM-DD
  registrationDeadline: string; // ISO or YYYY-MM-DD
  duration: string;
  prizePool: string;
  minTeamSize: number;
  maxTeamSize: number;
  categories: string[];
  rules: string[];
  bannerGradient?: string;
  teams: HackathonTeam[];
  createdAt: string;
}
