import { describe, expect, test } from "bun:test";
import path from "node:path";
import type { EvalMode, EvalMetrics } from "@chipcrowd/shared";
import {
  assertResultPathInDir,
  logFilePath,
  processJob,
  resultFilePath,
  type ChallengeRow,
  type ProcessJobDeps,
  type SubmissionRow,
} from "./processJob";

type Spies = {
  setRunning: ReturnType<typeof makeSpy>;
  setSucceeded: ReturnType<typeof makeSpy>;
  setFailed: ReturnType<typeof makeSpy>;
  checkout: ReturnType<typeof makeSpy>;
  regression: ReturnType<typeof makeSpy>;
  readResult: ReturnType<typeof makeSpy>;
  deleteResult: ReturnType<typeof makeSpy>;
  writeLog: ReturnType<typeof makeSpy>;
};

function makeSpy<T extends (...a: never[]) => unknown>(fn: T): T {
  const calls: unknown[][] = [];
  const wrapped = ((...args: never[]) => {
    calls.push(args);
    return fn(...args);
  }) as T;
  (wrapped as T & { calls: unknown[][] }).calls = calls;
  return wrapped as T;
}

function fakeEnv(over: Partial<Record<string, string>> = {}) {
  return {
    DATABASE_URL: "postgres://test/test",
    REDIS_URL: "redis://127.0.0.1:6379",
    BUCKYBALL_DIR: "/tmp/bucky",
    EVAL_RESULT_PATH: "eval/result.json",
    WORKER_STALE_RUNNING_MS: "60000",
    ...over,
  } as ProcessJobDeps["env"];
}

function fakeSubmission(over: Partial<SubmissionRow> = {}): SubmissionRow {
  return {
    id: "sub-1",
    challengeSlug: "toy-ppa",
    teamId: "team-1",
    userId: "user-1",
    branch: "feat",
    commitSha: "deadbeef",
    commitMessage: "msg",
    status: "queued",
    area: null,
    freq: null,
    accuracy: null,
    latency: null,
    constraintsOk: null,
    error: null,
    logPath: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    startedAt: null,
    finishedAt: null,
    ...over,
  };
}

function fakeChallenge(over: Partial<ChallengeRow> = {}): ChallengeRow {
  return {
    slug: "toy-ppa",
    title: "Toy PPA",
    descriptionMd: "",
    repo: "DangoSys/buckyball",
    processLib: "sky130",
    maxArea: 100,
    minFreq: 200,
    minAccuracy: 0.9,
    evalMode: "area-power" as EvalMode,
    active: true,
    images: [],
    ...over,
  };
}

type BuildOpts = {
  env?: ProcessJobDeps["env"];
  submission?: SubmissionRow;
  challenge?: ChallengeRow;
  regressionLog?: string;
  resultText?: string | (() => Promise<string>);
  regressionThrows?: string;
  checkoutThrows?: string;
};

function buildDeps(opts: BuildOpts = {}): { deps: ProcessJobDeps; spies: Spies } {
  const env = opts.env ?? fakeEnv();
  const submission = opts.submission ?? fakeSubmission();
  const challenge = opts.challenge ?? fakeChallenge();
  const resultText = opts.resultText ?? JSON.stringify({
    area: 10,
    freq: 300,
    accuracy: 0.95,
    latency: 5,
  } satisfies EvalMetrics);

  const setRunning = makeSpy(async () => {});
  const setSucceeded = makeSpy(async () => {});
  const setFailed = makeSpy(async () => {});
  const checkout = makeSpy(async () => {
    if (opts.checkoutThrows) throw new Error(opts.checkoutThrows);
  });
  const regression = makeSpy(async () => {
    if (opts.regressionThrows) throw new Error(opts.regressionThrows);
    return { log: opts.regressionLog ?? "regression log" };
  });
  const readResult = makeSpy(async () => {
    if (typeof resultText === "function") return await resultText();
    return resultText;
  });
  const deleteResult = makeSpy(async () => {});
  const writeLog = makeSpy(async (_id: string, _log: string) => "/tmp/logs/sub-1.log");

  const deps: ProcessJobDeps = {
    env,
    loadSubmission: async () => ({ submission, challenge }),
    setRunning,
    setSucceeded,
    setFailed,
    checkoutSha: checkout,
    runRegression: regression,
    readResultFile: readResult,
    deleteResultFile: deleteResult,
    writeLogFile: writeLog,
    now: () => new Date("2026-08-11T00:00:00Z"),
  };

  return {
    deps,
    spies: { setRunning, setSucceeded, setFailed, checkout, regression, readResult, deleteResult, writeLog },
  };
}

describe("resultFilePath / assertResultPathInDir", () => {
  test("joins BUCKYBALL_DIR + EVAL_RESULT_PATH", () => {
    const env = fakeEnv();
    expect(resultFilePath(env)).toBe("/tmp/bucky/eval/result.json");
  });

  test("rejects path escaping BUCKYBALL_DIR", () => {
    const env = fakeEnv({ EVAL_RESULT_PATH: "../outside.json" });
    expect(() => assertResultPathInDir(env)).toThrow(/escapes/);
  });

  test("accepts nested relative path", () => {
    const env = fakeEnv({ EVAL_RESULT_PATH: "deep/nested.json" });
    expect(() => assertResultPathInDir(env)).not.toThrow();
  });
});

describe("logFilePath", () => {
  test("resolves under logs/ with submissionId", () => {
    const p = logFilePath("sub-1");
    expect(p).toBe(path.resolve("logs", "sub-1.log"));
  });
});

describe("processJob happy path", () => {
  test("succeeds and writes metrics", async () => {
    const { deps, spies } = buildDeps();
    const out = await processJob(deps, "sub-1");

    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.metrics.area).toBe(10);
      expect(out.metrics.freq).toBe(300);
      expect(out.constraintsOk).toBe(true);
    }
    expect(spies.setRunning.calls).toHaveLength(1);
    expect(spies.checkout.calls).toEqual([["/tmp/bucky", "deadbeef"]]);
    expect(spies.deleteResult.calls).toHaveLength(1);
    expect(spies.regression.calls).toEqual([
      ["/tmp/bucky", "functional-check"],
      ["/tmp/bucky", "performance"],
      ["/tmp/bucky", "area-power"],
    ]);
    expect(spies.writeLog.calls).toHaveLength(1);
    expect(spies.setSucceeded.calls).toHaveLength(1);
    expect(spies.setFailed.calls).toHaveLength(0);
  });
});

describe("processJob failure paths", () => {
  test("bbdev missing (regression throws) => failed with clear error, log written", async () => {
    const { deps, spies } = buildDeps({ regressionThrows: "bbdev: command not found" });
    const out = await processJob(deps, "sub-1");

    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toMatch(/functional-check failed/);
    expect(spies.setFailed.calls).toHaveLength(1);
    expect(spies.setSucceeded.calls).toHaveLength(0);
    expect(spies.writeLog.calls).toHaveLength(1);
    expect(spies.regression.calls).toHaveLength(1);
  });

  test("performance fails after check => failed, check+performance ran", async () => {
    const { deps, spies } = buildDeps();
    const calls: [string, string][] = [];
    deps.runRegression = async (dir, mode) => {
      calls.push([dir, mode]);
      if (mode === "performance") throw new Error("sim timeout");
      return { log: `${mode} ok` };
    };
    const out = await processJob(deps, "sub-1");

    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toMatch(/performance failed/);
    expect(calls).toEqual([
      ["/tmp/bucky", "functional-check"],
      ["/tmp/bucky", "performance"],
    ]);
    expect(spies.setFailed.calls).toHaveLength(1);
    expect(spies.setSucceeded.calls).toHaveLength(0);
  });

  test("eval result file missing => failed", async () => {
    const { deps, spies } = buildDeps({
      resultText: async () => {
        throw new Error("ENOENT");
      },
    });
    const out = await processJob(deps, "sub-1");

    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toMatch(/eval result file missing/);
    expect(spies.setFailed.calls).toHaveLength(1);
  });

  test("invalid result JSON => failed", async () => {
    const { deps, spies } = buildDeps({ resultText: "not json" });
    const out = await processJob(deps, "sub-1");

    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toMatch(/parse eval result failed/);
    expect(spies.setFailed.calls).toHaveLength(1);
  });

  test("constraints unmet => succeeded but not on leaderboard", async () => {
    const { deps, spies } = buildDeps({
      resultText: JSON.stringify({ area: 999, freq: 1, accuracy: 0, latency: 1 }),
    });
    const out = await processJob(deps, "sub-1");

    expect(out.ok).toBe(true);
    if (out.ok) expect(out.constraintsOk).toBe(false);
    expect(spies.setSucceeded.calls).toHaveLength(1);
    const [, , constraintsOk] = spies.setSucceeded.calls[0] as [
      string,
      EvalMetrics,
      boolean,
      Date,
      string,
    ];
    expect(constraintsOk).toBe(false);
    expect(spies.setFailed.calls).toHaveLength(0);
  });

  test("only maxArea set: other bad metrics do not gate", async () => {
    const { deps, spies } = buildDeps({
      challenge: {
        ...fakeChallenge(),
        maxArea: 100,
        minFreq: undefined,
        minAccuracy: undefined,
      },
      resultText: JSON.stringify({ area: 50, freq: 1, accuracy: 0, latency: 1 }),
    });
    const out = await processJob(deps, "sub-1");
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.constraintsOk).toBe(true);
    expect(spies.setSucceeded.calls).toHaveLength(1);
  });

  test("null limits: never gate leaderboard", async () => {
    const { deps, spies } = buildDeps({
      challenge: {
        ...fakeChallenge(),
        maxArea: undefined,
        minFreq: undefined,
        minAccuracy: undefined,
      },
      resultText: JSON.stringify({ area: 999, freq: 1, accuracy: 0, latency: 1 }),
    });
    const out = await processJob(deps, "sub-1");
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.constraintsOk).toBe(true);
    expect(spies.setSucceeded.calls).toHaveLength(1);
  });

  test("checkout throws => failed with checkout error", async () => {
    const { deps, spies } = buildDeps({ checkoutThrows: "git fetch failed" });
    const out = await processJob(deps, "sub-1");

    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toMatch(/git fetch failed/);
    expect(spies.setFailed.calls).toHaveLength(1);
  });

  test("checkout throws AND writeLog fails => error includes log write failure", async () => {
    const { deps, spies } = buildDeps({ checkoutThrows: "git fetch failed" });
    deps.writeLogFile = async () => {
      throw new Error("disk full");
    };
    const out = await processJob(deps, "sub-1");

    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.error).toMatch(/git fetch failed/);
      expect(out.error).toMatch(/log write failed: disk full/);
      expect(out.logPath).toBeNull();
    }
    expect(spies.setFailed.calls).toHaveLength(1);
    const [id, msg, , logPath] = spies.setFailed.calls[0] as [string, string, Date, string | null];
    expect(id).toBe("sub-1");
    expect(msg).toMatch(/log write failed: disk full/);
    expect(logPath).toBeNull();
  });
});

describe("processJob loadSubmission", () => {
  test("missing submission => throws (no fake succeeded)", async () => {
    const env = fakeEnv();
    const deps: ProcessJobDeps = {
      env,
      loadSubmission: async () => {
        throw new Error("submission not found: sub-x");
      },
      setRunning: async () => {},
      setSucceeded: async () => {},
      setFailed: async () => {},
      checkoutSha: async () => {},
      runRegression: async () => ({ log: "" }),
      readResultFile: async () => "",
      deleteResultFile: async () => {},
      writeLogFile: async () => "/tmp/logs/x.log",
      now: () => new Date(),
    };
    expect(processJob(deps, "sub-x")).rejects.toThrow(/submission not found/);
  });
});
