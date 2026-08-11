import { describe, expect, test } from "bun:test";
import { checkConstraints, type EvalMode } from "@chipcrowd/shared";
import { runRegression } from "./eval";
import type { SpawnFn, SpawnResult } from "./spawn";

function mockSpawn(res: Partial<SpawnResult>): SpawnFn {
  return async () => ({
    exitCode: 0,
    stdout: "",
    stderr: "",
    combined: "",
    ...res,
  });
}

describe("checkConstraints mapping to status", () => {
  test("unmet limits => not ok with reasons", () => {
    const r = checkConstraints(
      { area: 999, freq: 1, accuracy: 0, latency: 1 },
      { maxArea: 1, minFreq: 10, minAccuracy: 0.9 },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reasons).toHaveLength(3);
      expect(r.reasons.join("; ")).toMatch(/area/);
      expect(r.reasons.join("; ")).toMatch(/freq/);
      expect(r.reasons.join("; ")).toMatch(/pass rate/);
    }
  });

  test("all limits met => ok", () => {
    const r = checkConstraints(
      { area: 1, freq: 10, accuracy: 0.9, latency: 5 },
      { maxArea: 1, minFreq: 10, minAccuracy: 0.9 },
    );
    expect(r.ok).toBe(true);
  });
});

describe("runRegression", () => {
  const mode: EvalMode = "area-power";

  test("success returns combined log", async () => {
    const spawn = mockSpawn({
      exitCode: 0,
      stdout: "ok stdout",
      stderr: "",
      combined: "ok stdout",
    });
    const r = await runRegression("/tmp/dir", mode, spawn);
    expect(r.log).toBe("ok stdout");
    expect(r.result.exitCode).toBe(0);
  });

  test("non-zero exit throws with combined log", async () => {
    const spawn = mockSpawn({
      exitCode: 127,
      stdout: "",
      stderr: "bbdev: command not found",
      combined: "bbdev: command not found",
    });
    expect(runRegression("/tmp/dir", mode, spawn)).rejects.toThrow(/exit 127/);
  });
});
