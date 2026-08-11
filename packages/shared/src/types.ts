export type EvalMode = "area-power" | "functional-check" | "performance";

/** Always run in this order: check decides pass/fail; performance ranks; area-power fills side metrics. */
export const EVAL_PIPELINE: readonly EvalMode[] = [
  "functional-check",
  "performance",
  "area-power",
] as const;

export type SubmissionStatus = "queued" | "running" | "succeeded" | "failed";

export type EvalMetrics = {
  area: number;
  freq: number;
  accuracy: number;
  latency: number;
};

/** Optional basic-metric gates. Missing/undefined keys do not constrain. Units: area mm², freq MHz, accuracy pass rate. */
export type ChallengeLimits = {
  maxArea?: number;
  minFreq?: number;
  minAccuracy?: number;
};

export type JobPayload = { submissionId: string };

export type ChallengeRow = {
  slug: string;
  title: string;
  descriptionMd: string;
  repo: string;
  processLib: string;
  maxArea?: number;
  minFreq?: number;
  minAccuracy?: number;
  evalMode: EvalMode;
  active: boolean;
  organizer?: string;
  tags?: string[];
  images: string[];
};
