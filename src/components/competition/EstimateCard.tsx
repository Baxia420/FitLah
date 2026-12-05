"use client";

import { useState } from "react";
import { Flame, Users, Wheat } from "lucide-react";
import {
  scaleEstimateByPortion,
  splitSharedMeal,
  type FoodEstimate,
} from "@/shared/estimate";

const CONFIDENCE_LABELS: Record<string, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
  user_exact: "Your value",
};

const PORTION_PRESETS = [
  { label: "Half portion", ratio: 0.5 },
  { label: "Standard portion", ratio: 1 },
  { label: "Large portion", ratio: 1.5 },
];

interface EstimateCardProps {
  estimate: FoodEstimate;
  onChange?: (next: FoodEstimate) => void;
}

/**
 * Interactive estimate card: macros (incl. fibre), uncertainty, portion
 * adjustment, and shared meal split. Client-side state only.
 */
export function EstimateCard({ estimate, onChange }: EstimateCardProps) {
  const [splitMode, setSplitMode] = useState(false);
  const [splitRatio, setSplitRatio] = useState(50);
  const [firstLabel, setFirstLabel] = useState("You");
  const [secondLabel, setSecondLabel] = useState("Partner");

  function applyPortion(ratio: number, label: string) {
    if (ratio === 1) {
      onChange?.(estimate);
      return;
    }
    const scaled = scaleEstimateByPortion(estimate, ratio, label.toLowerCase());
    onChange?.(scaled);
  }

  const split = splitMode
    ? splitSharedMeal(estimate, {
        firstLabel,
        secondLabel,
        firstRatio: splitRatio,
        secondRatio: 100 - splitRatio,
      })
    : null;

  return (
    <section
      aria-label="Nutrition estimate"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{estimate.title}</h3>
          {estimate.mealType && (
            <p className="text-xs capitalize text-slate-500">{estimate.mealType}</p>
          )}
        </div>
        <span
          data-testid="estimate-confidence"
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
            estimate.confidence === "high"
              ? "bg-emerald-50 text-emerald-800"
              : estimate.confidence === "low"
                ? "bg-amber-50 text-amber-800"
                : "bg-slate-100 text-slate-600"
          }`}
        >
          {CONFIDENCE_LABELS[estimate.confidence] ?? "Estimate"}
        </span>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline gap-1.5">
          <Flame className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <span data-testid="estimate-calories" className="text-2xl font-bold text-slate-900">
            {estimate.calories}
          </span>
          <span className="text-sm text-slate-500">kcal</span>
        </div>
        <p className="mt-1 text-xs text-slate-500">{estimate.uncertaintyNote}</p>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-xl bg-slate-50 px-2.5 py-2">
          <dt className="text-xs text-slate-500">Protein</dt>
          <dd className="mt-0.5 text-sm font-semibold text-slate-900">
            {estimate.proteinG}g
          </dd>
        </div>
        <div className="rounded-xl bg-slate-50 px-2.5 py-2">
          <dt className="text-xs text-slate-500">Carbs</dt>
          <dd className="mt-0.5 text-sm font-semibold text-slate-900">
            {estimate.carbsG}g
          </dd>
        </div>
        <div className="rounded-xl bg-slate-50 px-2.5 py-2">
          <dt className="text-xs text-slate-500">Fat</dt>
          <dd className="mt-0.5 text-sm font-semibold text-slate-900">{estimate.fatG}g</dd>
        </div>
        <div className="rounded-xl bg-slate-50 px-2.5 py-2">
          <dt className="text-xs text-slate-500 flex items-center justify-center gap-1">
            <Wheat className="h-3 w-3" aria-hidden="true" /> Fibre
          </dt>
          <dd className="mt-0.5 text-sm font-semibold text-slate-900">
            {estimate.fibreG}g
          </dd>
        </div>
      </dl>

      {estimate.items.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-medium text-slate-600">
            Items ({estimate.items.length})
          </summary>
          <ul className="mt-2 space-y-1.5">
            {estimate.items.map((item, idx) => (
              <li
                key={`${item.name}-${idx}`}
                className="flex justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
              >
                <span className="text-slate-700">
                  {item.name}
                  <span className="text-slate-400"> · {item.portion}</span>
                </span>
                <span className="font-medium text-slate-900">{item.calories} kcal</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-4 border-t border-slate-100 pt-3">
        <p className="text-xs font-medium text-slate-600">Adjust portion</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {PORTION_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPortion(preset.ratio, preset.label)}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 transition hover:border-teal-300 hover:bg-teal-50"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => setSplitMode((prev) => !prev)}
          aria-expanded={splitMode}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800"
        >
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          {splitMode ? "Hide shared meal split" : "Split as a shared meal"}
        </button>

        {splitMode && split && (
          <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3" data-testid="shared-split">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs text-slate-600">
                <span className="block mb-1">{firstLabel} gets</span>
                <input
                  type="number"
                  min="5"
                  max="95"
                  step="5"
                  value={splitRatio}
                  onChange={(e) =>
                    setSplitRatio(Math.min(95, Math.max(5, Number(e.target.value) || 50)))
                  }
                  className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                <span className="ml-1">%</span>
              </label>
              <div className="flex gap-2">
                <label className="text-xs text-slate-600">
                  <span className="block mb-1">First label</span>
                  <input
                    type="text"
                    value={firstLabel}
                    maxLength={20}
                    onChange={(e) => setFirstLabel(e.target.value.slice(0, 20) || "You")}
                    className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  <span className="block mb-1">Second label</span>
                  <input
                    type="text"
                    value={secondLabel}
                    maxLength={20}
                    onChange={(e) =>
                      setSecondLabel(e.target.value.slice(0, 20) || "Partner")
                    }
                    className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[split.first, split.second].map((portion) => (
                <div
                  key={portion.label}
                  className="rounded-xl border border-slate-200 bg-white p-2.5"
                  data-testid={`split-portion-${portion.label}`}
                >
                  <p className="text-xs font-medium text-slate-600">{portion.label}</p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">
                    {portion.estimate.calories} kcal
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {portion.estimate.proteinG}g protein · {portion.estimate.carbsG}g carbs ·{" "}
                    {portion.estimate.fatG}g fat · {portion.estimate.fibreG}g fibre
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {Math.round(portion.ratio * 100)}% of the meal
                  </p>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-400">
              Split is calculated on your device only — nothing is stored.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
