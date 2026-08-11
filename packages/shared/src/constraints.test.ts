import { describe, expect, test } from "bun:test";
import { checkConstraints, limitsFromChallenge } from "./constraints";

describe("checkConstraints", () => {
  const full = { maxArea: 100, minFreq: 200, minAccuracy: 0.9 };

  test("ok when all set limits met", () => {
    expect(checkConstraints({ area: 100, freq: 200, accuracy: 0.9, latency: 1 }, full)).toEqual({
      ok: true,
    });
  });

  test("fail when area above max", () => {
    const r = checkConstraints({ area: 100.1, freq: 200, accuracy: 0.9, latency: 1 }, full);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasons.length).toBeGreaterThan(0);
  });

  test("empty limits never gate", () => {
    expect(checkConstraints({ area: 999, freq: 1, accuracy: 0, latency: 1 }, {})).toEqual({
      ok: true,
    });
  });

  test("only maxArea gates; other bad values ignored", () => {
    const r = checkConstraints(
      { area: 50, freq: 1, accuracy: 0, latency: 1 },
      { maxArea: 100 },
    );
    expect(r).toEqual({ ok: true });
  });

  test("only maxArea fails when exceeded", () => {
    const r = checkConstraints(
      { area: 101, freq: 1, accuracy: 0, latency: 1 },
      { maxArea: 100 },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasons.join("; ")).toMatch(/area/);
  });
});

describe("limitsFromChallenge", () => {
  test("drops nulls", () => {
    expect(
      limitsFromChallenge({ maxArea: 10, minFreq: null, minAccuracy: undefined }),
    ).toEqual({ maxArea: 10 });
  });
});
