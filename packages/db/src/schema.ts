import type { EvalMode, SubmissionStatus } from "@chipcrowd/shared";
import {
  boolean,
  doublePrecision,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  githubId: text("github_id").notNull().unique(),
  login: text("login").notNull(),
  avatarUrl: text("avatar_url").notNull(),
  role: text("role").$type<"user" | "admin" | "bot">().notNull().default("user"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const challenges = pgTable("challenges", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  descriptionMd: text("description_md").notNull(),
  repo: text("repo").notNull().default("DangoSys/buckyball"),
  processLib: text("process_lib").notNull(),
  maxArea: doublePrecision("max_area"),
  minFreq: doublePrecision("min_freq"),
  minAccuracy: doublePrecision("min_accuracy"),
  evalMode: text("eval_mode").$type<EvalMode>().notNull(),
  active: boolean("active").notNull().default(true),
  organizer: text("organizer"),
  tags: text("tags").array(),
  images: text("images")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const teams = pgTable("teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  captainUserId: uuid("captain_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const teamMembers = pgTable(
  "team_members",
  {
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("team_members_unique").on(t.teamId, t.userId)],
);

export const submissions = pgTable(
  "submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    challengeSlug: text("challenge_slug").notNull(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    branch: text("branch").notNull(),
    commitSha: text("commit_sha").notNull(),
    commitMessage: text("commit_message").notNull(),
    status: text("status").$type<SubmissionStatus>().notNull(),
    area: doublePrecision("area"),
    freq: doublePrecision("freq"),
    accuracy: doublePrecision("accuracy"),
    latency: doublePrecision("latency"),
    constraintsOk: boolean("constraints_ok"),
    error: text("error"),
    logPath: text("log_path"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("submissions_slug_team_commit_unique").on(
      t.challengeSlug,
      t.teamId,
      t.commitSha,
    ),
  ],
);

export const models = pgTable("models", {
  slug: text("slug").primaryKey(),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  specs: jsonb("specs").$type<Record<string, unknown>>().notNull(),
  analysis: jsonb("analysis").$type<Record<string, unknown>>(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const challengeModels = pgTable(
  "challenge_models",
  {
    challengeSlug: text("challenge_slug")
      .notNull()
      .references(() => challenges.slug),
    modelSlug: text("model_slug")
      .notNull()
      .references(() => models.slug),
  },
  (t) => [uniqueIndex("challenge_models_unique").on(t.challengeSlug, t.modelSlug)],
);

export const apiTokens = pgTable("api_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  tokenHash: text("token_hash").notNull().unique(),
  label: text("label").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});
