"use client";

import { useState, type FormEvent } from "react";
import { PlusCircle } from "lucide-react";

interface MealManualFormProps {
  selectedDate: string;
  onMealSaved: () => Promise<void> | void;
}

export function MealManualForm({ selectedDate, onMealSaved }: MealManualFormProps) {
  const [title, setTitle] = useState("");
  const [mealType, setMealType] = useState<"breakfast" | "lunch" | "dinner" | "snack">("lunch");
  const [calories, setCalories] = useState("");
  const [proteinG, setProteinG] = useState("0");
  const [carbsG, setCarbsG] = useState("0");
  const [fatG, setFatG] = useState("0");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/meals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          mealType,
          mealDate: selectedDate,
          calories: Number(calories),
          proteinG: Number(proteinG || 0),
          carbsG: Number(carbsG || 0),
          fatG: Number(fatG || 0),
          notes: notes.trim() || null,
        }),
      });

      const data = (await res.json()) as { error?: string; meal?: { title: string; calories: number } };
      if (!res.ok) {
        setError(data.error ?? "Failed to save meal.");
        return;
      }

      setTitle("");
      setCalories("");
      setProteinG("0");
      setCarbsG("0");
      setFatG("0");
      setNotes("");
      setSuccessMsg(`Saved "${data.meal?.title ?? "meal"}" (${data.meal?.calories ?? 0} kcal).`);
      await onMealSaved();
    } catch {
      setError("Network error while saving meal.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Manual meal entry"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Manual Meal Log</h2>
          <p className="text-xs text-slate-500">
            Direct database write — works even if AI is offline or busy.
          </p>
        </div>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
          Always available
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label htmlFor="manual-title" className="block text-xs font-medium text-slate-700">
            Meal name
          </label>
          <input
            id="manual-title"
            name="title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Grilled Chicken Rice"
            className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-teal-600"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="manual-type" className="block text-xs font-medium text-slate-700">
              Meal slot
            </label>
            <select
              id="manual-type"
              name="mealType"
              value={mealType}
              onChange={(e) =>
                setMealType(e.target.value as "breakfast" | "lunch" | "dinner" | "snack")
              }
              className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-teal-600"
            >
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
              <option value="snack">Snack</option>
            </select>
          </div>

          <div>
            <label htmlFor="manual-calories" className="block text-xs font-medium text-slate-700">
              Calories (kcal)
            </label>
            <input
              id="manual-calories"
              name="calories"
              type="number"
              min={0}
              max={15000}
              required
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
              placeholder="550"
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-teal-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label htmlFor="manual-protein" className="block text-xs font-medium text-slate-700">
              Protein (g)
            </label>
            <input
              id="manual-protein"
              type="number"
              min={0}
              step="0.5"
              value={proteinG}
              onChange={(e) => setProteinG(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="manual-carbs" className="block text-xs font-medium text-slate-700">
              Carbs (g)
            </label>
            <input
              id="manual-carbs"
              type="number"
              min={0}
              step="0.5"
              value={carbsG}
              onChange={(e) => setCarbsG(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="manual-fat" className="block text-xs font-medium text-slate-700">
              Fat (g)
            </label>
            <input
              id="manual-fat"
              type="number"
              min={0}
              step="0.5"
              value={fatG}
              onChange={(e) => setFatG(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        <div>
          <label htmlFor="manual-notes" className="block text-xs font-medium text-slate-700">
            Notes (optional)
          </label>
          <input
            id="manual-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Less oil, half rice"
            className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}
        {successMsg && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {successMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          {busy ? "Saving..." : `Log meal for ${selectedDate}`}
        </button>
      </form>
    </section>
  );
}
