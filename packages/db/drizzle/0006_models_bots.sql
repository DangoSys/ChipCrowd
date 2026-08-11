-- role already text; document bot allowed in app types (no PG enum)
CREATE TABLE IF NOT EXISTS models (
  slug text PRIMARY KEY,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  specs jsonb NOT NULL,
  analysis jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS challenge_models (
  challenge_slug text NOT NULL REFERENCES challenges(slug),
  model_slug text NOT NULL REFERENCES models(slug),
  UNIQUE (challenge_slug, model_slug)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  token_hash text NOT NULL UNIQUE,
  label text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
