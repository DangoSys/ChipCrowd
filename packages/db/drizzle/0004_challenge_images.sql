ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "images" text[] DEFAULT '{}' NOT NULL;
