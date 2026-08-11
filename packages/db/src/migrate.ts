import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate as drizzleMigrate } from "drizzle-orm/postgres-js/migrator";
import { createDb, requireDatabaseUrl } from "./client";

const dir = path.dirname(fileURLToPath(import.meta.url));

export async function migrate() {
  const db = createDb(requireDatabaseUrl());
  await drizzleMigrate(db, { migrationsFolder: path.join(dir, "../drizzle") });
}

if (import.meta.main) {
  migrate()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
