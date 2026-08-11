const KEYS = [
  "DATABASE_URL",
  "REDIS_URL",
  "BUCKYBALL_DIR",
  "EVAL_RESULT_PATH",
  "WORKER_STALE_RUNNING_MS",
] as const;

export type WorkerEnv = Record<(typeof KEYS)[number], string>;

function req(name: string): string {
  const v = process.env[name];
  if (v === undefined || v === "") throw new Error(`missing env: ${name}`);
  return v;
}

export function loadWorkerEnv(): WorkerEnv {
  const env = {} as WorkerEnv;
  for (const k of KEYS) env[k] = req(k);
  return env;
}

export function staleRunningMs(env: WorkerEnv): number {
  const n = Number(env.WORKER_STALE_RUNNING_MS);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`invalid WORKER_STALE_RUNNING_MS: ${env.WORKER_STALE_RUNNING_MS}`);
  }
  return n;
}
