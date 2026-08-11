import { Hono } from "hono";
import type { Db } from "@chipcrowd/db";
import { challenges } from "@chipcrowd/db/schema";
import { asc, eq } from "drizzle-orm";
import { loadLeaderboardCandidates, pickBestPerTeam } from "./challenges";

type HomeDeps = {
  db: Db;
};

export function homeRoutes(deps: HomeDeps) {
  const app = new Hono<{ Variables: { db: Db } }>();

  app.get("/home/designs", async (c) => {
    const active = await deps.db
      .select({ slug: challenges.slug, title: challenges.title })
      .from(challenges)
      .where(eq(challenges.active, true))
      .orderBy(asc(challenges.slug));

    const out: {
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
    }[] = [];

    for (const ch of active) {
      const candidates = await loadLeaderboardCandidates(deps.db, ch.slug);
      const best = pickBestPerTeam(candidates);
      const top = best[0];
      if (!top) continue;
      out.push({
        challengeSlug: ch.slug,
        challengeTitle: ch.title,
        teamId: top.teamId,
        teamName: top.teamName,
        login: top.login,
        avatarUrl: top.avatarUrl,
        submissionId: top.submissionId,
        latency: top.latency,
        area: top.area,
        freq: top.freq,
        accuracy: top.accuracy,
      });
    }

    return c.json(out);
  });

  return app;
}
