import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { Pool } from "pg";
import { getEnv } from "@/server/env";
import * as schema from "./schema";

export type FitLahDb = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

interface DbHandle {
  db: FitLahDb;
  driver: "pg" | "pglite";
  executeRaw: (sqlText: string) => Promise<void>;
  close: () => Promise<void>;
}

const MIGRATION_FILES = [
  "0000_initial.sql",
  "0001_photo_memory_usage.sql",
  "0002_partner_shared_meals.sql",
] as const;

const globalForDb = globalThis as unknown as {
  __fitlahDbHandle?: DbHandle;
  __fitlahInitPromise?: Promise<DbHandle>;
};

function readMigrationSql(filename: string): string {
  const migrationPath = path.join(process.cwd(), "drizzle", filename);
  return fs.readFileSync(migrationPath, "utf8");
}

async function applyMigrations(handle: DbHandle): Promise<void> {
  await handle.executeRaw(`
    CREATE TABLE IF NOT EXISTS "_fitlah_migrations" (
      "id" text PRIMARY KEY NOT NULL,
      "applied_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);

  for (const filename of MIGRATION_FILES) {
    const migrationSql = readMigrationSql(filename);
    await handle.executeRaw(migrationSql);
    await handle.executeRaw(`
      INSERT INTO "_fitlah_migrations" ("id")
      VALUES ('${filename}')
      ON CONFLICT ("id") DO NOTHING;
    `);
  }
}

async function createHandleForUrl(databaseUrl: string): Promise<DbHandle> {
  if (databaseUrl.startsWith("pglite://")) {
    const rawTarget = databaseUrl.slice("pglite://".length);
    let pglite: PGlite;
    if (!rawTarget || rawTarget === "memory") {
      pglite = new PGlite();
    } else {
      const resolvedDir = path.resolve(process.cwd(), rawTarget);
      fs.mkdirSync(path.dirname(resolvedDir), { recursive: true });
      pglite = new PGlite(resolvedDir);
    }
    await pglite.waitReady;

    const db = drizzlePglite(pglite, { schema });
    const handle: DbHandle = {
      db,
      driver: "pglite",
      executeRaw: async (sqlText: string) => {
        await pglite.exec(sqlText);
      },
      close: async () => {
        await pglite.close();
      },
    };
    await applyMigrations(handle);
    return handle;
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  const db = drizzlePg(pool, { schema });
  const handle: DbHandle = {
    db,
    driver: "pg",
    executeRaw: async (sqlText: string) => {
      await pool.query(sqlText);
    },
    close: async () => {
      await pool.end();
    },
  };
  await applyMigrations(handle);
  return handle;
}

export async function getDbHandle(): Promise<DbHandle> {
  if (globalForDb.__fitlahDbHandle) {
    return globalForDb.__fitlahDbHandle;
  }
  if (!globalForDb.__fitlahInitPromise) {
    const url = getEnv().resolvedDatabaseUrl;
    globalForDb.__fitlahInitPromise = createHandleForUrl(url).then((handle) => {
      globalForDb.__fitlahDbHandle = handle;
      return handle;
    });
  }
  return globalForDb.__fitlahInitPromise;
}

export async function getDb(): Promise<FitLahDb> {
  const handle = await getDbHandle();
  return handle.db;
}

export async function createIsolatedTestDb(): Promise<DbHandle> {
  return createHandleForUrl("pglite://memory");
}

export async function runMigrationsNow(): Promise<{ driver: "pg" | "pglite" }> {
  const handle = await getDbHandle();
  await applyMigrations(handle);
  return { driver: handle.driver };
}
