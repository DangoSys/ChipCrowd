export const JOBS_KEY = "chipcrowd:jobs";

export type JobPayload = { submissionId: string };

export type RedisLike = {
  lpush(key: string, value: string): Promise<number>;
};

export function jobPayload(submissionId: string): JobPayload {
  return { submissionId };
}

export async function enqueueSubmission(redis: RedisLike, submissionId: string): Promise<void> {
  await redis.lpush(JOBS_KEY, JSON.stringify(jobPayload(submissionId)));
}
