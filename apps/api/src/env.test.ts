import { describe, expect, test } from "bun:test";
import { loadApiEnv } from "./env";

test("loadApiEnv throws when DATABASE_URL missing", () => {
  const saved = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  expect(() => loadApiEnv()).toThrow(/DATABASE_URL/);
  if (saved !== undefined) process.env.DATABASE_URL = saved;
});
