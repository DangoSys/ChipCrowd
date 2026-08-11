import { describe, expect, test } from "bun:test";
import { createDb, requireDatabaseUrl } from "@chipcrowd/db";
import { teamMembers, teams, users, sessions } from "@chipcrowd/db/schema";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { COOKIE_NAME, createSession } from "../auth/session";
import type { ApiEnv } from "../env";

describe("GET /me", () => {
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

  async function me(token: string) {
    return app.request("/me", {
      headers: { Cookie: `${COOKIE_NAME}=${token}` },
    });
  }

  test("401 without session", async () => {
    const res = await app.request("/me");
    expect(res.status).toBe(401);
  });

  test("visitor when no team membership", async () => {
    const suffix = crypto.randomUUID();
    const [user] = await db
      .insert(users)
      .values({
        githubId: `gh-${suffix}`,
        login: `visitor-${suffix}`,
        avatarUrl: "https://example.com/a.png",
      })
      .returning();
    const token = await createSession(db, user.id);

    const res = await me(token);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      id: user.id,
      login: user.login,
      avatarUrl: user.avatarUrl,
      role: "visitor",
      teams: [],
    });

    await cleanupUser(user.id);
  });

  test("member with teams and isCaptain", async () => {
    const suffix = crypto.randomUUID();
    const [captain] = await db
      .insert(users)
      .values({
        githubId: `gh-cap-${suffix}`,
        login: `cap-${suffix}`,
        avatarUrl: "https://example.com/c.png",
      })
      .returning();
    const [member] = await db
      .insert(users)
      .values({
        githubId: `gh-mem-${suffix}`,
        login: `mem-${suffix}`,
        avatarUrl: "https://example.com/m.png",
      })
      .returning();
    const [team] = await db
      .insert(teams)
      .values({
        name: `Team ${suffix}`,
        slug: `team-${suffix}`,
        captainUserId: captain.id,
      })
      .returning();
    await db.insert(teamMembers).values([
      { teamId: team.id, userId: captain.id },
      { teamId: team.id, userId: member.id },
    ]);

    const capToken = await createSession(db, captain.id);
    const memToken = await createSession(db, member.id);

    const capRes = await me(capToken);
    expect(capRes.status).toBe(200);
    const capBody = await capRes.json();
    expect(capBody.role).toBe("member");
    expect(capBody.teams).toEqual([
      { id: team.id, name: team.name, slug: team.slug, isCaptain: true },
    ]);

    const memRes = await me(memToken);
    expect(memRes.status).toBe(200);
    const memBody = await memRes.json();
    expect(memBody.role).toBe("member");
    expect(memBody.teams).toEqual([
      { id: team.id, name: team.name, slug: team.slug, isCaptain: false },
    ]);

    await db.delete(teamMembers).where(eq(teamMembers.teamId, team.id));
    await db.delete(teams).where(eq(teams.id, team.id));
    await cleanupUser(captain.id);
    await cleanupUser(member.id);
  });

  test("admin role even with zero teams", async () => {
    const suffix = crypto.randomUUID();
    const [user] = await db
      .insert(users)
      .values({
        githubId: `gh-admin-${suffix}`,
        login: `admin-${suffix}`,
        avatarUrl: "https://example.com/ad.png",
        role: "admin",
      })
      .returning();
    const token = await createSession(db, user.id);

    const res = await me(token);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe("admin");
    expect(body.teams).toEqual([]);

    await cleanupUser(user.id);
  });
});
