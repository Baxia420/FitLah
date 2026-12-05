"use client";

import { useState } from "react";
import { ShieldCheck, Utensils } from "lucide-react";
import { EstimatorChat } from "./EstimatorChat";
import { EstimateCard } from "./EstimateCard";
import { SyntheticDashboard } from "./SyntheticDashboard";
import type { FoodEstimate } from "@/shared/estimate";

interface CompetitionClientProps {
  aiProvider: string;
  aiModelLabel: string;
}

export function CompetitionClient({ aiProvider, aiModelLabel }: CompetitionClientProps) {
  const [estimate, setEstimate] = useState<FoodEstimate | null>(null);

  return (
    <div className="min-h-screen pb-8">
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
                <span
                  data-testid="privacy-badge"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800"
                >
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Privacy-first
                </span>
              </div>
              <p className="text-xs text-slate-500">
                AI food & calorie estimator · no sign-up · nothing saved
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 pt-5">
        <section
          aria-label="Privacy notice"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4"
        >
          <p className="text-sm text-emerald-900">
            <strong>Estimates only, nothing stored.</strong> FitLah estimates calories,
            protein, carbs, fat and fibre from photos or descriptions. Your photos and
            messages are used for this one estimation and are never saved, logged, or
            shared. No account needed.
          </p>
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <EstimatorChat
              aiProvider={aiProvider}
              aiModelLabel={aiModelLabel}
              currentEstimate={estimate}
              onEstimateReady={setEstimate}
            />
            {estimate && <EstimateCard estimate={estimate} onChange={setEstimate} />}
          </div>
          <div className="space-y-5 lg:col-span-5">
            <SyntheticDashboard />
          </div>
        </div>

        <footer className="pt-2 text-center text-[11px] text-slate-400">
          FitLah competition edition · ILMUcode Jom Bina 2026 · Nutrition values are
          estimates, not medical advice. A full edition with accounts and personal
          tracking exists on the main branch.
        </footer>
      </main>
    </div>
  );
}
