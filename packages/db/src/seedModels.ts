import { SEED_MODEL_DEFS } from "@chipcrowd/shared";
import { inArray } from "drizzle-orm";
import type { Db } from "./client";
import { challengeModels, models } from "./schema";

const PEBBLE_MODELS = ["lenet", "resnet18", "mobilenetv3", "yolo26"] as const;

function minimalSpecs(slug: string): Record<string, unknown> {
  return { model_family: slug, variant: "default", model_id: slug };
}

export async function seedModels(db: Db) {
  for (const def of SEED_MODEL_DEFS) {
    await db
      .insert(models)
      .values({
        slug: def.slug,
        title: def.title,
        specs: minimalSpecs(def.slug),
      })
      .onConflictDoUpdate({
        target: models.slug,
        set: {
          title: def.title,
          specs: minimalSpecs(def.slug),
        },
      });
  }

  const slugs = SEED_MODEL_DEFS.map((d) => d.slug);
  const rows = await db.select({ slug: models.slug }).from(models).where(inArray(models.slug, slugs));
  const found = new Set(rows.map((r) => r.slug));
  const missing = slugs.filter((s) => !found.has(s));
  if (missing.length) {
    throw new Error(`seed failed: models missing after upsert: ${missing.join(", ")}`);
  }

  for (const modelSlug of PEBBLE_MODELS) {
    if (!found.has(modelSlug)) {
      throw new Error(`seed failed: pebble bind model missing: ${modelSlug}`);
    }
    await db
      .insert(challengeModels)
      .values({ challengeSlug: "pebble", modelSlug })
      .onConflictDoNothing();
  }
}
