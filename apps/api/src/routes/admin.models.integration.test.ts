import { describe, expect, test } from "bun:test";
import { createDb, requireDatabaseUrl, seedChallenges } from "@chipcrowd/db";
import { apiTokens, challengeModels, challenges, models, sessions, users } from "@chipcrowd/db/schema";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { COOKIE_NAME, createSession } from "../auth/session";
import type { ApiEnv } from "../env";

describe("admin models + bots/tokens (DB)", () => {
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
  const modelSlug = `adm-mdl-${suffix}`;
  const challengeSlug = `adm-ch-${suffix}`;
  const botLogin = `bot-${suffix}`;
  let adminId = "";
  let botId = "";
  let tokenId = "";
  let sessionToken = "";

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

  test("setup admin + seed", async () => {
    await seedChallenges(db);
    const [admin] = await db
      .insert(users)
      .values({
        githubId: `gh-adm-mdl-${suffix}`,
        login: `adm-mdl-${suffix}`,
        avatarUrl: "https://example.com/a.png",
        role: "admin",
      })
      .returning();
    adminId = admin.id;
    sessionToken = await createSession(db, admin.id);
  });

  test("POST /admin/models creates model", async () => {
    const res = await auth(sessionToken, {
      url: "/admin/models",
      method: "POST",
      body: JSON.stringify({
        slug: modelSlug,
        title: "Admin Model",
        summary: "for tests",
        active: true,
        specs: { model_family: modelSlug, variant: "default", model_id: modelSlug },
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { slug: string; title: string; active: boolean };
    expect(body.slug).toBe(modelSlug);
    expect(body.title).toBe("Admin Model");
    expect(body.active).toBe(true);

    const [row] = await db.select().from(models).where(eq(models.slug, modelSlug)).limit(1);
    if (!row) throw new Error("model row missing after create");
  });

  test("DELETE /admin/models/:slug rejects when bound", async () => {
    await db.insert(challenges).values({
      slug: challengeSlug,
      title: "Bind Challenge",
      descriptionMd: "desc",
      processLib: "sky130",
      evalMode: "performance",
      active: true,
    });
    await db.insert(challengeModels).values({
      challengeSlug,
      modelSlug,
    });

    const res = await auth(sessionToken, {
      url: `/admin/models/${encodeURIComponent(modelSlug)}`,
      method: "DELETE",
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/bound|reference|challenge/i);

    const [row] = await db.select().from(models).where(eq(models.slug, modelSlug)).limit(1);
    if (!row) throw new Error("model should still exist after 409 delete");
  });

  test("cannot newly bind inactive model; already-bound inactive may remain", async () => {
    const inactiveSlug = `adm-inact-${suffix}`;
    const activeSlug = `adm-act-${suffix}`;
    const chSlug = `adm-bind-${suffix}`;

    await db.insert(models).values([
      {
        slug: inactiveSlug,
        title: "Inactive",
        summary: "",
        specs: { model_family: inactiveSlug, variant: "default", model_id: inactiveSlug },
        active: false,
      },
      {
        slug: activeSlug,
        title: "Active",
        summary: "",
        specs: { model_family: activeSlug, variant: "default", model_id: activeSlug },
        active: true,
      },
    ]);

    const createFail = await auth(sessionToken, {
      url: "/admin/challenges",
      method: "POST",
      body: JSON.stringify({
        slug: chSlug,
        title: "Bind Gate",
        descriptionMd: "desc",
        processLib: "sky130",
        repo: "https://example.com/r.git",
        active: true,
        images: [],
        modelSlugs: [inactiveSlug],
      }),
    });
    expect(createFail.status).toBe(400);
    const failBody = (await createFail.json()) as { error: string };
    expect(failBody.error).toMatch(/cannot newly bind inactive/i);
    expect(failBody.error).toContain(inactiveSlug);

    const createOk = await auth(sessionToken, {
      url: "/admin/challenges",
      method: "POST",
      body: JSON.stringify({
        slug: chSlug,
        title: "Bind Gate",
        descriptionMd: "desc",
        processLib: "sky130",
        repo: "https://example.com/r.git",
        active: true,
        images: [],
        modelSlugs: [activeSlug],
      }),
    });
    expect(createOk.status).toBe(201);

    await db.update(models).set({ active: false }).where(eq(models.slug, activeSlug));

    const patchKeep = await auth(sessionToken, {
      url: "/admin/challenges",
      method: "PATCH",
      body: JSON.stringify({
        slug: chSlug,
        modelSlugs: [activeSlug],
      }),
    });
    expect(patchKeep.status).toBe(200);
    const keepBody = (await patchKeep.json()) as { models: { slug: string }[] };
    expect(keepBody.models.some((m) => m.slug === activeSlug)).toBe(true);

    const patchNew = await auth(sessionToken, {
      url: "/admin/challenges",
      method: "PATCH",
      body: JSON.stringify({
        slug: chSlug,
        modelSlugs: [activeSlug, inactiveSlug],
      }),
    });
    expect(patchNew.status).toBe(400);
    const newBody = (await patchNew.json()) as { error: string };
    expect(newBody.error).toMatch(/cannot newly bind inactive/i);
    expect(newBody.error).toContain(inactiveSlug);

    await db.delete(challengeModels).where(eq(challengeModels.challengeSlug, chSlug));
    await db.delete(challenges).where(eq(challenges.slug, chSlug));
    await db.delete(models).where(eq(models.slug, inactiveSlug));
    await db.delete(models).where(eq(models.slug, activeSlug));
  });

  test("POST /admin/bots + token; bearer hits GET /me", async () => {
    const botRes = await auth(sessionToken, {
      url: "/admin/bots",
      method: "POST",
      body: JSON.stringify({ login: botLogin }),
    });
    expect(botRes.status).toBe(201);
    const botBody = (await botRes.json()) as {
      id: string;
      login: string;
      role: string;
      githubId: string;
    };
    expect(botBody.login).toBe(botLogin);
    expect(botBody.role).toBe("bot");
    expect(botBody.githubId).toBe(`bot:${botLogin}`);
    botId = botBody.id;

    const tokRes = await auth(sessionToken, {
      url: `/admin/bots/${botId}/tokens`,
      method: "POST",
      body: JSON.stringify({ label: "mcp" }),
    });
    expect(tokRes.status).toBe(201);
    const tokBody = (await tokRes.json()) as { token: string; tokenId: string };
    expect(typeof tokBody.token).toBe("string");
    expect(tokBody.token.length).toBeGreaterThan(10);
    expect(typeof tokBody.tokenId).toBe("string");
    tokenId = tokBody.tokenId;

    const meRes = await app.request("/me", {
      headers: { Authorization: `Bearer ${tokBody.token}` },
    });
    expect(meRes.status).toBe(200);
    const me = (await meRes.json()) as { id: string; login: string };
    expect(me.id).toBe(botId);
    expect(me.login).toBe(botLogin);
  });

  test("cleanup fixtures", async () => {
    if (tokenId) {
      await db.delete(apiTokens).where(eq(apiTokens.id, tokenId));
    }
    if (botId) {
      await db.delete(users).where(eq(users.id, botId));
    }
    await db.delete(challengeModels).where(eq(challengeModels.challengeSlug, challengeSlug));
    await db.delete(challenges).where(eq(challenges.slug, challengeSlug));
    await db.delete(models).where(eq(models.slug, modelSlug));
    if (adminId) {
      await db.delete(sessions).where(eq(sessions.userId, adminId));
      await db.delete(users).where(eq(users.id, adminId));
    }
  });
});
