import { createDb } from "@chipcrowd/db";
import type { JobPayload } from "@chipcrowd/shared";
import { loadWorkerEnv, staleRunningMs } from "./env";
import { createProcessJobDeps, processJob, reclaimStaleRunning } from "./processJob";

export const JOBS_KEY = "chipcrowd:jobs";

const env = loadWorkerEnv();
const db = createDb(env.DATABASE_URL);
const redis = new Bun.RedisClient(env.REDIS_URL);
const deps = createProcessJobDeps({ db, env });

const reclaimed = await reclaimStaleRunning(db, staleRunningMs(env));
if (reclaimed > 0) {
  console.log(`reclaimed ${reclaimed} stale running submissions`);
}

console.log("worker started; waiting for jobs on", JOBS_KEY);

while (true) {
  const item = await redis.brpop(JOBS_KEY, 5);
  if (!item) continue;
  const payload = JSON.parse(item[1]) as JobPayload;
  if (!payload.submissionId) throw new Error(`invalid job payload: ${item[1]}`);

  console.log(`job ${payload.submissionId}: processing`);
  const outcome = await processJob(deps, payload.submissionId);
  if (outcome.ok) {
    console.log(
      `job ${payload.submissionId}: succeeded area=${outcome.metrics.area} freq=${outcome.metrics.freq}`,
    );
  } else {
    console.error(`job ${payload.submissionId}: failed: ${outcome.error}`);
  }
}
