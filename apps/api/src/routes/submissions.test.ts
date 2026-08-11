import { describe, expect, test } from "bun:test";
import { createDb, requireDatabaseUrl } from "@chipcrowd/db";
import { sessions, teamMembers, teams, users } from "@chipcrowd/db/schema";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { COOKIE_NAME, createSession } from "../auth/session";
import type { ApiEnv } from "../env";

describe("submissions API", () => {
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

  async function cleanupTeam(teamId: string) {
    await db.delete(teamMembers).where(eq(teamMembers.teamId, teamId));
    await db.delete(teams).where(eq(teams.id, teamId));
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

  test("POST /challenges/:slug/submissions 400 when teamId missing", async () => {
    const suffix = crypto.randomUUID();
    const [user] = await db
      .insert(users)
      .values({
        githubId: `gh-sub-${suffix}`,
        login: `sub-user-${suffix}`,
        avatarUrl: "https://example.com/s.png",
      })
      .returning();
    const token = await createSession(db, user.id);

    const res = await auth(token, {
      url: "/challenges/pebble/submissions",
      method: "POST",
      body: JSON.stringify({ branch: "main" }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("teamId required");

    await cleanupUser(user.id);
  });

  test("POST /challenges/:slug/submissions 403 when not team member", async () => {
    const suffix = crypto.randomUUID();
    const [outsider] = await db
      .insert(users)
      .values({
        githubId: `gh-out-${suffix}`,
        login: `out-${suffix}`,
        avatarUrl: "https://example.com/o.png",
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
        name: `Team ${suffix}`,
        slug: `team-${suffix}`,
        captainUserId: captain.id,
      })
      .returning();
    await db.insert(teamMembers).values({ teamId: team.id, userId: captain.id });
    const token = await createSession(db, outsider.id);

    const res = await auth(token, {
      url: "/challenges/pebble/submissions",
      method: "POST",
      body: JSON.stringify({ branch: "main", teamId: team.id }),
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("not a team member");

    await cleanupTeam(team.id);
    await cleanupUser(outsider.id);
    await cleanupUser(captain.id);
  });
});
