import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { Db } from "@chipcrowd/db";
import { users } from "@chipcrowd/db/schema";
import type { ApiEnv } from "../env";

type GhUser = {
  id: number;
  login: string;
  avatar_url: string;
};

const STATE_TTL_MS = 10 * 60 * 1000;

function hmacHex(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

export function signOAuthState(secret: string, now = Date.now()): string {
  const nonce = randomBytes(16).toString("hex");
  const exp = String(now + STATE_TTL_MS);
  const payload = `${nonce}.${exp}`;
  return `${payload}.${hmacHex(secret, payload)}`;
}

export function verifyOAuthState(secret: string, state: string, now = Date.now()): void {
  const parts = state.split(".");
  if (parts.length !== 3) throw new Error("invalid oauth state");
  const [nonce, exp, sig] = parts;
  if (!nonce || !exp || !sig) throw new Error("invalid oauth state");
  if (!/^[0-9a-f]+$/i.test(nonce) || !/^\d+$/.test(exp)) throw new Error("invalid oauth state");

  const payload = `${nonce}.${exp}`;
  const expected = hmacHex(secret, payload);
  if (!safeEqualHex(sig, expected)) throw new Error("invalid oauth state");

  const expMs = Number(exp);
  if (!Number.isFinite(expMs)) throw new Error("invalid oauth state");
  if (expMs <= now) throw new Error("oauth state expired");
}

function assertRealOauthCreds(env: ApiEnv): void {
  for (const k of ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"] as const) {
    const v = env[k];
    if (v === "REPLACE_ME" || v.startsWith("REPLACE_")) {
      throw new Error(`${k} is still a placeholder; create a GitHub OAuth App first`);
    }
  }
}

export function githubAuthorizeUrl(env: ApiEnv, state: string): string {
  assertRealOauthCreds(env);
  const params = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: env.GITHUB_CALLBACK_URL,
    state,
  });
  return `https://github.com/login/oauth/authorize?${params}`;
}

export async function exchangeCode(env: ApiEnv, code: string): Promise<string> {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      redirect_uri: env.GITHUB_CALLBACK_URL,
      code,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`github token exchange failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
  if (!data.access_token) {
    throw new Error(
      `github token exchange failed: ${data.error ?? "no access_token"}${
        data.error_description ? ` (${data.error_description})` : ""
      }`,
    );
  }
  return data.access_token;
}

export async function fetchGitHubUser(accessToken: string): Promise<GhUser> {
  const res = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "chipcrowd-api",
    },
  });
  if (!res.ok) throw new Error(`github user fetch failed: ${res.status}`);
  return res.json() as Promise<GhUser>;
}

export async function upsertGitHubUser(db: Db, gh: GhUser) {
  const [user] = await db
    .insert(users)
    .values({
      githubId: String(gh.id),
      login: gh.login,
      avatarUrl: gh.avatar_url,
    })
    .onConflictDoUpdate({
      target: users.githubId,
      set: {
        login: gh.login,
        avatarUrl: gh.avatar_url,
      },
    })
    .returning();
  if (!user) throw new Error("user upsert failed");
  return user;
}
