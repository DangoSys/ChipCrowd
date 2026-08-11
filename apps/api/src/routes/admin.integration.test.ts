import { describe, expect, test } from "bun:test";
import { createDb, requireDatabaseUrl, seedChallenges } from "@chipcrowd/db";
import { challenges, sessions, submissions, teams, users, challengeModels } from "@chipcrowd/db/schema";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { COOKIE_NAME, createSession } from "../auth/session";
import type { ApiEnv } from "../env";

describe("admin API", () => {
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

  async function cleanupUser(userId: string) {
    await db.delete(sessions).where(eq(sessions.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }

  function auth(token: string, init: RequestInit & { url: string }) {
    return app.request(init.url, {
      ...init,
      headers: {
        ...init.headers,
        Cookie: `${COOKIE_NAME}=${token}`,
        "Content-Type": "application/json",
      },
    });
  }

  test("403 for non-admin", async () => {
    const suffix = crypto.randomUUID();
    const [user] = await db
      .insert(users)
      .values({
        githubId: `gh-noadmin-${suffix}`,
        login: `noadmin-${suffix}`,
        avatarUrl: "https://example.com/n.png",
      })
      .returning();
    const token = await createSession(db, user.id);

    const res = await auth(token, { url: "/admin/challenges", method: "GET" });
    expect(res.status).toBe(403);

    await cleanupUser(user.id);
  });

  test("GET /admin/challenges lists seeded toy-ppa", async () => {
    await seedChallenges(db);
    const suffix = crypto.randomUUID();
    const [admin] = await db
      .insert(users)
      .values({
        githubId: `gh-adm-${suffix}`,
        login: `adm-${suffix}`,
        avatarUrl: "https://example.com/a.png",
        role: "admin",
      })
      .returning();
    const token = await createSession(db, admin.id);

    const res = await auth(token, { url: "/admin/challenges", method: "GET" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { slug: string }[];
    expect(body.some((c) => c.slug === "toy-ppa")).toBe(true);

    await cleanupUser(admin.id);
  });

  test("POST /admin/users/:login/role promotes user", async () => {
    const suffix = crypto.randomUUID();
    const [admin] = await db
      .insert(users)
      .values({
        githubId: `gh-adm2-${suffix}`,
        login: `adm2-${suffix}`,
        avatarUrl: "https://example.com/a2.png",
        role: "admin",
      })
      .returning();
    const [target] = await db
      .insert(users)
      .values({
        githubId: `gh-tgt-${suffix}`,
        login: `Target-${suffix}`,
        avatarUrl: "https://example.com/t.png",
      })
      .returning();
    const token = await createSession(db, admin.id);

    const res = await auth(token, {
      url: `/admin/users/${encodeURIComponent(target.login)}/role`,
      method: "POST",
      body: JSON.stringify({ role: "admin" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ login: target.login, role: "admin" });

    const [row] = await db.select().from(users).where(eq(users.id, target.id)).limit(1);
    expect(row.role).toBe("admin");

    await cleanupUser(target.id);
    await cleanupUser(admin.id);
  });

  test("GET /admin/teams lists teams", async () => {
    const suffix = crypto.randomUUID();
    const [admin] = await db
      .insert(users)
      .values({
        githubId: `gh-adm3-${suffix}`,
        login: `adm3-${suffix}`,
        avatarUrl: "https://example.com/a3.png",
        role: "admin",
      })
      .returning();
    const [captain] = await db
      .insert(users)
      .values({
        githubId: `gh-cap-${suffix}`,
        login: `cap-${suffix}`,
        avatarUrl: "https://example.com/c.png",
      })
      .returning();
    const [team] = await db
      .insert(teams)
      .values({
        name: `Admin Team ${suffix}`,
        slug: `adm-team-${suffix}`,
        captainUserId: captain.id,
      })
      .returning();
    const token = await createSession(db, admin.id);

    const res = await auth(token, { url: "/admin/teams", method: "GET" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { slug: string; captainLogin: string }[];
    const found = body.find((t) => t.slug === team.slug);
    expect(found).toBeDefined();
    expect(found!.captainLogin).toBe(captain.login);

    await db.delete(teams).where(eq(teams.id, team.id));
    await cleanupUser(captain.id);
    await cleanupUser(admin.id);
  });

  test("PATCH /admin/challenges updates active", async () => {
    await seedChallenges(db);
    const suffix = crypto.randomUUID();
    const slug = `patch-${suffix}`;
    const [admin] = await db
      .insert(users)
      .values({
        githubId: `gh-adm4-${suffix}`,
        login: `adm4-${suffix}`,
        avatarUrl: "https://example.com/a4.png",
        role: "admin",
      })
      .returning();
    await db.insert(challenges).values({
      slug,
      title: "Patch Me",
      descriptionMd: "desc",
      processLib: "sky130",
      maxArea: 50,
      minFreq: 100,
      minAccuracy: 0.8,
      evalMode: "area-power",
      active: true,
    });
    const token = await createSession(db, admin.id);

    const res = await auth(token, {
      url: "/admin/challenges",
      method: "PATCH",
      body: JSON.stringify({ slug, active: false, modelSlugs: ["lenet"] }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.active).toBe(false);

    await db.delete(challengeModels).where(eq(challengeModels.challengeSlug, slug));
    await db.delete(challenges).where(eq(challenges.slug, slug));
    await cleanupUser(admin.id);
  });

  test("POST /admin/submissions/:id/void voids submission", async () => {
    const suffix = crypto.randomUUID();
    const [admin] = await db
      .insert(users)
      .values({
        githubId: `gh-adm5-${suffix}`,
        login: `adm5-${suffix}`,
        avatarUrl: "https://example.com/a5.png",
        role: "admin",
      })
      .returning();
    const [captain] = await db
      .insert(users)
      .values({
        githubId: `gh-void-cap-${suffix}`,
        login: `void-cap-${suffix}`,
        avatarUrl: "https://example.com/vc.png",
      })
      .returning();
    const [team] = await db
      .insert(teams)
      .values({
        name: `Void Team ${suffix}`,
        slug: `void-team-${suffix}`,
        captainUserId: captain.id,
      })
      .returning();
    const [row] = await db
      .insert(submissions)
      .values({
        challengeSlug: "toy-ppa",
        teamId: team.id,
        userId: captain.id,
        branch: "main",
        commitSha: `sha-void-${suffix}`,
        commitMessage: "ok",
        status: "succeeded",
        latency: 1,
        area: 1,
        freq: 1,
        accuracy: 1,
        constraintsOk: true,
        finishedAt: new Date(),
      })
      .returning();
    const token = await createSession(db, admin.id);

    const res = await auth(token, {
      url: `/admin/submissions/${row.id}/void`,
      method: "POST",
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("failed");
    expect(body.error).toBe("voided by admin");
    expect(body.constraintsOk).toBe(false);
    expect(body.latency).toBeNull();

    await db.delete(submissions).where(eq(submissions.id, row.id));
    await db.delete(teams).where(eq(teams.id, team.id));
    await cleanupUser(captain.id);
    await cleanupUser(admin.id);
  });
});
