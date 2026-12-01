import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getActiveAIProvider } from "@/server/ai/provider";
import { getDbHandle } from "@/server/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const handle = await getDbHandle();
    await handle.db.execute(sql`SELECT 1`);
    const provider = await getActiveAIProvider();

    return NextResponse.json({
      ok: true,
      driver: handle.driver,
      aiProvider: provider.name,
      aiModelLabel: provider.modelLabel,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Database readiness check failed." },
      { status: 503 },
    );
  }
}
