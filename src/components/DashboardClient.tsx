"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Flame,
  LogOut,
  MessageSquare,
  PlusCircle,
  Users,
  Utensils,
} from "lucide-react";
import type { AuthenticatedUser } from "@/server/auth/session";
import type { DailyAiUsageSummary } from "@/server/domain/ai-usage-service";
import type { AssistantMessageDto } from "@/server/domain/assistant-service";
import type { DailySummaryDto } from "@/server/domain/meals-service";
import { AssistantChat } from "./AssistantChat";
import { AuthCard } from "./AuthCard";
import { MealManualForm } from "./MealManualForm";
import { MealTimeline } from "./MealTimeline";
import { TogetherPanel } from "./TogetherPanel";

interface DashboardClientProps {
  initialUser: AuthenticatedUser | null;
  initialTodayDate: string;
  initialSummary: DailySummaryDto | null;
  initialMessages: AssistantMessageDto[];
  initialUsage: DailyAiUsageSummary | null;
  initialAiProvider: string;
  initialAiModelLabel: string;
  enableDemo: boolean;
}

function shiftDateString(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + delta);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function DashboardClient({
  initialUser,
  initialTodayDate,
  initialSummary,
  initialMessages,
  initialUsage,
  initialAiProvider,
  initialAiModelLabel,
  enableDemo,
}: DashboardClientProps) {
  const [user, setUser] = useState<AuthenticatedUser | null>(initialUser);
  const [selectedDate, setSelectedDate] = useState(initialTodayDate);
  const [summary, setSummary] = useState<DailySummaryDto | null>(initialSummary);
  const [messages, setMessages] = useState<AssistantMessageDto[]>(initialMessages);
  const [usage, setUsage] = useState<DailyAiUsageSummary | null>(initialUsage);
  const [aiProvider, setAiProvider] = useState(initialAiProvider);
  const [aiModelLabel, setAiModelLabel] = useState(initialAiModelLabel);
  const [activeTab, setActiveTab] = useState<"today" | "together" | "assistant" | "manual">("today");

  const refreshData = useCallback(
    async (dateOverride?: string) => {
      const targetDate = dateOverride ?? selectedDate;
      const [meRes, mealsRes, msgRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch(`/api/meals?date=${encodeURIComponent(targetDate)}`, { cache: "no-store" }),
        fetch("/api/assistant/messages", { cache: "no-store" }),
      ]);

      if (!meRes.ok) {
        setUser(null);
        setSummary(null);
        setMessages([]);
        setUsage(null);
        return;
      }

      const meData = (await meRes.json()) as {
        user: AuthenticatedUser;
        todayDate: string;
        aiProvider: string;
        aiModelLabel: string;
      };
      setUser(meData.user);
      setAiProvider(meData.aiProvider);
      setAiModelLabel(meData.aiModelLabel);

      if (mealsRes.ok) {
        const mealsData = (await mealsRes.json()) as DailySummaryDto;
        setSummary(mealsData);
      }

      if (msgRes.ok) {
        const msgData = (await msgRes.json()) as {
          messages: AssistantMessageDto[];
          usage?: DailyAiUsageSummary;
        };
        setMessages(msgData.messages);
        if (msgData.usage) {
          setUsage(msgData.usage);
        }
      }
    },
    [selectedDate],
  );

  useEffect(() => {
    if (user && !summary) {
      void refreshData(selectedDate);
    }
  }, [user, summary, selectedDate, refreshData]);

  async function handleDateChange(nextDate: string) {
    setSelectedDate(nextDate);
    const res = await fetch(`/api/meals?date=${encodeURIComponent(nextDate)}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as DailySummaryDto;
      setSummary(data);
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setSummary(null);
    setMessages([]);
    setUsage(null);
  }

  if (!user) {
    return (
      <AuthCard
        enableDemo={enableDemo}
        onAuthenticated={() => {
          void refreshData(initialTodayDate);
        }}
      />
    );
  }

  const consumed = summary?.totals.calories ?? 0;
  const goal = user.dailyCalorieGoal;
  const pct = Math.min(100, Math.round((consumed / Math.max(1, goal)) * 100));
  const remaining = goal - consumed;

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Utensils className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  FitLah
                </span>
                {user.isDemo && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    Judge Demo
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">{user.displayName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-1 rounded-xl bg-slate-100 p-1 lg:flex">
              <button
                type="button"
                onClick={() => setActiveTab("today")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                  activeTab !== "together"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                My Dashboard
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("together")}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  activeTab === "together"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Together
              </button>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-5">
        <section
          aria-label="Daily nutrition summary"
          className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous day"
                onClick={() => void handleDateChange(shiftDateString(selectedDate, -1))}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span
                data-testid="selected-date"
                className="min-w-28 text-center text-sm font-semibold text-slate-900"
              >
                {selectedDate}
              </span>
              <button
                type="button"
                aria-label="Next day"
                onClick={() => void handleDateChange(shiftDateString(selectedDate, 1))}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Flame className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span>
                {remaining >= 0
                  ? `${remaining} kcal remaining`
                  : `${Math.abs(remaining)} kcal over goal`}
              </span>
            </div>
          </div>

          <div className="mt-4 flex items-baseline justify-between">
            <div>
              <span
                data-testid="daily-calories"
                className="text-3xl font-bold tracking-tight text-slate-900"
              >
                {consumed}
              </span>
              <span className="ml-1.5 text-sm text-slate-500">/ {goal} kcal</span>
            </div>
            <span className="text-xs font-medium text-teal-800">{pct}% of daily goal</span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={consumed}
            aria-valuemin={0}
            aria-valuemax={goal}
            aria-label="Daily calorie progress"
            className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className="h-full rounded-full bg-teal-600 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-xl bg-slate-50 px-2.5 py-2">
              <div className="text-xs text-slate-500">Protein</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900">
                {summary?.totals.proteinG ?? 0}g
                <span className="text-xs font-normal text-slate-400">
                  {" "}
                  / {user.dailyProteinGoalG}g
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-2.5 py-2">
              <div className="text-xs text-slate-500">Carbs</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900">
                {summary?.totals.carbsG ?? 0}g
                <span className="text-xs font-normal text-slate-400">
                  {" "}
                  / {user.dailyCarbsGoalG}g
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-2.5 py-2">
              <div className="text-xs text-slate-500">Fat</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900">
                {summary?.totals.fatG ?? 0}g
                <span className="text-xs font-normal text-slate-400">
                  {" "}
                  / {user.dailyFatGoalG}g
                </span>
              </div>
            </div>
          </div>
        </section>

        {activeTab === "together" ? (
          <TogetherPanel
            user={user}
            selectedDate={selectedDate}
            mySummary={summary}
            onMealChanged={() => refreshData(selectedDate)}
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div
              className={`space-y-5 lg:col-span-7 ${
                activeTab === "today" ? "block" : "hidden lg:block"
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  Meals ({summary?.totals.mealCount ?? 0})
                </h2>
                <span className="text-xs text-slate-500">
                  Nutrition figures are estimates
                </span>
              </div>
              <MealTimeline
                meals={summary?.meals ?? []}
                onChanged={() => refreshData(selectedDate)}
              />
            </div>

            <div className="space-y-5 lg:col-span-5">
              <div className={activeTab === "assistant" ? "block" : "hidden lg:block"}>
                <AssistantChat
                  messages={messages}
                  aiProvider={aiProvider}
                  aiModelLabel={aiModelLabel}
                  usage={usage}
                  onMessageProcessed={() => refreshData(selectedDate)}
                />
              </div>

              <div className={activeTab === "manual" ? "block" : "hidden lg:block"}>
                <MealManualForm
                  selectedDate={selectedDate}
                  onMealSaved={() => refreshData(selectedDate)}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      <nav
        aria-label="Primary mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-xs lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          <button
            type="button"
            onClick={() => setActiveTab("today")}
            aria-current={activeTab === "today" ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
              activeTab === "today" ? "text-teal-700" : "text-slate-500"
            }`}
          >
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
            <span>Today</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("together")}
            aria-current={activeTab === "together" ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
              activeTab === "together" ? "text-teal-700" : "text-slate-500"
            }`}
          >
            <Users className="h-5 w-5" aria-hidden="true" />
            <span>Together</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("assistant")}
            aria-current={activeTab === "assistant" ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
              activeTab === "assistant" ? "text-teal-700" : "text-slate-500"
            }`}
          >
            <MessageSquare className="h-5 w-5" aria-hidden="true" />
            <span>Assistant</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("manual")}
            aria-current={activeTab === "manual" ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
              activeTab === "manual" ? "text-teal-700" : "text-slate-500"
            }`}
          >
            <PlusCircle className="h-5 w-5" aria-hidden="true" />
            <span>Manual</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
