import type { EvalMode } from "@chipcrowd/shared";
import { eq } from "drizzle-orm";
import type { Db } from "./client";
import { createDb, requireDatabaseUrl } from "./client";
import { seedModels } from "./seedModels";
import { challenges } from "./schema";

const EVAL_MODES: EvalMode[] = ["area-power", "functional-check", "performance"];

export function assertEvalMode(mode: string): EvalMode {
  if (!EVAL_MODES.includes(mode as EvalMode)) {
    throw new Error(`Invalid eval_mode: ${mode}`);
  }
  return mode as EvalMode;
}

const PEBBLE = {
  slug: "pebble",
  title: "Pebble",
  descriptionMd:
    "Pebble 是一个教学实验项目，主要面向端侧资源受限场景，针对 CNN 类 workload 做硬件加速。\n\n" +
    "设计目标：针对 LeNet、ResNet、MobileNetv3、YOLO26 做优化，在 Buckyball 上跑通并尽量压低开销、抬高性能。\n\n" +
    "部署约束：可部署在入门级 FPGA——Kintex-7 xc7k160t（约 10 万 LUTs）。",
  processLib: "sky130",
  maxArea: null as number | null,
  minFreq: null as number | null,
  minAccuracy: null as number | null,
  evalMode: assertEvalMode("performance"),
  active: true,
  organizer: "DangoSys",
  tags: ["pebble", "edge", "cnn", "fpga"],
  images: [
    "https://picsum.photos/seed/chipcrowd-pebble-1/960/540",
    "https://picsum.photos/seed/chipcrowd-pebble-2/960/540",
    "https://picsum.photos/seed/chipcrowd-pebble-3/960/540",
  ],
};

/** Kept for integration/smoke tests. Hidden from active listing when inactive. */
const TOY_PPA = {
  slug: "toy-ppa",
  title: "Toy PPA",
  descriptionMd: "Internal smoke fixture. Not a public task.",
  processLib: "sky130",
  maxArea: 100 as number | null,
  minFreq: 200 as number | null,
  minAccuracy: 0.9 as number | null,
  evalMode: assertEvalMode("area-power"),
  active: false,
  organizer: "ChipCrowd",
  tags: ["internal", "smoke"],
  images: [] as string[],
};

async function upsertChallenge(db: Db, row: typeof PEBBLE) {
  await db
    .insert(challenges)
    .values(row)
    .onConflictDoUpdate({
      target: challenges.slug,
      set: {
        title: row.title,
        descriptionMd: row.descriptionMd,
        processLib: row.processLib,
        maxArea: row.maxArea,
        minFreq: row.minFreq,
        minAccuracy: row.minAccuracy,
        evalMode: row.evalMode,
        active: row.active,
        organizer: row.organizer,
        tags: row.tags,
        images: row.images,
      },
    });
}

export async function seedChallenges(db: Db) {
  await upsertChallenge(db, PEBBLE);
  await upsertChallenge(db, TOY_PPA);

  const [pebble] = await db.select().from(challenges).where(eq(challenges.slug, "pebble")).limit(1);
  if (!pebble) throw new Error("seed failed: pebble missing");

  await seedModels(db);
}

if (import.meta.main) {
  const db = createDb(requireDatabaseUrl());
  seedChallenges(db)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
