import { describe, expect, mock, test } from "bun:test";
import { createDb, requireDatabaseUrl } from "@chipcrowd/db";
import type { ApiEnv } from "../env";
import { createApp } from "../app";
import { GitHubApiError, getBranchTip, listBranches } from "./branches";

function mockFetch(fn: (url: string) => Response | Promise<Response>) {
  const original = globalThis.fetch;
  globalThis.fetch = mock(async (url) => fn(String(url))) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

describe("listBranches", () => {
  test("filters by q and maps names", async () => {
    const restore = mockFetch(() =>
      Response.json([
        { name: "main" },
        { name: "feature-a" },
        { name: "feature-b" },
      ]),
    );
    try {
      const out = await listBranches("feature");
      expect(out).toEqual([{ name: "feature-a" }, { name: "feature-b" }]);
    } finally {
      restore();
    }
  });

  test("non-OK throws GitHubApiError", async () => {
    const restore = mockFetch(() => new Response("", { status: 403 }));
    try {
      await expect(listBranches("")).rejects.toThrow(GitHubApiError);
    } finally {
      restore();
    }
  });
});

describe("getBranchTip", () => {
  test("parses sha and message", async () => {
    const restore = mockFetch(() =>
      Response.json({
        commit: { sha: "abc123", commit: { message: "fix bug" } },
      }),
    );
    try {
      const tip = await getBranchTip("main");
      expect(tip).toEqual({ sha: "abc123", message: "fix bug" });
    } finally {
      restore();
    }
  });

  test("404 throws GitHubApiError", async () => {
    const restore = mockFetch(() => new Response("", { status: 404 }));
    try {
      await expect(getBranchTip("missing")).rejects.toMatchObject({ status: 404 });
    } finally {
      restore();
    }
  });

  test("403 throws GitHubApiError", async () => {
    const restore = mockFetch(() => new Response("", { status: 403 }));
    try {
      await expect(getBranchTip("main")).rejects.toMatchObject({ status: 403 });
    } finally {
      restore();
    }
  });
});

describe("branch routes", () => {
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

  test("GET /repos/buckyball/branches/:name 404 for missing branch", async () => {
    const restore = mockFetch(() => new Response("", { status: 404 }));
    try {
      const res = await app.request("/repos/buckyball/branches/no-such-branch");
      expect(res.status).toBe(404);
      const body = await res.json();
      expect(body).toEqual({ error: "branch not found: no-such-branch" });
    } finally {
      restore();
    }
  });
});
