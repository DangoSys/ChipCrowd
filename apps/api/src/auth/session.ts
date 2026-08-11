import { createHash, randomBytes } from "crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { sessions, users } from "@chipcrowd/db/schema";
import { resolveBearerUser } from "./bearer";

export const COOKIE_NAME = "chipcrowd_session";
const MAX_AGE = 30 * 24 * 60 * 60;

export type User = typeof users.$inferSelect;

type Ctx = Context<{ Variables: { db: Db } }>;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(db: Db, userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + MAX_AGE * 1000);
  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(token),
    expiresAt,
  });
  return token;
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

export function setSessionCookie(c: Context, token: string, secure: boolean): void {
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export function clearSessionCookie(c: Context, secure: boolean): void {
  deleteCookie(c, COOKIE_NAME, {
    path: "/",
    secure,
    sameSite: "Lax",
  });
}

export async function requireUser(c: Ctx): Promise<User> {
  const db = c.get("db");
  const bearerUser = await resolveBearerUser(db, c.req.header("Authorization"));
  if (bearerUser) return bearerUser;

  const token = getCookie(c, COOKIE_NAME);
  if (!token) throw new HTTPException(401, { message: "unauthorized" });

  const now = new Date();
  const rows = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, now)))
    .limit(1);

  if (!rows[0]) throw new HTTPException(401, { message: "unauthorized" });
  return rows[0].user;
}
