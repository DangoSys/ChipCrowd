import { randomBytes } from "crypto";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { apiTokens, users } from "@chipcrowd/db/schema";
import { requireAdmin } from "../auth/roles";
import { hashToken, requireUser } from "../auth/session";
import type { ApiEnv } from "../env";

type Deps = { db: Db; env: ApiEnv };

const BOT_AVATAR = "https://github.com/identicons/bot.png";

function parseStr(raw: unknown, field: string): string {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new HTTPException(400, { message: `${field} required` });
  }
  return raw.trim();
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if ("code" in err && (err as { code: string }).code === "23505") return true;
  if ("cause" in err) return isUniqueViolation((err as { cause: unknown }).cause);
  return false;
}

export function adminBotRoutes(deps: Deps) {
  const app = new Hono<{ Variables: { db: Db } }>();

  async function adminOnly(c: Parameters<typeof requireUser>[0]) {
    const user = await requireUser(c);
    requireAdmin(user);
    return user;
  }

  app.post("/admin/bots", async (c) => {
    await adminOnly(c);
    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }

    const login = parseStr(body.login, "login");
    if (body.label !== undefined && typeof body.label !== "string") {
      throw new HTTPException(400, { message: "label must be string" });
    }

    let row;
    try {
      [row] = await deps.db
        .insert(users)
        .values({
          githubId: `bot:${login}`,
          login,
          avatarUrl: BOT_AVATAR,
          role: "bot",
        })
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new HTTPException(409, { message: "bot already exists" });
      }
      throw err;
    }
    if (!row) throw new Error("bot insert failed");

    return c.json(
      {
        id: row.id,
        login: row.login,
        githubId: row.githubId,
        avatarUrl: row.avatarUrl,
        role: row.role,
      },
      201,
    );
  });

  app.post("/admin/bots/:userId/tokens", async (c) => {
    await adminOnly(c);
    const userId = c.req.param("userId").trim();
    if (!userId) throw new HTTPException(400, { message: "userId required" });

    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      throw new HTTPException(400, { message: "invalid JSON body" });
    }
    const label = parseStr(body.label, "label");

    const [bot] = await deps.db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!bot) throw new HTTPException(404, { message: `bot not found: ${userId}` });
    if (bot.role !== "bot") {
      throw new HTTPException(400, { message: `user is not a bot: ${userId}` });
    }

    const token = randomBytes(32).toString("hex");
    const [row] = await deps.db
      .insert(apiTokens)
      .values({
        userId: bot.id,
        tokenHash: hashToken(token),
        label,
      })
      .returning();
    if (!row) throw new Error("api token insert failed");

    return c.json({ token, tokenId: row.id }, 201);
  });

  app.post("/admin/tokens/:id/revoke", async (c) => {
    await adminOnly(c);
    const id = c.req.param("id").trim();
    if (!id) throw new HTTPException(400, { message: "id required" });

    const [existing] = await deps.db.select().from(apiTokens).where(eq(apiTokens.id, id)).limit(1);
    if (!existing) throw new HTTPException(404, { message: `token not found: ${id}` });
    if (existing.revokedAt) {
      throw new HTTPException(409, { message: `token already revoked: ${id}` });
    }

    const [updated] = await deps.db
      .update(apiTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiTokens.id, id)))
      .returning();
    if (!updated) throw new Error(`token revoke failed: ${id}`);

    return c.json({ ok: true, tokenId: updated.id });
  });

  return app;
}
