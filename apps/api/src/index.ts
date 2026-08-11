import { createDb } from "@chipcrowd/db";
import { createApp } from "./app";
import { loadApiEnv } from "./env";

const env = loadApiEnv();
const db = createDb(env.DATABASE_URL);
const redis = new Bun.RedisClient(env.REDIS_URL);
const app = createApp({ db, env, redis });

const port = Number(env.API_PORT);
console.log(`api listening on :${port}`);

Bun.serve({
  hostname: "0.0.0.0",
  port,
  idleTimeout: 30,
  fetch: app.fetch,
});
