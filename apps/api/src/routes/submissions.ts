import { readFile } from "node:fs/promises";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { submissions } from "@chipcrowd/db/schema";
import { assertTeamMember } from "../auth/roles";
import { requireUser } from "../auth/session";
import type { ApiEnv } from "../env";
import { GitHubApiError, getBranchTip } from "../github/branches";
import { enqueueSubmission, type RedisLike } from "../queue";
import { requireChallenge } from "./challenges";

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if ("code" in err && (err as { code: string }).code === "23505") return true;
  if ("cause" in err) return isUniqueViolation((err as { cause: unknown }).cause);
  return false;
}

type SubmissionRow = typeof submissions.$inferSelect;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseTeamId(raw: unknown): string {
  if (typeof raw !== "string" || !raw) {
    throw new HTTPException(400, { message: "teamId required" });
  }
  if (!UUID_RE.test(raw)) {
    throw new HTTPException(400, { message: "invalid teamId" });
  }
  return raw;
}

async function requireMemberOrAdmin(
  db: Db,
  teamId: string,
  user: { id: string; role: "user" | "admin" },
): Promise<void> {
  if (user.role === "admin") return;
  await assertTeamMember(db, teamId, user.id);
}

export function toPublicSubmission(row: SubmissionRow, log?: string) {
  const out: Record<string, unknown> = {
    id: row.id,
    challengeSlug: row.challengeSlug,
    teamId: row.teamId,
    userId: row.userId,
    branch: row.branch,
    commitSha: row.commitSha,
    commitMessage: row.commitMessage,
    status: row.status,
    area: row.area,
    freq: row.freq,
    accuracy: row.accuracy,
    latency: row.latency,
    constraintsOk: row.constraintsOk,
    error: row.error,
    logPath: row.logPath,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
  if (log !== undefined) out.log = log;
  return out;
}

async function readLog(path: string | null): Promise<string | undefined> {
  if (!path) return undefined;
  try {
    return await readFile(path, "utf-8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return undefined;
    throw err;
  }
}

type Deps = { db: Db; redis: RedisLike; env: ApiEnv };

export function submissionRoutes(deps: Deps) {
  const app = new Hono<{ Variables: { db: Db } }>();

  app.post("/challenges/:slug/submissions", async (c) => {
    const user = await requireUser(c);
    const challenge = await requireChallenge(deps.db, c.req.param("slug"));
    if (!challenge.active) throw new HTTPException(400, { message: "challenge is inactive" });

    let body: { branch?: unknown; teamId?: unknown };
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }
    if (!body.branch || typeof body.branch !== "string") {
      throw new HTTPException(400, { message: "branch required" });
    }
    const teamId = parseTeamId(body.teamId);
    await assertTeamMember(deps.db, teamId, user.id);

    let tip: { sha: string; message: string };
    try {
      tip = await getBranchTip(body.branch);
    } catch (err) {
      if (err instanceof GitHubApiError && err.status === 404) {
        throw new HTTPException(404, { message: err.message });
      }
      if (err instanceof GitHubApiError) {
        throw new HTTPException(502, { message: err.message });
      }
      throw err;
    }

    let row;
    try {
      [row] = await deps.db
        .insert(submissions)
        .values({
          challengeSlug: challenge.slug,
          teamId,
          userId: user.id,
          branch: body.branch,
          commitSha: tip.sha,
          commitMessage: tip.message,
          status: "queued",
        })
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new HTTPException(409, { message: "submission already exists for this commit" });
      }
      throw err;
    }
    if (!row) throw new Error("submission insert failed");

    try {
      await enqueueSubmission(deps.redis, row.id);
    } catch {
      throw new HTTPException(500, { message: "failed to enqueue submission" });
    }

    return c.json(toPublicSubmission(row), 201);
  });

  app.get("/submissions/:id", async (c) => {
    const id = c.req.param("id");
    const rows = await deps.db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    if (!rows[0]) throw new HTTPException(404, { message: `submission not found: ${id}` });

    const log = await readLog(rows[0].logPath);
    return c.json(toPublicSubmission(rows[0], log));
  });

  app.post("/submissions/:id/rerun", async (c) => {
    const user = await requireUser(c);
    const id = c.req.param("id");
    const rows = await deps.db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    const row = rows[0];
    if (!row) throw new HTTPException(404, { message: `submission not found: ${id}` });

    await requireMemberOrAdmin(deps.db, row.teamId, user);

    const [updated] = await deps.db
      .update(submissions)
      .set({
        status: "queued",
        area: null,
        freq: null,
        accuracy: null,
        latency: null,
        constraintsOk: null,
        error: null,
        logPath: null,
        startedAt: null,
        finishedAt: null,
      })
      .where(and(eq(submissions.id, id), inArray(submissions.status, ["succeeded", "failed"])))
      .returning();
    if (!updated) {
      throw new HTTPException(400, { message: "submission is not terminal" });
    }

    try {
      await enqueueSubmission(deps.redis, updated.id);
    } catch {
      throw new HTTPException(500, { message: "failed to enqueue submission" });
    }

    return c.json(toPublicSubmission(updated));
  });

  app.get("/challenges/:slug/submissions", async (c) => {
    if (c.req.query("mine") !== "1") {
      throw new HTTPException(400, { message: "mine=1 required" });
    }

    const user = await requireUser(c);
    const challenge = await requireChallenge(deps.db, c.req.param("slug"));
    const rows = await deps.db
      .select()
      .from(submissions)
      .where(and(eq(submissions.challengeSlug, challenge.slug), eq(submissions.userId, user.id)))
      .orderBy(desc(submissions.createdAt));

    return c.json(rows.map((r) => toPublicSubmission(r)));
  });

  return app;
}
