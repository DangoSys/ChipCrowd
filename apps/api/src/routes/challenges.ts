import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { toChallengeRow, type ChallengeRow } from "@chipcrowd/shared";
import type { ApiEnv } from "../env";
import { challengeModels, challenges, models, submissions, teams, users } from "@chipcrowd/db/schema";
import { and, asc, eq, inArray } from "drizzle-orm";

type ChallengeDeps = {
  db: Db;
  env: ApiEnv;
};

export type ChallengeModelRef = { slug: string; title: string };

export function toPublicChallenge(c: ChallengeRow, models: ChallengeModelRef[] = []) {
  return {
    slug: c.slug,
    title: c.title,
    descriptionMd: c.descriptionMd,
    repo: c.repo,
    processLib: c.processLib,
    maxArea: c.maxArea ?? null,
    minFreq: c.minFreq ?? null,
    minAccuracy: c.minAccuracy ?? null,
    active: c.active,
    organizer: c.organizer ?? null,
    tags: c.tags ?? null,
    images: c.images,
    models,
  };
}

export async function requireChallenge(db: Db, slug: string): Promise<ChallengeRow> {
  const rows = await db.select().from(challenges).where(eq(challenges.slug, slug)).limit(1);
  const row = rows[0];
  if (!row) throw new HTTPException(404, { message: `challenge not found: ${slug}` });
  return toChallengeRow(row);
}

export async function loadChallengeModels(db: Db, challengeSlug: string): Promise<ChallengeModelRef[]> {
  return db
    .select({ slug: models.slug, title: models.title })
    .from(challengeModels)
    .innerJoin(models, eq(challengeModels.modelSlug, models.slug))
    .where(eq(challengeModels.challengeSlug, challengeSlug))
    .orderBy(asc(models.slug));
}

async function loadModelsByChallengeSlugs(
  db: Db,
  slugs: string[],
): Promise<Map<string, ChallengeModelRef[]>> {
  const map = new Map<string, ChallengeModelRef[]>();
  for (const slug of slugs) map.set(slug, []);
  if (slugs.length === 0) return map;

  const rows = await db
    .select({
      challengeSlug: challengeModels.challengeSlug,
      slug: models.slug,
      title: models.title,
    })
    .from(challengeModels)
    .innerJoin(models, eq(challengeModels.modelSlug, models.slug))
    .where(inArray(challengeModels.challengeSlug, slugs))
    .orderBy(asc(challengeModels.challengeSlug), asc(models.slug));

  for (const r of rows) {
    const list = map.get(r.challengeSlug);
    if (!list) throw new Error(`unexpected challenge slug in model bind: ${r.challengeSlug}`);
    list.push({ slug: r.slug, title: r.title });
  }
  return map;
}

export type LeaderboardCandidate = {
  submissionId: string;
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
  finishedAt: Date | null;
};

export function pickBestPerTeam(rows: LeaderboardCandidate[]): LeaderboardCandidate[] {
  const best = new Map<string, LeaderboardCandidate>();
  for (const r of rows) {
    const prev = best.get(r.teamId);
    if (!prev) {
      best.set(r.teamId, r);
      continue;
    }
    if (r.latency < prev.latency) {
      best.set(r.teamId, r);
      continue;
    }
    if (r.latency !== prev.latency) continue;
    if (!r.finishedAt || !prev.finishedAt) {
      throw new Error(`leaderboard tie missing finishedAt: team ${r.teamId}`);
    }
    if (r.finishedAt < prev.finishedAt) best.set(r.teamId, r);
  }
  return [...best.values()].sort((a, b) => {
    if (a.latency !== b.latency) return a.latency - b.latency;
    if (!a.finishedAt || !b.finishedAt) {
      throw new Error(`leaderboard sort missing finishedAt: team ${a.teamId} vs ${b.teamId}`);
    }
    return a.finishedAt.getTime() - b.finishedAt.getTime();
  });
}

export async function loadLeaderboardCandidates(
  db: Db,
  challengeSlug: string,
): Promise<LeaderboardCandidate[]> {
  const rows = await db
    .select({
      submissionId: submissions.id,
      teamId: submissions.teamId,
      teamName: teams.name,
      login: users.login,
      avatarUrl: users.avatarUrl,
      branch: submissions.branch,
      commitSha: submissions.commitSha,
      latency: submissions.latency,
      area: submissions.area,
      freq: submissions.freq,
      accuracy: submissions.accuracy,
      finishedAt: submissions.finishedAt,
    })
    .from(submissions)
    .innerJoin(teams, eq(submissions.teamId, teams.id))
    .innerJoin(users, eq(submissions.userId, users.id))
    .where(
      and(
        eq(submissions.challengeSlug, challengeSlug),
        eq(submissions.status, "succeeded"),
        eq(submissions.constraintsOk, true),
      ),
    );

  return rows.map((r) => {
    if (r.latency == null) throw new Error(`leaderboard row missing latency: team ${r.teamId}`);
    if (r.area == null) throw new Error(`leaderboard row missing area: team ${r.teamId}`);
    if (r.freq == null) throw new Error(`leaderboard row missing freq: team ${r.teamId}`);
    if (r.accuracy == null) throw new Error(`leaderboard row missing accuracy: team ${r.teamId}`);
    return {
      submissionId: r.submissionId,
      teamId: r.teamId,
      teamName: r.teamName,
      login: r.login,
      avatarUrl: r.avatarUrl,
      branch: r.branch,
      commitSha: r.commitSha,
      latency: r.latency,
      area: r.area,
      freq: r.freq,
      accuracy: r.accuracy,
      finishedAt: r.finishedAt,
    };
  });
}

export function challengeRoutes(deps: ChallengeDeps) {
  const app = new Hono<{ Variables: { db: Db } }>();

  app.get("/challenges", async (c) => {
    const rows = await deps.db
      .select()
      .from(challenges)
      .where(eq(challenges.active, true))
      .orderBy(asc(challenges.slug));
    const modelMap = await loadModelsByChallengeSlugs(
      deps.db,
      rows.map((r) => r.slug),
    );
    return c.json(
      rows.map((r) => {
        const bound = modelMap.get(r.slug);
        if (!bound) throw new Error(`challenge models map missing slug: ${r.slug}`);
        return toPublicChallenge(toChallengeRow(r), bound);
      }),
    );
  });

  app.get("/challenges/:slug", async (c) => {
    const challenge = await requireChallenge(deps.db, c.req.param("slug"));
    const bound = await loadChallengeModels(deps.db, challenge.slug);
    return c.json(toPublicChallenge(challenge, bound));
  });

  app.get("/challenges/:slug/leaderboard", async (c) => {
    const challenge = await requireChallenge(deps.db, c.req.param("slug"));
    const candidates = await loadLeaderboardCandidates(deps.db, challenge.slug);
    const best = pickBestPerTeam(candidates);
    return c.json(
      best.map((r, i) => ({
        rank: i + 1,
        teamId: r.teamId,
        teamName: r.teamName,
        login: r.login,
        avatarUrl: r.avatarUrl,
        branch: r.branch,
        commitSha: r.commitSha,
        latency: r.latency,
        area: r.area,
        freq: r.freq,
        accuracy: r.accuracy,
        finishedAt: r.finishedAt?.toISOString() ?? null,
      })),
    );
  });

  return app;
}
