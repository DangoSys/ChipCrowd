import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, lte } from "drizzle-orm";
import type { Db } from "@chipcrowd/db";
import { challenges, submissions } from "@chipcrowd/db/schema";
import {
  EVAL_PIPELINE,
  type ChallengeRow,
  type EvalMode,
  type EvalMetrics,
  checkConstraints,
  limitsFromChallenge,
  parseEvalResultJson,
  toChallengeRow,
} from "@chipcrowd/shared";
import type { WorkerEnv } from "./env";
import { checkoutSha } from "./git";
import { runRegression } from "./eval";

export type SubmissionRow = typeof submissions.$inferSelect;
export type { ChallengeRow };

export type JobOutcome =
  | { ok: true; metrics: EvalMetrics; constraintsOk: boolean; logPath: string }
  | { ok: false; error: string; logPath: string | null };

export type ProcessJobDeps = {
  env: WorkerEnv;
  loadSubmission: (id: string) => Promise<{ submission: SubmissionRow; challenge: ChallengeRow }>;
  setRunning: (id: string, startedAt: Date) => Promise<void>;
  setSucceeded: (
    id: string,
    metrics: EvalMetrics,
    constraintsOk: boolean,
    finishedAt: Date,
    logPath: string,
  ) => Promise<void>;
  setFailed: (
    id: string,
    error: string,
    finishedAt: Date,
    logPath: string | null,
  ) => Promise<void>;
  checkoutSha: (dir: string, sha: string) => Promise<void>;
  runRegression: (dir: string, mode: EvalMode) => Promise<{ log: string }>;
  readResultFile: () => Promise<string>;
  deleteResultFile: () => Promise<void>;
  writeLogFile: (submissionId: string, log: string) => Promise<string>;
  now: () => Date;
};

export function resultFilePath(env: WorkerEnv): string {
  return path.join(env.BUCKYBALL_DIR, env.EVAL_RESULT_PATH);
}

export function assertResultPathInDir(env: WorkerEnv): void {
  const root = path.resolve(env.BUCKYBALL_DIR);
  const target = path.resolve(resultFilePath(env));
  const rel = path.relative(root, target);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(
      `EVAL_RESULT_PATH escapes BUCKYBALL_DIR: ${env.EVAL_RESULT_PATH}`,
    );
  }
}

export function logFilePath(submissionId: string): string {
  return path.resolve("logs", `${submissionId}.log`);
}

async function defaultReadResultFile(env: WorkerEnv): Promise<string> {
  return await readFile(resultFilePath(env), "utf-8");
}

async function defaultDeleteResultFile(env: WorkerEnv): Promise<void> {
  assertResultPathInDir(env);
  try {
    await rm(resultFilePath(env));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return;
    throw err;
  }
}

async function defaultWriteLogFile(submissionId: string, log: string): Promise<string> {
  const dest = logFilePath(submissionId);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, log, "utf-8");
  return dest;
}

export async function reclaimStaleRunning(db: Db, staleMs: number): Promise<number> {
  const cutoff = new Date(Date.now() - staleMs);
  const rows = await db
    .select({ id: submissions.id })
    .from(submissions)
    .where(and(eq(submissions.status, "running"), lte(submissions.startedAt, cutoff)));
  for (const r of rows) {
    await db
      .update(submissions)
      .set({
        status: "failed",
        error: "stale running reclaimed",
        finishedAt: new Date(),
      })
      .where(eq(submissions.id, r.id));
  }
  return rows.length;
}

export async function processJob(
  deps: ProcessJobDeps,
  submissionId: string,
): Promise<JobOutcome> {
  const { submission, challenge } = await deps.loadSubmission(submissionId);

  const startedAt = deps.now();
  await deps.setRunning(submissionId, startedAt);

  let logPath: string | null = null;
  try {
    await deps.checkoutSha(deps.env.BUCKYBALL_DIR, submission.commitSha);
    await deps.deleteResultFile();

    const logParts: string[] = [];
    for (const mode of EVAL_PIPELINE) {
      try {
        const r = await deps.runRegression(deps.env.BUCKYBALL_DIR, mode);
        logParts.push(`===== ${mode} =====\n${r.log}`);
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        const msg =
          mode === "functional-check"
            ? `functional-check failed: ${detail}`
            : `${mode} failed: ${detail}`;
        logParts.push(`===== ${mode} =====\n${msg}`);
        logPath = await deps.writeLogFile(submissionId, logParts.join("\n\n"));
        await deps.setFailed(submissionId, msg, deps.now(), logPath);
        return { ok: false, error: msg, logPath };
      }
    }

    logPath = await deps.writeLogFile(submissionId, logParts.join("\n\n"));

    let text: string;
    try {
      text = await deps.readResultFile();
    } catch (err) {
      const msg = `eval result file missing: ${err instanceof Error ? err.message : String(err)}`;
      await deps.setFailed(submissionId, msg, deps.now(), logPath);
      return { ok: false, error: msg, logPath };
    }

    let metrics: EvalMetrics;
    try {
      metrics = parseEvalResultJson(text);
    } catch (err) {
      const msg = `parse eval result failed: ${err instanceof Error ? err.message : String(err)}`;
      await deps.setFailed(submissionId, msg, deps.now(), logPath);
      return { ok: false, error: msg, logPath };
    }

    const limits = limitsFromChallenge(challenge);
    const c = checkConstraints(metrics, limits);
    const constraintsOk = c.ok;

    // check passed → succeeded; constraintsOk gates leaderboard only
    await deps.setSucceeded(submissionId, metrics, constraintsOk, deps.now(), logPath);
    return { ok: true, metrics, constraintsOk, logPath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (logPath === null) {
      try {
        logPath = await deps.writeLogFile(submissionId, msg);
      } catch (writeErr) {
        const writeMsg = writeErr instanceof Error ? writeErr.message : String(writeErr);
        const combined = `${msg}\nlog write failed: ${writeMsg}`;
        await deps.setFailed(submissionId, combined, deps.now(), null);
        return { ok: false, error: combined, logPath: null };
      }
    }
    await deps.setFailed(submissionId, msg, deps.now(), logPath);
    return { ok: false, error: msg, logPath };
  }
}

export type RealDepsOptions = {
  db: Db;
  env: WorkerEnv;
  checkout?: (dir: string, sha: string) => Promise<void>;
  runRegressionFn?: (dir: string, mode: EvalMode) => Promise<{ log: string }>;
};

export function createProcessJobDeps(opts: RealDepsOptions): ProcessJobDeps {
  const { db, env } = opts;
  return {
    env,
    loadSubmission: async (id: string) => {
      const rows = await db
        .select()
        .from(submissions)
        .where(eq(submissions.id, id))
        .limit(1);
      const submission = rows[0];
      if (!submission) throw new Error(`submission not found: ${id}`);
      const crows = await db
        .select()
        .from(challenges)
        .where(eq(challenges.slug, submission.challengeSlug))
        .limit(1);
      const crow = crows[0];
      if (!crow) throw new Error(`challenge not found: ${submission.challengeSlug}`);
      return { submission, challenge: toChallengeRow(crow) };
    },
    setRunning: async (id, startedAt) => {
      await db
        .update(submissions)
        .set({ status: "running", startedAt, error: null })
        .where(eq(submissions.id, id));
    },
    setSucceeded: async (id, metrics, constraintsOk, finishedAt, logPath) => {
      await db
        .update(submissions)
        .set({
          status: "succeeded",
          area: metrics.area,
          freq: metrics.freq,
          accuracy: metrics.accuracy,
          latency: metrics.latency,
          constraintsOk,
          error: null,
          logPath,
          finishedAt,
        })
        .where(eq(submissions.id, id));
    },
    setFailed: async (id, error, finishedAt, logPath) => {
      await db
        .update(submissions)
        .set({ status: "failed", error, logPath, finishedAt })
        .where(eq(submissions.id, id));
    },
    checkoutSha: opts.checkout ?? checkoutSha,
    runRegression: opts.runRegressionFn ?? runRegression,
    readResultFile: async () => await defaultReadResultFile(env),
    deleteResultFile: async () => await defaultDeleteResultFile(env),
    writeLogFile: defaultWriteLogFile,
    now: () => new Date(),
  };
}
