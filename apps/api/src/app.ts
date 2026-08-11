import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import type { Db } from "@chipcrowd/db";
import type { ApiEnv } from "./env";
import type { RedisLike } from "./queue";
import { authRoutes } from "./routes/auth";
import { adminRoutes } from "./routes/admin";
import { adminBotRoutes } from "./routes/adminBots";
import { branchRoutes } from "./routes/branches";
import { challengeRoutes } from "./routes/challenges";
import { homeRoutes } from "./routes/home";
import { modelRoutes } from "./routes/models";
import { submissionRoutes } from "./routes/submissions";
import { teamRoutes } from "./routes/teams";

export type AppDeps = {
  db: Db;
  env: ApiEnv;
  redis: RedisLike;
};

export function createApp(deps: AppDeps) {
  const app = new Hono<{ Variables: { db: Db } }>();

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ error: err.message }, err.status);
    }
    throw err;
  });

  app.use("*", cors({ origin: deps.env.WEB_ORIGIN, credentials: true }));
  app.use("*", async (c, next) => {
    c.set("db", deps.db);
    await next();
  });

  app.get("/health", (c) => c.json({ ok: true }));
  app.route("/", authRoutes(deps));
  app.route("/", adminRoutes(deps));
  app.route("/", adminBotRoutes(deps));
  app.route("/", branchRoutes());
  app.route("/", challengeRoutes(deps));
  app.route("/", homeRoutes(deps));
  app.route("/", modelRoutes(deps));
  app.route("/", submissionRoutes(deps));
  app.route("/", teamRoutes(deps));

  return app;
}
