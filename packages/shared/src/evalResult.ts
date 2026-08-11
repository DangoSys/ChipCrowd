import type { EvalMetrics } from "./types";

const KEYS = ["area", "freq", "accuracy", "latency"] as const;

export function parseEvalResultJson(text: string): EvalMetrics {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new Error(`invalid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("expected JSON object");
  }

  const obj = parsed as Record<string, unknown>;
  const result: Partial<EvalMetrics> = {};

  for (const key of KEYS) {
    if (!(key in obj)) {
      throw new Error(`missing key: ${key}`);
    }
    const val = obj[key];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      throw new Error(`${key} must be a finite number`);
    }
    result[key] = val;
  }

  return result as EvalMetrics;
}
