import { createHmac } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { signOAuthState, verifyOAuthState } from "./github";

const SECRET = "test-secret";

describe("oauth state", () => {
  test("fresh state verifies", () => {
    const state = signOAuthState(SECRET);
    expect(() => verifyOAuthState(SECRET, state)).not.toThrow();
  });

  test("same state still verifies after restart-like reuse", () => {
    const state = signOAuthState(SECRET);
    verifyOAuthState(SECRET, state);
    expect(() => verifyOAuthState(SECRET, state)).not.toThrow();
  });

  test("tampered signature is rejected", () => {
    const state = signOAuthState(SECRET);
    const parts = state.split(".");
    parts[2] = "deadbeef".repeat(8);
    expect(() => verifyOAuthState(SECRET, parts.join("."))).toThrow(/invalid oauth state/);
  });

  test("malformed state is rejected", () => {
    expect(() => verifyOAuthState(SECRET, "no-dot")).toThrow(/invalid oauth state/);
    expect(() => verifyOAuthState(SECRET, "a.b")).toThrow(/invalid oauth state/);
  });

  test("expired state is rejected", () => {
    const now = 1_700_000_000_000;
    const state = signOAuthState(SECRET, now);
    expect(() => verifyOAuthState(SECRET, state, now + 11 * 60 * 1000)).toThrow(/oauth state expired/);
  });

  test("forged unsigned payload is rejected", () => {
    const nonce = "0123456789abcdef0123456789abcdef";
    const exp = String(Date.now() + 60_000);
    const payload = `${nonce}.${exp}`;
    const bad = `${payload}.${createHmac("sha256", "wrong").update(payload).digest("hex")}`;
    expect(() => verifyOAuthState(SECRET, bad)).toThrow(/invalid oauth state/);
  });
});
