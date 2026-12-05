import { DashboardClient } from "@/components/DashboardClient";
import { CompetitionClient } from "@/components/competition/CompetitionClient";
import { getActiveAIProvider } from "@/server/ai/provider";
import { getActiveEstimateProvider } from "@/server/ai/estimate-provider";
import { getRequestSessionUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { getDailyAiUsage } from "@/server/domain/ai-usage-service";
import { listAssistantMessages } from "@/server/domain/assistant-service";
import { listDailyMeals } from "@/server/domain/meals-service";
import { getEnv } from "@/server/env";
import { isCompetitionMode } from "@/server/edition";
import { formatDateInTimezone } from "@/server/time";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const env = getEnv();

  // Competition edition: anonymous, stateless, no DB/session access at all.
  if (isCompetitionMode()) {
    const provider = await getActiveEstimateProvider();
    return (
      <CompetitionClient
        aiProvider={provider.name}
        aiModelLabel={provider.modelLabel}
      />
    );
  }

  const db = await getDb();
  const user = await getRequestSessionUser(db);
  const provider = await getActiveAIProvider();

  if (!user) {
    return (
      <DashboardClient
        initialUser={null}
        initialTodayDate={formatDateInTimezone(new Date(), env.APP_TIMEZONE)}
        initialSummary={null}
        initialMessages={[]}
        initialUsage={null}
        initialAiProvider={provider.name}
        initialAiModelLabel={provider.modelLabel}
        enableDemo={env.ENABLE_DEMO_ACCOUNT}
      />
    );
  }

  const todayDate = formatDateInTimezone(new Date(), user.timezone);
  const [summary, messages, usage] = await Promise.all([
    listDailyMeals(db, user.id, todayDate),
    listAssistantMessages(db, user.id, 40),
    getDailyAiUsage(db, user.id, todayDate, { isDemo: user.isDemo }),
  ]);

  return (
    <DashboardClient
      initialUser={user}
      initialTodayDate={todayDate}
      initialSummary={summary}
      initialMessages={messages}
      initialUsage={usage}
      initialAiProvider={provider.name}
      initialAiModelLabel={provider.modelLabel}
      enableDemo={env.ENABLE_DEMO_ACCOUNT}
    />
  );
}
