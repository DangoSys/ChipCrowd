import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import { hashToken, requireUser } from "./session";

test("hashToken is stable sha256 hex", () => {
  expect(hashToken("abc")).toBe(hashToken("abc"));
  expect(hashToken("abc")).not.toBe(hashToken("abcd"));
  expect(hashToken("abc")).toMatch(/^[0-9a-f]{64}$/);
});

test("requireUser returns 401 without cookie", async () => {
  const app = new Hono<{ Variables: { db: Db } }>();
  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ error: err.message }, err.status);
    }
    throw err;
  });
  app.use("*", async (c, next) => {
    c.set("db", {} as Db);
    await next();
  });
  app.get("/test", async (c) => {
    const user = await requireUser(c);
    return c.json(user);
  });

  const res = await app.request("/test");
  expect(res.status).toBe(401);
  const body = await res.json();
  expect(body).toEqual({ error: "unauthorized" });
});
