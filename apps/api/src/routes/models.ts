import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { models } from "@chipcrowd/db/schema";
import { asc, eq } from "drizzle-orm";

type ModelDeps = {
  db: Db;
};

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

export function modelRoutes(deps: ModelDeps) {
  const app = new Hono<{ Variables: { db: Db } }>();

  app.get("/models", async (c) => {
    const rows = await deps.db
      .select()
      .from(models)
      .where(eq(models.active, true))
      .orderBy(asc(models.slug));
    return c.json(rows.map(toPublicModel));
  });

  app.get("/models/:slug", async (c) => {
    const slug = c.req.param("slug");
    const rows = await deps.db.select().from(models).where(eq(models.slug, slug)).limit(1);
    const row = rows[0];
    if (!row) throw new HTTPException(404, { message: `model not found: ${slug}` });
    return c.json(toPublicModel(row));
  });

  return app;
}
