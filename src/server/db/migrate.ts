import "dotenv/config";
import { getDbHandle, runMigrationsNow } from "./client";

async function main() {
  const { driver } = await runMigrationsNow();
  console.log(`FitLah migrations applied successfully (driver=${driver}).`);
  const handle = await getDbHandle();
  await handle.close();
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
