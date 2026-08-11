import { describe, expect, test } from "bun:test";
import { createDb, requireDatabaseUrl } from "@chipcrowd/db";
import { sessions, submissions, teamMembers, teams, users } from "@chipcrowd/db/schema";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { COOKIE_NAME, createSession } from "../auth/session";
import type { ApiEnv } from "../env";

describe("teams API", () => {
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

  function auth(token: string, init: RequestInit = {}) {
    return app.request(init.url ?? "/", {
      ...init,
      headers: {
        ...init.headers,
        Cookie: `${COOKIE_NAME}=${token}`,
        "Content-Type": "application/json",
      },
    });
  }

  test("POST /teams creates team with captain as member", async () => {
    const suffix = crypto.randomUUID();
    const [user] = await db
      .insert(users)
      .values({
        githubId: `gh-team-${suffix}`,
        login: `team-user-${suffix}`,
        avatarUrl: "https://example.com/t.png",
      })
      .returning();
    const token = await createSession(db, user.id);

    const res = await auth(token, {
      url: "/teams",
      method: "POST",
      body: JSON.stringify({ name: "Alpha Squad" }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.name).toBe("Alpha Squad");
    expect(body.slug).toBe("alpha-squad");
    expect(body.captainUserId).toBe(user.id);

    const members = await db
      .select()
      .from(teamMembers)
      .where(eq(teamMembers.teamId, body.id));
    expect(members).toHaveLength(1);
    expect(members[0].userId).toBe(user.id);

    await cleanupTeam(body.id);
    await cleanupUser(user.id);
  });

  test("POST /teams/:id/members 400 for unknown login", async () => {
    const suffix = crypto.randomUUID();
    const [captain] = await db
      .insert(users)
      .values({
        githubId: `gh-cap2-${suffix}`,
        login: `cap2-${suffix}`,
        avatarUrl: "https://example.com/c2.png",
      })
      .returning();
    const [team] = await db
      .insert(teams)
      .values({
        name: `Team ${suffix}`,
        slug: `team2-${suffix}`,
        captainUserId: captain.id,
      })
      .returning();
    await db.insert(teamMembers).values({ teamId: team.id, userId: captain.id });
    const token = await createSession(db, captain.id);

    const res = await auth(token, {
      url: `/teams/${team.id}/members`,
      method: "POST",
      body: JSON.stringify({ login: `nobody-${suffix}` }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("user not found");

    await cleanupTeam(team.id);
    await cleanupUser(captain.id);
  });

  test("PATCH /teams/:id 400 for blank name", async () => {
    const suffix = crypto.randomUUID();
    const [captain] = await db
      .insert(users)
      .values({
        githubId: `gh-cap3-${suffix}`,
        login: `cap3-${suffix}`,
        avatarUrl: "https://example.com/c3.png",
      })
      .returning();
    const [team] = await db
      .insert(teams)
      .values({
        name: `Team ${suffix}`,
        slug: `team3-${suffix}`,
        captainUserId: captain.id,
      })
      .returning();
    await db.insert(teamMembers).values({ teamId: team.id, userId: captain.id });
    const token = await createSession(db, captain.id);

    const res = await auth(token, {
      url: `/teams/${team.id}`,
      method: "PATCH",
      body: JSON.stringify({ name: "   " }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("name required");

    await cleanupTeam(team.id);
    await cleanupUser(captain.id);
  });

  test("DELETE /teams/:id disbands team when no submissions", async () => {
    const suffix = crypto.randomUUID();
    const [captain] = await db
      .insert(users)
      .values({
        githubId: `gh-cap-del-${suffix}`,
        login: `cap-del-${suffix}`,
        avatarUrl: "https://example.com/cd.png",
      })
      .returning();
    const [member] = await db
      .insert(users)
      .values({
        githubId: `gh-mem-del-${suffix}`,
        login: `mem-del-${suffix}`,
        avatarUrl: "https://example.com/md.png",
      })
      .returning();
    const [team] = await db
      .insert(teams)
      .values({
        name: `Team ${suffix}`,
        slug: `team-del-${suffix}`,
        captainUserId: captain.id,
      })
      .returning();
    await db.insert(teamMembers).values([
      { teamId: team.id, userId: captain.id },
      { teamId: team.id, userId: member.id },
    ]);
    const token = await createSession(db, captain.id);

    const res = await auth(token, {
      url: `/teams/${team.id}`,
      method: "DELETE",
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    const members = await db
      .select()
      .from(teamMembers)
      .where(eq(teamMembers.teamId, team.id));
    expect(members).toHaveLength(0);
    const rows = await db.select().from(teams).where(eq(teams.id, team.id));
    expect(rows).toHaveLength(0);

    await cleanupUser(member.id);
    await cleanupUser(captain.id);
  });

  test("DELETE /teams/:id 409 when team has submissions", async () => {
    const suffix = crypto.randomUUID();
    const [captain] = await db
      .insert(users)
      .values({
        githubId: `gh-cap-sub-${suffix}`,
        login: `cap-sub-${suffix}`,
        avatarUrl: "https://example.com/cs.png",
      })
      .returning();
    const [team] = await db
      .insert(teams)
      .values({
        name: `Team ${suffix}`,
        slug: `team-sub-${suffix}`,
        captainUserId: captain.id,
      })
      .returning();
    await db.insert(teamMembers).values({ teamId: team.id, userId: captain.id });
    const [sub] = await db
      .insert(submissions)
      .values({
        challengeSlug: "toy-ppa",
        teamId: team.id,
        userId: captain.id,
        branch: "main",
        commitSha: `sha-sub-${suffix}`,
        commitMessage: "msg",
        status: "succeeded",
      })
      .returning();
    const token = await createSession(db, captain.id);

    const res = await auth(token, {
      url: `/teams/${team.id}`,
      method: "DELETE",
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain("team has submissions");

    await db.delete(submissions).where(eq(submissions.id, sub.id));
    await cleanupTeam(team.id);
    await cleanupUser(captain.id);
  });
});
