import { and, eq, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { apiTokens, users } from "@chipcrowd/db/schema";
import { hashToken, type User } from "./session";

export async function resolveBearerUser(
  db: Db,
  header: string | undefined,
): Promise<User | null> {
  if (!header) return null;
  if (!/^Bearer/i.test(header)) return null;

  const m = header.match(/^Bearer\s+(\S+)\s*$/i);
  if (!m) throw new HTTPException(401, { message: "unauthorized" });

  const rows = await db
    .select({ user: users })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .where(and(eq(apiTokens.tokenHash, hashToken(m[1])), isNull(apiTokens.revokedAt)))
    .limit(1);

  if (!rows[0]) throw new HTTPException(401, { message: "unauthorized" });
  return rows[0].user;
}
