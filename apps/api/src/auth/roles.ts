import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { teamMembers } from "@chipcrowd/db/schema";
import type { User } from "./session";

export type AppRole = "visitor" | "member" | "admin" | "bot";

export function deriveRole(stored: "user" | "admin" | "bot", teamCount: number): AppRole {
  if (stored === "admin") return "admin";
  if (stored === "bot") return "bot";
  if (teamCount > 0) return "member";
  return "visitor";
}

export function requireAdmin(user: Pick<User, "role">): void {
  if (user.role !== "admin") {
    throw new HTTPException(403, { message: "admin only" });
  }
}

export async function assertTeamMember(db: Db, teamId: string, userId: string): Promise<void> {
  const rows = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)))
    .limit(1);
  if (!rows[0]) {
    throw new HTTPException(403, { message: "not a team member" });
  }
}
