import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { teamMembers, teams, users, submissions } from "@chipcrowd/db/schema";
import { assertTeamMember } from "../auth/roles";
import { requireUser } from "../auth/session";
import type { User } from "../auth/session";
import type { ApiEnv } from "../env";

type Deps = { db: Db; env: ApiEnv };

function slugify(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!slug) throw new HTTPException(400, { message: "invalid team name" });
  return slug;
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if ("code" in err && (err as { code: string }).code === "23505") return true;
  if ("cause" in err) return isUniqueViolation((err as { cause: unknown }).cause);
  return false;
}

async function getTeam(db: Db, teamId: string) {
  const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team) throw new HTTPException(404, { message: "team not found" });
  return team;
}

async function lookupUser(db: Db, login: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(sql`lower(${users.login})`, login.toLowerCase()))
    .limit(1);
  return user ?? null;
}

function toTeam(team: typeof teams.$inferSelect) {
  return {
    id: team.id,
    name: team.name,
    slug: team.slug,
    captainUserId: team.captainUserId,
    createdAt: team.createdAt.toISOString(),
  };
}

async function requireMemberOrAdmin(db: Db, teamId: string, user: User) {
  const team = await getTeam(db, teamId);
  if (user.role === "admin") return team;
  await assertTeamMember(db, teamId, user.id);
  return team;
}

async function requireCaptainOrAdmin(db: Db, teamId: string, user: User) {
  const team = await getTeam(db, teamId);
  if (user.role === "admin") return team;
  if (team.captainUserId !== user.id) {
    throw new HTTPException(403, { message: "captain or admin only" });
  }
  return team;
}

export function teamRoutes(deps: Deps) {
  const app = new Hono<{ Variables: { db: Db } }>();

  app.post("/teams", async (c) => {
    const user = await requireUser(c);
    let body: { name?: unknown };
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }
    if (!body.name || typeof body.name !== "string") {
      throw new HTTPException(400, { message: "name required" });
    }

    const slug = slugify(body.name);
    let team;
    try {
      team = await deps.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(teams)
          .values({
            name: body.name.trim(),
            slug,
            captainUserId: user.id,
          })
          .returning();
        if (!row) throw new Error("team insert failed");
        await tx.insert(teamMembers).values({ teamId: row.id, userId: user.id });
        return row;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new HTTPException(409, { message: "team slug already exists" });
      }
      throw err;
    }

    return c.json(toTeam(team), 201);
  });

  app.get("/teams/mine", async (c) => {
    const user = await requireUser(c);
    const rows = await deps.db
      .select({
        id: teams.id,
        name: teams.name,
        slug: teams.slug,
        captainUserId: teams.captainUserId,
        createdAt: teams.createdAt,
      })
      .from(teamMembers)
      .innerJoin(teams, eq(teamMembers.teamId, teams.id))
      .where(eq(teamMembers.userId, user.id));

    return c.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        captainUserId: r.captainUserId,
        isCaptain: r.captainUserId === user.id,
        createdAt: r.createdAt.toISOString(),
      })),
    );
  });

  app.get("/teams/:id", async (c) => {
    const user = await requireUser(c);
    const team = await requireMemberOrAdmin(deps.db, c.req.param("id"), user);
    const members = await deps.db
      .select({
        login: users.login,
        avatarUrl: users.avatarUrl,
        userId: users.id,
      })
      .from(teamMembers)
      .innerJoin(users, eq(teamMembers.userId, users.id))
      .where(eq(teamMembers.teamId, team.id));

    return c.json({
      ...toTeam(team),
      members: members.map((m) => ({
        userId: m.userId,
        login: m.login,
        avatarUrl: m.avatarUrl,
        isCaptain: m.userId === team.captainUserId,
      })),
    });
  });

  app.patch("/teams/:id", async (c) => {
    const user = await requireUser(c);
    await requireCaptainOrAdmin(deps.db, c.req.param("id"), user);

    let body: { name?: unknown };
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }
    if (!body.name || typeof body.name !== "string") {
      throw new HTTPException(400, { message: "name required" });
    }
    const name = body.name.trim();
    if (!name) {
      throw new HTTPException(400, { message: "name required" });
    }

    const [team] = await deps.db
      .update(teams)
      .set({ name })
      .where(eq(teams.id, c.req.param("id")))
      .returning();
    if (!team) throw new HTTPException(404, { message: "team not found" });

    return c.json(toTeam(team));
  });

  app.post("/teams/:id/members", async (c) => {
    const user = await requireUser(c);
    const teamId = c.req.param("id");
    await requireCaptainOrAdmin(deps.db, teamId, user);

    let body: { login?: unknown };
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }
    if (!body.login || typeof body.login !== "string") {
      throw new HTTPException(400, { message: "login required" });
    }

    const target = await lookupUser(deps.db, body.login);
    if (!target) throw new HTTPException(400, { message: "user not found" });

    try {
      await deps.db.insert(teamMembers).values({ teamId, userId: target.id });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new HTTPException(409, { message: "already a team member" });
      }
      throw err;
    }

    return c.json({ userId: target.id, login: target.login }, 201);
  });

  app.delete("/teams/:id/members/:login", async (c) => {
    const user = await requireUser(c);
    const teamId = c.req.param("id");
    const team = await requireCaptainOrAdmin(deps.db, teamId, user);

    const target = await lookupUser(deps.db, c.req.param("login"));
    if (!target) throw new HTTPException(400, { message: "user not found" });
    if (target.id === team.captainUserId) {
      throw new HTTPException(400, { message: "cannot remove captain" });
    }

    const deleted = await deps.db
      .delete(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, target.id)))
      .returning();
    if (!deleted[0]) throw new HTTPException(404, { message: "not a team member" });

    return c.json({ ok: true });
  });

  app.delete("/teams/:id", async (c) => {
    const user = await requireUser(c);
    const team = await requireCaptainOrAdmin(deps.db, c.req.param("id"), user);
    const [ref] = await deps.db
      .select({ id: submissions.id })
      .from(submissions)
      .where(eq(submissions.teamId, team.id))
      .limit(1);
    if (ref) throw new HTTPException(409, { message: "team has submissions" });
    await deps.db.delete(teamMembers).where(eq(teamMembers.teamId, team.id));
    await deps.db.delete(teams).where(eq(teams.id, team.id));
    return c.json({ ok: true });
  });

  return app;
}
