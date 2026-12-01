"use client";

import { useState } from "react";
import { Camera, Check, Pencil, Trash2, X } from "lucide-react";
import type { MealDto } from "@/server/domain/meals-service";

interface MealTimelineProps {
  meals: MealDto[];
  readOnly?: boolean;
  onChanged: () => Promise<void> | void;
}

const SLOT_COLORS: Record<string, string> = {
  breakfast: "bg-amber-50 text-amber-800 border-amber-200",
  lunch: "bg-teal-50 text-teal-800 border-teal-200",
  dinner: "bg-indigo-50 text-indigo-800 border-indigo-200",
  snack: "bg-slate-100 text-slate-700 border-slate-200",
};

function confidenceLabel(confidence: string): { text: string; tone: string } {
  if (confidence === "user_exact") {
    return { text: "Exact", tone: "bg-emerald-50 text-emerald-800" };
  }
  if (confidence === "high") {
    return { text: "High confidence", tone: "bg-teal-50 text-teal-800" };
  }
  if (confidence === "low") {
    return { text: "Rough estimate", tone: "bg-amber-50 text-amber-900" };
  }
  return { text: "AI estimate", tone: "bg-slate-100 text-slate-700" };
}

export function MealTimeline({ meals, readOnly = false, onChanged }: MealTimelineProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCalories, setEditCalories] = useState("");
  const [editProtein, setEditProtein] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  function startEdit(meal: MealDto) {
    setEditingId(meal.id);
    setEditTitle(meal.title);
    setEditCalories(String(meal.calories));
    setEditProtein(String(meal.proteinG));
  }

  async function saveEdit(mealId: string) {
    setBusyId(mealId);
    try {
      const res = await fetch(`/api/meals/${mealId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle,
          calories: Number(editCalories),
          proteinG: Number(editProtein),
        }),
      });
      if (res.ok) {
        setEditingId(null);
        await onChanged();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function removeMeal(mealId: string) {
    setBusyId(mealId);
    try {
      const res = await fetch(`/api/meals/${mealId}`, { method: "DELETE" });
      if (res.ok) {
        await onChanged();
      }
    } finally {
      setBusyId(null);
    }
  }

  if (meals.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
        <p className="text-sm font-medium text-slate-700">No meals logged for this date yet.</p>
        <p className="mt-1 text-xs text-slate-500">
          Snap a food photo, tell the FitLah Assistant what you ate, or use Manual Log anytime.
        </p>
      </div>
    );
  }

  return (
    <ul className="space-y-3" aria-label="Logged meals">
      {meals.map((meal) => {
        const isEditing = editingId === meal.id;
        const conf = confidenceLabel(meal.confidence);

        return (
          <li
            key={meal.id}
            data-testid="meal-card"
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            {isEditing ? (
              <div className="space-y-3">
                <input
                  type="text"
                  aria-label="Edit meal title"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    aria-label="Edit calories"
                    value={editCalories}
                    onChange={(e) => setEditCalories(e.target.value)}
                    className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="number"
                    aria-label="Edit protein grams"
                    value={editProtein}
                    onChange={(e) => setEditProtein(e.target.value)}
                    className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyId === meal.id}
                    onClick={() => saveEdit(meal.id)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
                          SLOT_COLORS[meal.mealType] ?? SLOT_COLORS.snack
                        }`}
                      >
                        {meal.mealType}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${conf.tone}`}>
                        {conf.text}
                      </span>
                      {meal.photoCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                          <Camera className="h-3 w-3" aria-hidden="true" />
                          {meal.photoCount > 1 ? `${meal.photoCount} photos` : "Photo"}
                        </span>
                      )}
                      {meal.sharedMealGroupId && (
                        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-800">
                          Shared · {Math.round(meal.portionRatio * 100)}%
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-slate-900">{meal.title}</h3>
                  </div>

                  <div className="text-right">
                    <div className="text-base font-bold text-slate-900">{meal.calories} kcal</div>
                    {!readOnly && (
                      <div className="mt-1 flex justify-end gap-1">
                        <button
                          type="button"
                          aria-label={`Edit ${meal.title}`}
                          onClick={() => startEdit(meal)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${meal.title}`}
                          disabled={busyId === meal.id}
                          onClick={() => removeMeal(meal.id)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-3 text-xs text-slate-600">
                  <span>Protein {meal.proteinG}g</span>
                  <span>Carbs {meal.carbsG}g</span>
                  <span>Fat {meal.fatG}g</span>
                </div>

                {(meal.loggedByUserId !== meal.userId ||
                  (meal.modifiedByUserId && meal.modifiedByUserId !== meal.userId)) && (
                  <p className="mt-1.5 text-[11px] text-teal-800">
                    {meal.loggedByUserId !== meal.userId && meal.loggedByName
                      ? `Logged by ${meal.loggedByName}`
                      : ""}
                    {meal.loggedByUserId !== meal.userId &&
                    meal.modifiedByUserId &&
                    meal.modifiedByUserId !== meal.userId
                      ? " · "
                      : ""}
                    {meal.modifiedByUserId &&
                    meal.modifiedByUserId !== meal.userId &&
                    meal.modifiedByName
                      ? `Edited by ${meal.modifiedByName}`
                      : ""}
                  </p>
                )}

                {meal.uncertaintyNote && (
                  <p className="mt-1.5 text-[11px] text-slate-500">{meal.uncertaintyNote}</p>
                )}

                {meal.notes && (
                  <p className="mt-1 text-xs text-slate-500">{meal.notes}</p>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
