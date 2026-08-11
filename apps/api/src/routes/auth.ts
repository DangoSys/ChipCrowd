import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { getCookie } from "hono/cookie";
import { eq } from "drizzle-orm";
import type { Db } from "@chipcrowd/db";
import { teamMembers, teams } from "@chipcrowd/db/schema";
import { deriveRole } from "../auth/roles";
import {
  exchangeCode,
  fetchGitHubUser,
  githubAuthorizeUrl,
  signOAuthState,
  upsertGitHubUser,
  verifyOAuthState,
} from "../auth/github";
import {
  COOKIE_NAME,
  clearSessionCookie,
  createSession,
  deleteSession,
  requireUser,
  setSessionCookie,
} from "../auth/session";
import type { ApiEnv } from "../env";

type AuthDeps = {
  db: Db;
  env: ApiEnv;
};

export function authRoutes(deps: AuthDeps) {
  const app = new Hono<{ Variables: { db: Db } }>();

  app.get("/auth/github", (c) => {
    try {
      const state = signOAuthState(deps.env.SESSION_SECRET);
      return c.redirect(githubAuthorizeUrl(deps.env, state));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new HTTPException(500, { message: msg });
    }
  });

  app.get("/auth/github/callback", async (c) => {
    const code = c.req.query("code");
    const state = c.req.query("state");
    if (!code) throw new HTTPException(400, { message: "missing code" });
    if (!state) throw new HTTPException(400, { message: "missing state" });

    try {
      verifyOAuthState(deps.env.SESSION_SECRET, state);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new HTTPException(400, { message: msg });
    }

    let accessToken: string;
    try {
      accessToken = await exchangeCode(deps.env, code);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new HTTPException(502, { message: msg });
    }

    let ghUser: Awaited<ReturnType<typeof fetchGitHubUser>>;
    try {
      ghUser = await fetchGitHubUser(accessToken);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new HTTPException(502, { message: msg });
    }

    const user = await upsertGitHubUser(deps.db, ghUser);
    const token = await createSession(deps.db, user.id);
    const secure = deps.env.WEB_ORIGIN.startsWith("https://");
    setSessionCookie(c, token, secure);
    return c.redirect(deps.env.WEB_ORIGIN);
  });

  app.post("/auth/logout", async (c) => {
    const token = getCookie(c, COOKIE_NAME);
    if (token) await deleteSession(deps.db, token);
    const secure = deps.env.WEB_ORIGIN.startsWith("https://");
    clearSessionCookie(c, secure);
    return c.json({ ok: true });
  });

  app.get("/me", async (c) => {
    const user = await requireUser(c);
    const db = c.get("db");
    const memberships = await db
      .select({
        id: teams.id,
        name: teams.name,
        slug: teams.slug,
        captainUserId: teams.captainUserId,
      })
      .from(teamMembers)
      .innerJoin(teams, eq(teamMembers.teamId, teams.id))
      .where(eq(teamMembers.userId, user.id));

    const role = deriveRole(user.role, memberships.length);
    return c.json({
      id: user.id,
      login: user.login,
      avatarUrl: user.avatarUrl,
      role,
      teams: memberships.map((m) => ({
        id: m.id,
        name: m.name,
        slug: m.slug,
        isCaptain: m.captainUserId === user.id,
      })),
    });
  });

  return app;
}
