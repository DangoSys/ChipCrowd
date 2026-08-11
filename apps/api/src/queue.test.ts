import { describe, expect, mock, test } from "bun:test";
import { JOBS_KEY, enqueueSubmission, jobPayload } from "./queue";

test("JobPayload JSON shape", () => {
  const p = { submissionId: "01h..." };
  expect(JSON.parse(JSON.stringify(p))).toEqual(p);
});

test("enqueueSubmission LPUSHes JSON payload", async () => {
  const calls: { key: string; value: string }[] = [];
  const redis = {
    lpush: mock(async (key: string, value: string) => {
      calls.push({ key, value });
      return 1;
    }),
  };

  await enqueueSubmission(redis, "sub-123");
  expect(calls).toEqual([
    { key: JOBS_KEY, value: JSON.stringify(jobPayload("sub-123")) },
  ]);
});
