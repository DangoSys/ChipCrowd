ALTER TABLE "challenges" ALTER COLUMN "max_area" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "challenges" ALTER COLUMN "min_freq" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "challenges" ALTER COLUMN "min_accuracy" DROP NOT NULL;
