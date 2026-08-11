import { describe, expect, test } from "bun:test";
import { pickBestPerTeam } from "./challenges";

describe("pickBestPerTeam", () => {
  const base = {
    submissionId: "sub",
    teamName: "T",
    login: "u",
    avatarUrl: "https://example.com/a.png",
    branch: "main",
    commitSha: "abc",
    area: 1,
    freq: 2,
    accuracy: 0.9,
    finishedAt: new Date("2026-01-01T00:00:00Z"),
  };

  test("one row per team, lowest latency wins", () => {
    const out = pickBestPerTeam([
      { ...base, teamId: "a", latency: 20, commitSha: "slow", finishedAt: new Date("2026-01-02T00:00:00Z") },
      { ...base, teamId: "a", latency: 10, commitSha: "fast", finishedAt: new Date("2026-01-03T00:00:00Z") },
      { ...base, teamId: "b", latency: 15, commitSha: "b1", finishedAt: new Date("2026-01-01T00:00:00Z") },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0].teamId).toBe("a");
    expect(out[0].latency).toBe(10);
    expect(out[0].commitSha).toBe("fast");
    expect(out[1].teamId).toBe("b");
    expect(out[1].latency).toBe(15);
  });

  test("tie-break by earlier finishedAt", () => {
    const out = pickBestPerTeam([
      { ...base, teamId: "a", latency: 10, commitSha: "later", finishedAt: new Date("2026-01-02T00:00:00Z") },
      { ...base, teamId: "a", latency: 10, commitSha: "earlier", finishedAt: new Date("2026-01-01T00:00:00Z") },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].commitSha).toBe("earlier");
  });

  test("sorts teams by latency ascending", () => {
    const out = pickBestPerTeam([
      { ...base, teamId: "slow", latency: 50, finishedAt: new Date("2026-01-01T00:00:00Z") },
      { ...base, teamId: "fast", latency: 5, finishedAt: new Date("2026-01-01T00:00:00Z") },
    ]);
    expect(out.map((r) => r.teamId)).toEqual(["fast", "slow"]);
  });
});
