import { describe, expect, test } from "bun:test";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { resolveBearerUser } from "./bearer";
import type { User } from "./session";

const botUser: User = {
  id: "11111111-1111-1111-1111-111111111111",
  githubId: "gh-bot",
  login: "pebble-bot",
  avatarUrl: "https://example.com/bot.png",
  role: "bot",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
};

function mockDb(rows: { user: User }[]): Db {
  return {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: () => ({
            limit: async () => rows,
          }),
        }),
      }),
    }),
  } as unknown as Db;
}

describe("resolveBearerUser", () => {
  test("returns null without Authorization header", async () => {
    expect(await resolveBearerUser({} as Db, undefined)).toBeNull();
  });

  test("returns null for non-Bearer auth", async () => {
    expect(await resolveBearerUser({} as Db, "Basic abc")).toBeNull();
  });

  test("returns user when token hash matches and not revoked", async () => {
    const db = mockDb([{ user: botUser }]);
    const user = await resolveBearerUser(db, "Bearer secret-token");
    expect(user).toEqual(botUser);
  });

  test("revoked or unknown token throws 401", async () => {
    const db = mockDb([]);
    try {
      await resolveBearerUser(db, "Bearer revoked-token");
      throw new Error("expected 401");
    } catch (e) {
      expect(e).toBeInstanceOf(HTTPException);
      expect((e as HTTPException).status).toBe(401);
    }
  });

  test("malformed Bearer header throws 401", async () => {
    const db = mockDb([]);
    try {
      await resolveBearerUser(db, "Bearer");
      throw new Error("expected 401");
    } catch (e) {
      expect(e).toBeInstanceOf(HTTPException);
      expect((e as HTTPException).status).toBe(401);
    }
  });
});
