const BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:3000";

export type ChallengeModelRef = { slug: string; title: string };

export type Challenge = {
  slug: string;
  title: string;
  descriptionMd: string;
  repo: string;
  processLib: string;
  maxArea: number | null;
  minFreq: number | null;
  minAccuracy: number | null;
  active: boolean;
  organizer: string | null;
  tags: string[] | null;
  images: string[];
  models: ChallengeModelRef[];
};

export type Model = {
  slug: string;
  title: string;
  summary: string;
  specs: Record<string, unknown>;
  analysis: Record<string, unknown> | null;
  active: boolean;
};

export type DesignCard = {
  challengeSlug: string;
  challengeTitle: string;
  teamId: string;
  teamName: string;
  login: string;
  avatarUrl: string;
  submissionId: string;
  latency: number;
  area: number;
  freq: number;
  accuracy: number;
};

export type Submission = {
  id: string;
  challengeSlug: string;
  teamId: string;
  userId: string;
  branch: string;
  commitSha: string;
  commitMessage: string;
  status: "queued" | "running" | "succeeded" | "failed";
  area: number | null;
  freq: number | null;
  accuracy: number | null;
  latency: number | null;
  constraintsOk: boolean | null;
  error: string | null;
  logPath: string | null;
  log?: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type LeaderboardRow = {
  rank: number;
  teamId: string;
  teamName: string;
  login: string;
  avatarUrl: string;
  branch: string;
  commitSha: string;
  latency: number;
  area: number;
  freq: number;
  accuracy: number;
  finishedAt: string | null;
};

export type AppRole = "visitor" | "member" | "admin";

export type MeTeam = {
  id: string;
  name: string;
  slug: string;
  isCaptain: boolean;
};

export type Me = {
  id: string;
  login: string;
  avatarUrl: string;
  role: AppRole;
  teams: MeTeam[];
};

export type Team = {
  id: string;
  name: string;
  slug: string;
  captainUserId: string;
  createdAt: string;
  isCaptain?: boolean;
};

export type TeamMember = {
  userId: string;
  login: string;
  avatarUrl: string;
  isCaptain: boolean;
};

export type TeamDetail = Team & { members: TeamMember[] };

export type AdminTeam = {
  id: string;
  name: string;
  slug: string;
  captainUserId: string;
  captainLogin: string;
  createdAt: string;
};

export type Branch = { name: string };
export type BranchTip = { sha: string; message: string };

export type ChallengeCreate = {
  slug: string;
  title: string;
  descriptionMd: string;
  repo: string;
  processLib: string;
  maxArea: number | null;
  minFreq: number | null;
  minAccuracy: number | null;
  active: boolean;
  organizer?: string;
  tags?: string[];
  images: string[];
  modelSlugs: string[];
};

export type ModelCreate = {
  slug: string;
  title: string;
  summary: string;
  specs: Record<string, unknown>;
  analysis: Record<string, unknown> | null;
  active: boolean;
};

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const text = await res.text();
  if (!res.ok) {
    let message = text || `${res.status} ${res.statusText}`;
    if (text) {
      try {
        const body = JSON.parse(text) as { error?: string };
        if (typeof body.error === "string") message = body.error;
      } catch {
        // not JSON; keep raw text
      }
    }
    throw new Error(message);
  }
  if (text === "") return undefined as T;
  return JSON.parse(text) as T;
}

export const api = {
  base: BASE,
  me: () => req<Me>("/me"),
  logout: () => req<{ ok: boolean }>("/auth/logout", { method: "POST" }),
  challenges: () => req<Challenge[]>("/challenges"),
  challenge: (slug: string) => req<Challenge>(`/challenges/${slug}`),
  leaderboard: (slug: string) =>
    req<LeaderboardRow[]>(`/challenges/${slug}/leaderboard`),
  mySubmissions: (slug: string) =>
    req<Submission[]>(`/challenges/${slug}/submissions?mine=1`),
  submission: (id: string) => req<Submission>(`/submissions/${id}`),
  submit: (slug: string, branch: string, teamId: string) =>
    req<Submission>(`/challenges/${slug}/submissions`, {
      method: "POST",
      body: JSON.stringify({ branch, teamId }),
    }),
  rerun: (id: string) =>
    req<Submission>(`/submissions/${id}/rerun`, { method: "POST" }),
  voidSubmission: (id: string) =>
    req<Submission>(`/admin/submissions/${id}/void`, { method: "POST" }),
  branches: (q: string) =>
    req<Branch[]>(`/repos/buckyball/branches?q=${encodeURIComponent(q)}`),
  branchTip: (name: string) =>
    req<BranchTip>(`/repos/buckyball/branches/${encodeURIComponent(name)}`),

  createTeam: (name: string) =>
    req<Team>("/teams", { method: "POST", body: JSON.stringify({ name }) }),
  myTeams: () => req<Team[]>("/teams/mine"),
  team: (id: string) => req<TeamDetail>(`/teams/${id}`),
  renameTeam: (id: string, name: string) =>
    req<Team>(`/teams/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  addMember: (teamId: string, login: string) =>
    req<{ userId: string; login: string }>(`/teams/${teamId}/members`, {
      method: "POST",
      body: JSON.stringify({ login }),
    }),
  removeMember: (teamId: string, login: string) =>
    req<{ ok: boolean }>(
      `/teams/${teamId}/members/${encodeURIComponent(login)}`,
      { method: "DELETE" },
    ),
  deleteTeam: (id: string) =>
    req<{ ok: boolean }>(`/teams/${id}`, { method: "DELETE" }),

  models: () => req<Model[]>("/models"),
  model: (slug: string) => req<Model>(`/models/${encodeURIComponent(slug)}`),
  homeDesigns: () => req<DesignCard[]>("/home/designs"),

  adminChallenges: () => req<Challenge[]>("/admin/challenges"),
  createChallenge: (body: ChallengeCreate) =>
    req<Challenge>("/admin/challenges", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  patchChallenge: (body: Partial<ChallengeCreate> & { slug: string }) =>
    req<Challenge>("/admin/challenges", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteChallenge: (slug: string) =>
    req<{ ok: boolean; slug: string }>(`/admin/challenges/${encodeURIComponent(slug)}`, {
      method: "DELETE",
    }),
  adminModels: () => req<Model[]>("/admin/models"),
  createModel: (body: ModelCreate) =>
    req<Model>("/admin/models", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  patchModel: (slug: string, body: Partial<Omit<ModelCreate, "slug">>) =>
    req<Model>(`/admin/models/${encodeURIComponent(slug)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteModel: (slug: string) =>
    req<{ ok: boolean; slug: string }>(`/admin/models/${encodeURIComponent(slug)}`, {
      method: "DELETE",
    }),
  setUserRole: (login: string, role: "user" | "admin") =>
    req<{ login: string; role: string }>(
      `/admin/users/${encodeURIComponent(login)}/role`,
      { method: "POST", body: JSON.stringify({ role }) },
    ),
  adminTeams: () => req<AdminTeam[]>("/admin/teams"),
};
