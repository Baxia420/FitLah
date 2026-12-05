import { Flame } from "lucide-react";

/**
 * Clearly labelled synthetic illustrative dashboard. All values are invented
 * reference data for illustration only — no real user data exists in the
 * competition edition.
 */

const SYNTHETIC_DAY: {
  mealType: string;
  title: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
}[] = [
  {
    mealType: "Breakfast",
    title: "Nasi Lemak (half rice) + Boiled Egg + Kopi O",
    calories: 540,
    proteinG: 19,
    carbsG: 57,
    fatG: 18,
    fibreG: 4.6,
  },
  {
    mealType: "Lunch",
    title: "Chicken Rice + Pak Choy",
    calories: 590,
    proteinG: 42,
    carbsG: 68,
    fatG: 16,
    fibreG: 4.0,
  },
  {
    mealType: "Dinner",
    title: "2 Chapati + Dhal Curry",
    calories: 470,
    proteinG: 18,
    carbsG: 80,
    fatG: 12,
    fibreG: 13.0,
  },
];

const SYNTHETIC_GOALS = { calories: 2000, proteinG: 120, carbsG: 220, fatG: 65, fibreG: 30 };

function pct(consumed: number, goal: number): number {
  return Math.min(100, Math.round((consumed / Math.max(1, goal)) * 100));
}

export function SyntheticDashboard() {
  const totals = SYNTHETIC_DAY.reduce(
    (acc, m) => ({
      calories: acc.calories + m.calories,
      proteinG: Math.round((acc.proteinG + m.proteinG) * 10) / 10,
      carbsG: Math.round((acc.carbsG + m.carbsG) * 10) / 10,
      fatG: Math.round((acc.fatG + m.fatG) * 10) / 10,
      fibreG: Math.round((acc.fibreG + m.fibreG) * 10) / 10,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 },
  );

  return (
    <section
      aria-label="Illustrative example dashboard (synthetic data)"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Example Day</h2>
        <span
          data-testid="synthetic-badge"
          className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900"
        >
          Synthetic data — illustration only
        </span>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline gap-1.5">
          <Flame className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <span className="text-2xl font-bold text-slate-900">{totals.calories}</span>
          <span className="text-sm text-slate-500">/ {SYNTHETIC_GOALS.calories} kcal</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={totals.calories}
          aria-valuemin={0}
          aria-valuemax={SYNTHETIC_GOALS.calories}
          aria-label="Illustrative daily calorie progress"
          className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className="h-full rounded-full bg-teal-600"
            style={{ width: `${pct(totals.calories, SYNTHETIC_GOALS.calories)}%` }}
          />
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        {(
          [
            ["Protein", totals.proteinG, SYNTHETIC_GOALS.proteinG, "g"],
            ["Carbs", totals.carbsG, SYNTHETIC_GOALS.carbsG, "g"],
            ["Fat", totals.fatG, SYNTHETIC_GOALS.fatG, "g"],
            ["Fibre", totals.fibreG, SYNTHETIC_GOALS.fibreG, "g"],
          ] as const
        ).map(([label, value, goal, unit]) => (
          <div key={label} className="rounded-xl bg-slate-50 px-2.5 py-2">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-0.5 text-sm font-semibold text-slate-900">
              {value}
              <span className="text-xs font-normal text-slate-400">
                {" "}
                / {goal}
                {unit}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <ul className="mt-4 space-y-2">
        {SYNTHETIC_DAY.map((meal) => (
          <li key={meal.title} className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="flex justify-between gap-2">
              <div>
                <p className="text-xs text-slate-500">{meal.mealType}</p>
                <p className="text-sm font-medium text-slate-900">{meal.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {meal.proteinG}g protein · {meal.carbsG}g carbs · {meal.fatG}g fat ·{" "}
                  {meal.fibreG}g fibre
                </p>
              </div>
              <span className="shrink-0 text-sm font-semibold text-slate-900">
                {meal.calories} kcal
              </span>
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-3 text-[11px] text-slate-400">
        This dashboard shows invented example values so you can see what estimates look
        like. In the competition edition, FitLah does not track or store any real meals.
      </p>
    </section>
  );
}
