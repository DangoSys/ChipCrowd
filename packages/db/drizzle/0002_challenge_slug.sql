ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "challenge_slug" text;
UPDATE "submissions" s
SET "challenge_slug" = c."slug"
FROM "challenges" c
WHERE s."challenge_id" = c."id" AND (s."challenge_slug" IS NULL OR s."challenge_slug" = '');
DELETE FROM "submissions" WHERE "challenge_slug" IS NULL;
ALTER TABLE "submissions" ALTER COLUMN "challenge_slug" SET NOT NULL;
ALTER TABLE "submissions" DROP CONSTRAINT IF EXISTS "submissions_challenge_id_challenges_id_fk";
DROP INDEX IF EXISTS "submissions_challenge_commit_unique";
ALTER TABLE "submissions" DROP COLUMN IF EXISTS "challenge_id";
CREATE UNIQUE INDEX IF NOT EXISTS "submissions_slug_commit_unique" ON "submissions" ("challenge_slug","commit_sha");
