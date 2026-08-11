import { asc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import {
  challengeModels,
  challenges,
  models,
  submissions,
  teams,
  users,
} from "@chipcrowd/db/schema";
import type { EvalMode } from "@chipcrowd/shared";
import { assertSpecsObject, toChallengeRow } from "@chipcrowd/shared";
import { requireAdmin } from "../auth/roles";
import { requireUser } from "../auth/session";
import type { ApiEnv } from "../env";
import { loadChallengeModels, toPublicChallenge } from "./challenges";
import { toPublicSubmission } from "./submissions";

type Deps = { db: Db; env: ApiEnv };

/** Legacy DB column placeholder; worker always runs EVAL_PIPELINE. */
const LEGACY_EVAL_MODE: EvalMode = "performance";

function rejectEvalMode(body: Record<string, unknown>): void {
  if (body.evalMode !== undefined) {
    throw new HTTPException(400, {
      message: "evalMode is not configurable; functional-check, performance, and area-power always run",
    });
  }
}

function parseStr(raw: unknown, field: string): string {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new HTTPException(400, { message: `${field} required` });
  }
  return raw.trim();
}

function parseBool(raw: unknown, field: string): boolean {
  if (typeof raw !== "boolean") {
    throw new HTTPException(400, { message: `${field} required` });
  }
  return raw;
}

function parseImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    throw new HTTPException(400, { message: "images must be array" });
  }
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !item.trim()) {
      throw new HTTPException(400, { message: "images entries must be non-empty strings" });
    }
    out.push(item.trim());
  }
  return out;
}

/** null/omit → null (no gate). Finite number required otherwise. */
function parseOptLimit(raw: unknown, field: string): number | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw new HTTPException(400, { message: `${field} must be a finite number or null` });
  }
  return raw;
}

function parseModelSlugs(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    throw new HTTPException(400, { message: "modelSlugs must be array" });
  }
  if (raw.length < 1) {
    throw new HTTPException(400, { message: "modelSlugs length must be >= 1" });
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string" || !item.trim()) {
      throw new HTTPException(400, { message: "modelSlugs entries must be non-empty strings" });
    }
    const slug = item.trim();
    if (seen.has(slug)) {
      throw new HTTPException(400, { message: `duplicate modelSlug: ${slug}` });
    }
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

function parseSummary(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new HTTPException(400, { message: "summary must be string" });
  }
  return raw;
}

function parseSpecs(raw: unknown): Record<string, unknown> {
  try {
    return assertSpecsObject(raw, "specs");
  } catch (e) {
    throw new HTTPException(400, { message: e instanceof Error ? e.message : String(e) });
  }
}

function parseAnalysis(raw: unknown): Record<string, unknown> | null {
  if (raw === undefined || raw === null) return null;
  try {
    return assertSpecsObject(raw, "analysis");
  } catch (e) {
    throw new HTTPException(400, { message: e instanceof Error ? e.message : String(e) });
  }
}

function toPublicModel(row: typeof models.$inferSelect) {
  return {
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    specs: row.specs,
    analysis: row.analysis ?? null,
    active: row.active,
  };
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if ("code" in err && (err as { code: string }).code === "23505") return true;
  if ("cause" in err) return isUniqueViolation((err as { cause: unknown }).cause);
  return false;
}

async function lookupUser(db: Db, login: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(sql`lower(${users.login})`, login.toLowerCase()))
    .limit(1);
  return user ?? null;
}

/** Reject newly binding inactive models; already-bound inactive may remain. */
async function assertModelsBindable(
  db: Db,
  challengeSlug: string | null,
  slugs: string[],
): Promise<void> {
  const rows = await db
    .select({ slug: models.slug, active: models.active })
    .from(models)
    .where(inArray(models.slug, slugs));
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const missing = slugs.filter((s) => !bySlug.has(s));
  if (missing.length) {
    throw new HTTPException(400, { message: `unknown modelSlugs: ${missing.join(", ")}` });
  }

  let alreadyBound = new Set<string>();
  if (challengeSlug) {
    const binds = await db
      .select({ modelSlug: challengeModels.modelSlug })
      .from(challengeModels)
      .where(eq(challengeModels.challengeSlug, challengeSlug));
    alreadyBound = new Set(binds.map((b) => b.modelSlug));
  }

  const blocked = slugs.filter((s) => {
    const row = bySlug.get(s);
    if (!row) throw new Error(`model row missing after lookup: ${s}`);
    return !row.active && !alreadyBound.has(s);
  });
  if (blocked.length) {
    throw new HTTPException(400, {
      message: `cannot newly bind inactive models: ${blocked.join(", ")}`,
    });
  }
}

async function replaceChallengeModels(
  db: Pick<Db, "delete" | "insert">,
  challengeSlug: string,
  modelSlugs: string[],
): Promise<void> {
  await db.delete(challengeModels).where(eq(challengeModels.challengeSlug, challengeSlug));
  await db.insert(challengeModels).values(modelSlugs.map((modelSlug) => ({ challengeSlug, modelSlug })));
}

export function adminRoutes(deps: Deps) {
  const app = new Hono<{ Variables: { db: Db } }>();

  async function adminOnly(c: Parameters<typeof requireUser>[0]) {
    const user = await requireUser(c);
    requireAdmin(user);
    return user;
  }

  app.get("/admin/models", async (c) => {
    await adminOnly(c);
    const rows = await deps.db.select().from(models).orderBy(asc(models.slug));
    return c.json(rows.map(toPublicModel));
  });

  app.post("/admin/models", async (c) => {
    await adminOnly(c);
    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }

    const slug = parseStr(body.slug, "slug");
    const title = parseStr(body.title, "title");
    const summary = body.summary === undefined ? "" : parseSummary(body.summary);
    const active = body.active === undefined ? true : parseBool(body.active, "active");
    const specs = parseSpecs(body.specs);
    const analysis = parseAnalysis(body.analysis);

    let row;
    try {
      [row] = await deps.db
        .insert(models)
        .values({ slug, title, summary, specs, analysis, active })
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new HTTPException(409, { message: "model slug already exists" });
      }
      throw err;
    }
    if (!row) throw new Error("model insert failed");
    return c.json(toPublicModel(row), 201);
  });

  app.patch("/admin/models/:slug", async (c) => {
    await adminOnly(c);
    const slug = c.req.param("slug").trim();
    if (!slug) throw new HTTPException(400, { message: "slug required" });

    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }

    const [existing] = await deps.db.select().from(models).where(eq(models.slug, slug)).limit(1);
    if (!existing) throw new HTTPException(404, { message: `model not found: ${slug}` });

    const patch: Partial<typeof models.$inferInsert> = { updatedAt: new Date() };
    if (body.title !== undefined) patch.title = parseStr(body.title, "title");
    if (body.summary !== undefined) patch.summary = parseSummary(body.summary);
    if (body.active !== undefined) patch.active = parseBool(body.active, "active");
    if (body.specs !== undefined) patch.specs = parseSpecs(body.specs);
    if (body.analysis !== undefined) patch.analysis = parseAnalysis(body.analysis);

    if (Object.keys(patch).length === 1) {
      throw new HTTPException(400, { message: "no fields to update" });
    }

    const [updated] = await deps.db
      .update(models)
      .set(patch)
      .where(eq(models.slug, slug))
      .returning();
    if (!updated) throw new Error("model update failed");
    return c.json(toPublicModel(updated));
  });

  app.delete("/admin/models/:slug", async (c) => {
    await adminOnly(c);
    const slug = c.req.param("slug").trim();
    if (!slug) throw new HTTPException(400, { message: "slug required" });

    const [existing] = await deps.db.select().from(models).where(eq(models.slug, slug)).limit(1);
    if (!existing) throw new HTTPException(404, { message: `model not found: ${slug}` });

    const [bound] = await deps.db
      .select({ challengeSlug: challengeModels.challengeSlug })
      .from(challengeModels)
      .where(eq(challengeModels.modelSlug, slug))
      .limit(1);
    if (bound) {
      throw new HTTPException(409, {
        message: `model is bound to challenge: ${bound.challengeSlug}`,
      });
    }

    const deleted = await deps.db
      .delete(models)
      .where(eq(models.slug, slug))
      .returning({ slug: models.slug });
    if (deleted.length !== 1) throw new Error(`model delete failed: ${slug}`);
    return c.json({ ok: true, slug });
  });

  app.get("/admin/challenges", async (c) => {
    await adminOnly(c);
    const rows = await deps.db.select().from(challenges).orderBy(asc(challenges.slug));
    const out = [];
    for (const r of rows) {
      const binds = await loadChallengeModels(deps.db, r.slug);
      out.push(toPublicChallenge(toChallengeRow(r), binds));
    }
    return c.json(out);
  });

  app.post("/admin/challenges", async (c) => {
    await adminOnly(c);
    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }

    const slug = parseStr(body.slug, "slug");
    const title = parseStr(body.title, "title");
    const descriptionMd = parseStr(body.descriptionMd, "descriptionMd");
    const processLib = parseStr(body.processLib, "processLib");
    const repo = parseStr(body.repo, "repo");
    const active = parseBool(body.active, "active");
    const images = parseImages(body.images);
    const modelSlugs = parseModelSlugs(body.modelSlugs);
    rejectEvalMode(body);

    const maxArea = parseOptLimit(body.maxArea, "maxArea");
    const minFreq = parseOptLimit(body.minFreq, "minFreq");
    const minAccuracy = parseOptLimit(body.minAccuracy, "minAccuracy");

    if (body.organizer !== undefined && typeof body.organizer !== "string") {
      throw new HTTPException(400, { message: "organizer must be string" });
    }
    if (body.tags !== undefined && !Array.isArray(body.tags)) {
      throw new HTTPException(400, { message: "tags must be array" });
    }

    const organizer = typeof body.organizer === "string" ? body.organizer : null;
    const tags = Array.isArray(body.tags) ? body.tags.map(String) : null;

    await assertModelsBindable(deps.db, null, modelSlugs);

    let row;
    try {
      row = await deps.db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(challenges)
          .values({
            slug,
            title,
            descriptionMd,
            repo,
            processLib,
            maxArea,
            minFreq,
            minAccuracy,
            evalMode: LEGACY_EVAL_MODE,
            active,
            organizer,
            tags,
            images,
          })
          .returning();
        if (!inserted) throw new Error("challenge insert failed");
        await replaceChallengeModels(tx, slug, modelSlugs);
        return inserted;
      });
    } catch (err) {
      if (err instanceof HTTPException) throw err;
      if (isUniqueViolation(err)) {
        throw new HTTPException(409, { message: "challenge slug already exists" });
      }
      throw err;
    }

    const binds = await loadChallengeModels(deps.db, row.slug);
    return c.json(toPublicChallenge(toChallengeRow(row), binds), 201);
  });

  app.patch("/admin/challenges", async (c) => {
    await adminOnly(c);
    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }

    const slug = parseStr(body.slug, "slug");
    const modelSlugs = parseModelSlugs(body.modelSlugs);

    const [existing] = await deps.db
      .select()
      .from(challenges)
      .where(eq(challenges.slug, slug))
      .limit(1);
    if (!existing) throw new HTTPException(404, { message: `challenge not found: ${slug}` });

    const patch: Partial<typeof challenges.$inferInsert> = {};
    if (body.title !== undefined) patch.title = parseStr(body.title, "title");
    if (body.descriptionMd !== undefined) patch.descriptionMd = parseStr(body.descriptionMd, "descriptionMd");
    if (body.repo !== undefined) patch.repo = parseStr(body.repo, "repo");
    if (body.processLib !== undefined) patch.processLib = parseStr(body.processLib, "processLib");
    if (body.maxArea !== undefined) patch.maxArea = parseOptLimit(body.maxArea, "maxArea");
    if (body.minFreq !== undefined) patch.minFreq = parseOptLimit(body.minFreq, "minFreq");
    if (body.minAccuracy !== undefined) {
      patch.minAccuracy = parseOptLimit(body.minAccuracy, "minAccuracy");
    }
    rejectEvalMode(body);
    if (body.active !== undefined) {
      if (typeof body.active !== "boolean") throw new HTTPException(400, { message: "active must be boolean" });
      patch.active = body.active;
    }
    if (body.organizer !== undefined) {
      if (typeof body.organizer !== "string") {
        throw new HTTPException(400, { message: "organizer must be string" });
      }
      patch.organizer = body.organizer.trim() || null;
    }
    if (body.tags !== undefined) {
      if (!Array.isArray(body.tags)) throw new HTTPException(400, { message: "tags must be array" });
      patch.tags = body.tags.map(String);
    }
    if (body.images !== undefined) patch.images = parseImages(body.images);

    await assertModelsBindable(deps.db, slug, modelSlugs);

    const updated = await deps.db.transaction(async (tx) => {
      let row = existing;
      if (Object.keys(patch).length > 0) {
        const [r] = await tx
          .update(challenges)
          .set(patch)
          .where(eq(challenges.slug, slug))
          .returning();
        if (!r) throw new Error("challenge update failed");
        row = r;
      }
      await replaceChallengeModels(tx, slug, modelSlugs);
      return row;
    });

    const binds = await loadChallengeModels(deps.db, updated.slug);
    return c.json(toPublicChallenge(toChallengeRow(updated), binds));
  });

  app.delete("/admin/challenges/:slug", async (c) => {
    await adminOnly(c);
    const slug = c.req.param("slug").trim();
    if (!slug) throw new HTTPException(400, { message: "slug required" });

    const [existing] = await deps.db
      .select()
      .from(challenges)
      .where(eq(challenges.slug, slug))
      .limit(1);
    if (!existing) throw new HTTPException(404, { message: `challenge not found: ${slug}` });

    await deps.db.transaction(async (tx) => {
      await tx.delete(submissions).where(eq(submissions.challengeSlug, slug));
      await tx.delete(challengeModels).where(eq(challengeModels.challengeSlug, slug));
      const deleted = await tx
        .delete(challenges)
        .where(eq(challenges.slug, slug))
        .returning({ slug: challenges.slug });
      if (deleted.length !== 1) throw new Error(`challenge delete failed: ${slug}`);
    });

    return c.json({ ok: true, slug });
  });

  app.post("/admin/users/:login/role", async (c) => {
    await adminOnly(c);
    let body: { role?: unknown };
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }
    if (body.role !== "user" && body.role !== "admin") {
      throw new HTTPException(400, { message: "role must be user or admin" });
    }

    const target = await lookupUser(deps.db, c.req.param("login"));
    if (!target) throw new HTTPException(400, { message: "user not found" });

    const [updated] = await deps.db
      .update(users)
      .set({ role: body.role })
      .where(eq(users.id, target.id))
      .returning();
    if (!updated) throw new Error("user role update failed");

    return c.json({ login: updated.login, role: updated.role });
  });

  app.get("/admin/teams", async (c) => {
    await adminOnly(c);
    const rows = await deps.db
      .select({
        id: teams.id,
        name: teams.name,
        slug: teams.slug,
        captainUserId: teams.captainUserId,
        captainLogin: users.login,
        createdAt: teams.createdAt,
      })
      .from(teams)
      .innerJoin(users, eq(teams.captainUserId, users.id))
      .orderBy(asc(teams.slug));

    return c.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        captainUserId: r.captainUserId,
        captainLogin: r.captainLogin,
        createdAt: r.createdAt.toISOString(),
      })),
    );
  });

  app.post("/admin/submissions/:id/void", async (c) => {
    await adminOnly(c);
    const id = c.req.param("id");
    const [updated] = await deps.db
      .update(submissions)
      .set({
        status: "failed",
        error: "voided by admin",
        constraintsOk: false,
        area: null,
        freq: null,
        accuracy: null,
        latency: null,
        finishedAt: new Date(),
      })
      .where(eq(submissions.id, id))
      .returning();
    if (!updated) throw new HTTPException(404, { message: `submission not found: ${id}` });
    return c.json(toPublicSubmission(updated));
  });

  return app;
}
