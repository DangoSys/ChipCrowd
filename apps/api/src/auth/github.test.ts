import { expect, mock, test } from "bun:test";
import type { ApiEnv } from "../env";
import { exchangeCode } from "./github";

const env = {
  GITHUB_CLIENT_ID: "client-id",
  GITHUB_CLIENT_SECRET: "client-secret",
  GITHUB_CALLBACK_URL: "http://localhost:3001/auth/github/callback",
} as ApiEnv;

test("exchangeCode sends redirect_uri matching authorize", async () => {
  const originalFetch = globalThis.fetch;
  let body = "";
  globalThis.fetch = mock(async (_url, init) => {
    body = init?.body as string;
    return new Response(JSON.stringify({ access_token: "tok" }), { status: 200 });
  }) as typeof fetch;

  try {
    const token = await exchangeCode(env, "code123");
    expect(token).toBe("tok");
    expect(JSON.parse(body)).toEqual({
      client_id: "client-id",
      client_secret: "client-secret",
      redirect_uri: "http://localhost:3001/auth/github/callback",
      code: "code123",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
