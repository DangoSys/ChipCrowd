import { describe, expect, test } from "bun:test";
import { createDb, requireDatabaseUrl, seedChallenges } from "@chipcrowd/db";
import { challenges, submissions, teams, users } from "@chipcrowd/db/schema";
import { eq, inArray } from "drizzle-orm";
import { createApp } from "../app";
import type { ApiEnv } from "../env";

describe("challenges API (DB)", () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required for integration tests");

  const db = createDb(requireDatabaseUrl());
  const env: ApiEnv = {
    DATABASE_URL: url,
    REDIS_URL: "redis://127.0.0.1:6379",
    GITHUB_CLIENT_ID: "test",
    GITHUB_CLIENT_SECRET: "test",
    GITHUB_CALLBACK_URL: "http://localhost:3000/auth/github/callback",
    SESSION_SECRET: "test-secret",
    WEB_ORIGIN: "http://localhost:5173",
    API_PORT: "3000",
  };
  const app = createApp({ db, env, redis: { lpush: async () => 1 } });

  const suffix = crypto.randomUUID();
  const userIds: string[] = [];
  const teamIds: string[] = [];
  const submissionIds: string[] = [];

  test("setup seed", async () => {
    await seedChallenges(db);
    const rows = await db.select().from(challenges).where(eq(challenges.slug, "pebble"));
    expect(rows.length).toBe(1);
  });

  test("GET /challenges lists active pebble", async () => {
    const res = await app.request("/challenges");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { slug: string; organizer: string; tags: string[] }[];
    expect(body.some((c) => c.slug === "toy-ppa")).toBe(false);
    const pebble = body.find((c) => c.slug === "pebble");
    expect(pebble).toBeDefined();
    expect(pebble!.organizer).toBe("DangoSys");
    expect(pebble!.tags).toEqual(["pebble"]);
  });

  test("GET /challenges/:slug returns challenge", async () => {
    const res = await app.request("/challenges/pebble");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.slug).toBe("pebble");
    expect(body.title).toBe("Pebble");
  });

  test("GET /challenges/:slug 404 when missing", async () => {
    const res = await app.request("/challenges/no-such-slug");
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toMatch(/challenge not found/);
  });

  test("GET leaderboard groups by team best latency", async () => {
    const [u1] = await db
      .insert(users)
      .values({
        githubId: `gh-lb1-${suffix}`,
        login: `lb1-${suffix}`,
        avatarUrl: "https://example.com/1.png",
      })
      .returning();
    const [u2] = await db
      .insert(users)
      .values({
        githubId: `gh-lb2-${suffix}`,
        login: `lb2-${suffix}`,
        avatarUrl: "https://example.com/2.png",
      })
      .returning();
    userIds.push(u1.id, u2.id);

    const [t1] = await db
      .insert(teams)
      .values({ name: `Alpha-${suffix}`, slug: `alpha-${suffix}`, captainUserId: u1.id })
      .returning();
    const [t2] = await db
      .insert(teams)
      .values({ name: `Beta-${suffix}`, slug: `beta-${suffix}`, captainUserId: u2.id })
      .returning();
    teamIds.push(t1.id, t2.id);

    const mk = (teamId: string, userId: string, latency: number, sha: string, day: number) => ({
      challengeSlug: "toy-ppa",
      teamId,
      userId,
      branch: "main",
      commitSha: sha,
      commitMessage: "msg",
      status: "succeeded" as const,
      area: 10,
      freq: 300,
      accuracy: 0.95,
      latency,
      constraintsOk: true,
      finishedAt: new Date(`2026-01-${String(day).padStart(2, "0")}T00:00:00Z`),
    });

    const inserted = await db
      .insert(submissions)
      .values([
        mk(t1.id, u1.id, 30, `sha-slow-${suffix}`, 10),
        mk(t1.id, u1.id, 12, `sha-fast-${suffix}`, 11),
        mk(t2.id, u2.id, 20, `sha-b-${suffix}`, 12),
      ])
      .returning({ id: submissions.id });
    submissionIds.push(...inserted.map((r) => r.id));

    const res = await app.request("/challenges/toy-ppa/leaderboard");
    expect(res.status).toBe(200);
    const rows = (await res.json()) as {
      rank: number;
      teamName: string;
      latency: number;
      commitSha: string;
    }[];

    const alpha = rows.find((r) => r.teamName === `Alpha-${suffix}`);
    const beta = rows.find((r) => r.teamName === `Beta-${suffix}`);
    expect(alpha).toBeDefined();
    expect(alpha!.latency).toBe(12);
    expect(alpha!.commitSha).toBe(`sha-fast-${suffix}`);
    expect(beta).toBeDefined();
    expect(beta!.latency).toBe(20);
    expect(rows.filter((r) => r.teamName === `Alpha-${suffix}`)).toHaveLength(1);
    expect(alpha!.rank).toBeLessThan(beta!.rank);
  });

  test("cleanup leaderboard fixtures", async () => {
    if (submissionIds.length) {
      await db.delete(submissions).where(inArray(submissions.id, submissionIds));
    }
    if (teamIds.length) {
      await db.delete(teams).where(inArray(teams.id, teamIds));
    }
    if (userIds.length) {
      await db.delete(users).where(inArray(users.id, userIds));
    }
  });
});
