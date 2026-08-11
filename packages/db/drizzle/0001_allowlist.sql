CREATE TABLE IF NOT EXISTS "allowed_github_logins" (
	"login" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL
);
