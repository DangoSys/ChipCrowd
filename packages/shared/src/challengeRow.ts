import type { ChallengeRow } from "./types";

export type ChallengeRecord = {
  slug: string;
  title: string;
  descriptionMd: string;
  repo: string;
  processLib: string;
  maxArea?: number | null;
  minFreq?: number | null;
  minAccuracy?: number | null;
  evalMode: ChallengeRow["evalMode"];
  active: boolean;
  organizer?: string | null;
  tags?: string[] | null;
  images?: string[] | null;
};

function optNum(v: number | null | undefined): number | undefined {
  if (v === null || v === undefined) return undefined;
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new Error(`invalid optional number: ${String(v)}`);
  }
  return v;
}

export function toChallengeRow(r: ChallengeRecord): ChallengeRow {
  if (!Array.isArray(r.images)) {
    throw new Error(`challenge ${r.slug}: images must be string[]`);
  }
  return {
    slug: r.slug,
    title: r.title,
    descriptionMd: r.descriptionMd,
    repo: r.repo,
    processLib: r.processLib,
    maxArea: optNum(r.maxArea),
    minFreq: optNum(r.minFreq),
    minAccuracy: optNum(r.minAccuracy),
    evalMode: r.evalMode,
    active: r.active,
    organizer: r.organizer ?? undefined,
    tags: r.tags ?? undefined,
    images: r.images,
  };
}
