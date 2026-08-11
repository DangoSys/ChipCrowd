import type { ChallengeLimits, EvalMetrics } from "./types";

export function checkConstraints(
  m: EvalMetrics,
  lim: ChallengeLimits,
): { ok: true } | { ok: false; reasons: string[] } {
  const reasons: string[] = [];

  if (lim.maxArea !== undefined && m.area > lim.maxArea) {
    reasons.push(`area ${m.area} mm2 exceeds maxArea ${lim.maxArea} mm2`);
  }
  if (lim.minFreq !== undefined && m.freq < lim.minFreq) {
    reasons.push(`freq ${m.freq} MHz below minFreq ${lim.minFreq} MHz`);
  }
  if (lim.minAccuracy !== undefined && m.accuracy < lim.minAccuracy) {
    reasons.push(`pass rate ${m.accuracy} below minAccuracy ${lim.minAccuracy}`);
  }

  if (reasons.length > 0) {
    return { ok: false, reasons };
  }
  return { ok: true };
}

export function limitsFromChallenge(c: {
  maxArea?: number | null;
  minFreq?: number | null;
  minAccuracy?: number | null;
}): ChallengeLimits {
  const lim: ChallengeLimits = {};
  if (c.maxArea !== undefined && c.maxArea !== null) lim.maxArea = c.maxArea;
  if (c.minFreq !== undefined && c.minFreq !== null) lim.minFreq = c.minFreq;
  if (c.minAccuracy !== undefined && c.minAccuracy !== null) lim.minAccuracy = c.minAccuracy;
  return lim;
}
