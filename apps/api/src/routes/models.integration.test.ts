import { describe, expect, test } from "bun:test";
import { createDb, requireDatabaseUrl, seedChallenges } from "@chipcrowd/db";
import { models, submissions, teams, users } from "@chipcrowd/db/schema";
import { eq, inArray } from "drizzle-orm";
import { createApp } from "../app";
import type { ApiEnv } from "../env";

describe("models + home designs API (DB)", () => {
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
  const inactiveSlug = `inactive-${suffix}`;

  test("setup seed", async () => {
    await seedChallenges(db);
  });

  test("GET /models returns active seeded models", async () => {
    const res = await app.request("/models");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { slug: string; title: string; active: boolean }[];
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBeGreaterThanOrEqual(1);
    expect(body.every((m) => m.active === true)).toBe(true);
    expect(body.some((m) => m.slug === "lenet")).toBe(true);
  });

  test("GET /models excludes inactive", async () => {
    await db.insert(models).values({
      slug: inactiveSlug,
      title: "Inactive Model",
      specs: { model_family: inactiveSlug, variant: "default", model_id: inactiveSlug },
      active: false,
    });

    const res = await app.request("/models");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { slug: string }[];
    expect(body.some((m) => m.slug === inactiveSlug)).toBe(false);
  });

  test("GET /models/:slug returns model", async () => {
    const res = await app.request("/models/lenet");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { slug: string; title: string };
    expect(body.slug).toBe("lenet");
    expect(typeof body.title).toBe("string");
  });

  test("GET /models/:slug 404 when missing", async () => {
    const res = await app.request("/models/no-such-model");
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/model not found/);
  });

  test("GET /challenges/:slug includes models", async () => {
    const res = await app.request("/challenges/pebble");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { models: { slug: string; title: string }[] };
    expect(Array.isArray(body.models)).toBe(true);
    expect(body.models.length).toBeGreaterThanOrEqual(1);
    expect(body.models.every((m) => typeof m.slug === "string" && typeof m.title === "string")).toBe(
      true,
    );
  });

  test("GET /home/designs returns designs array with #1 rows", async () => {
    const [u] = await db
      .insert(users)
      .values({
        githubId: `gh-home-${suffix}`,
        login: `home-${suffix}`,
        avatarUrl: "https://example.com/home.png",
      })
      .returning();
    userIds.push(u.id);

    const [t] = await db
      .insert(teams)
      .values({ name: `Home-${suffix}`, slug: `home-${suffix}`, captainUserId: u.id })
      .returning();
    teamIds.push(t.id);

    const [sub] = await db
      .insert(submissions)
      .values({
        challengeSlug: "pebble",
        teamId: t.id,
        userId: u.id,
        branch: "main",
        commitSha: `sha-home-${suffix}`,
        commitMessage: "msg",
        status: "succeeded",
        area: 10,
        freq: 300,
        accuracy: 0.95,
        latency: 12,
        constraintsOk: true,
        finishedAt: new Date("2026-02-01T00:00:00Z"),
      })
      .returning();
    submissionIds.push(sub.id);

    const res = await app.request("/home/designs");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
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
    }[];

    expect(Array.isArray(body)).toBe(true);
    const pebble = body.find((r) => r.challengeSlug === "pebble");
    expect(pebble).toBeDefined();
    expect(pebble!.teamId).toBe(t.id);
    expect(pebble!.submissionId).toBe(sub.id);
    expect(typeof pebble!.latency).toBe("number");
    expect(typeof pebble!.area).toBe("number");
    expect(typeof pebble!.freq).toBe("number");
    expect(typeof pebble!.accuracy).toBe("number");
  });

  test("cleanup fixtures", async () => {
    if (submissionIds.length) {
      await db.delete(submissions).where(inArray(submissions.id, submissionIds));
    }
    if (teamIds.length) {
      await db.delete(teams).where(inArray(teams.id, teamIds));
    }
    if (userIds.length) {
      await db.delete(users).where(inArray(users.id, userIds));
    }
    await db.delete(models).where(eq(models.slug, inactiveSlug));
  });
});
