"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Camera,
  Check,
  Copy,
  Shield,
  Sparkles,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { AuthenticatedUser } from "@/server/auth/session";
import type { DailySummaryDto } from "@/server/domain/meals-service";
import type {
  PartnerInviteDto,
  PartnerPermissionGrantDto,
} from "@/server/domain/partner-service";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  validateImageAttachments,
} from "@/shared/media-limits";
import { MealTimeline } from "./MealTimeline";

interface PartnerSummaryEntry {
  partnerUserId: string;
  partnerDisplayName: string;
  dailyCalorieGoal: number;
  canLogMeals: boolean;
  canEditMeals: boolean;
  summary: DailySummaryDto;
}

interface PartnersApiPayload {
  grantedByMe: PartnerPermissionGrantDto[];
  sharedWithMe: PartnerPermissionGrantDto[];
  pendingInvites: PartnerInviteDto[];
  partnerSummaries: PartnerSummaryEntry[];
}

interface TogetherPanelProps {
  user: AuthenticatedUser;
  selectedDate: string;
  mySummary: DailySummaryDto | null;
  onMealChanged: () => Promise<void> | void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Invalid image"));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

export function TogetherPanel({
  user,
  selectedDate,
  mySummary,
  onMealChanged,
}: TogetherPanelProps) {
  const [data, setData] = useState<PartnersApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState("");
  const [invView, setInvView] = useState(true);
  const [invLog, setInvLog] = useState(true);
  const [invEdit, setInvEdit] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Accept invite state
  const [acceptCode, setAcceptCode] = useState("");
  const [grantReciprocal, setGrantReciprocal] = useState(true);

  // Shared meal composer state
  const [selectedPartnerId, setSelectedPartnerId] = useState("");
  const [sharedTitle, setSharedTitle] = useState("");
  const [sharedType, setSharedType] = useState<"breakfast" | "lunch" | "dinner" | "snack">("lunch");
  const [totalCalories, setTotalCalories] = useState("800");
  const [totalProtein, setTotalProtein] = useState("40");
  const [totalCarbs, setTotalCarbs] = useState("85");
  const [totalFat, setTotalFat] = useState("28");
  const [mySharePct, setMySharePct] = useState(50);
  const [sharedPhotoDataUrl, setSharedPhotoDataUrl] = useState<string | null>(null);
  const [sharedPhotoMime, setSharedPhotoMime] = useState<string | null>(null);
  const [sharedSource, setSharedSource] = useState<"manual" | "assistant_photo">("manual");
  const [estimating, setEstimating] = useState(false);
  const [savingShared, setSavingShared] = useState(false);
  const photoRef = useRef<HTMLInputElement | null>(null);

  const loadPartners = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/partners?date=${encodeURIComponent(selectedDate)}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        const json = (await res.json()) as PartnersApiPayload;
        setData(json);
        const loggable = json.sharedWithMe.filter((p) => p.canLogMeals);
        if (loggable.length > 0 && !loggable.some((p) => p.partnerUserId === selectedPartnerId)) {
          setSelectedPartnerId(loggable[0].partnerUserId);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedDate, selectedPartnerId]);

  useEffect(() => {
    void loadPartners();
  }, [loadPartners]);

  if (user.isDemo) {
    return (
      <section
        aria-label="Together and partner sharing"
        className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-sm text-amber-950"
      >
        <div className="flex items-center gap-2 font-semibold">
          <Shield className="h-4 w-4 text-amber-800" aria-hidden="true" />
          <span>Judge Demo Account Isolation</span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-amber-900">
          For privacy safety, the public Judge Demo sandbox cannot link with personal accounts.
          To try partner invitations, granular revocable permissions, and shared photo meal splits,
          sign out and create two private accounts.
        </p>
      </section>
    );
  }

  async function handleCreateInvite(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/partners/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inviteeEmail: inviteEmail.trim(),
        canViewMeals: invView,
        canLogMeals: invLog,
        canEditMeals: invEdit,
      }),
    });
    const json = (await res.json()) as { error?: string; invite?: PartnerInviteDto };
    if (!res.ok) {
      setError(json.error ?? "Failed to create invite.");
      return;
    }
    setInviteEmail("");
    setNotice(`Invite created: ${json.invite?.inviteCode}`);
    await loadPartners();
  }

  async function handleAcceptInvite(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/partners/invites/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inviteCode: acceptCode.trim(),
        grantReciprocal,
      }),
    });
    const json = (await res.json()) as { error?: string; inviterDisplayName?: string };
    if (!res.ok) {
      setError(json.error ?? "Failed to accept invite.");
      return;
    }
    setAcceptCode("");
    setNotice(`Linked with ${json.inviterDisplayName}!`);
    await loadPartners();
  }

  async function togglePermission(
    grant: PartnerPermissionGrantDto,
    field: "canViewMeals" | "canLogMeals" | "canEditMeals",
  ) {
    setError(null);
    const res = await fetch(`/api/partners/permissions/${grant.permissionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: !grant[field] }),
    });
    if (res.ok) {
      await loadPartners();
    }
  }

  async function revokePermission(permissionId: string) {
    setError(null);
    const res = await fetch(`/api/partners/permissions/${permissionId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNotice("Partner permission revoked immediately.");
      await loadPartners();
    }
  }

  async function handleSharedPhotoPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const check = validateImageAttachments([
        { mimeType: file.type, dataUrl, sizeBytes: file.size },
      ]);
      if (!check.ok) {
        setError(check.message);
        return;
      }
      setSharedPhotoDataUrl(dataUrl);
      setSharedPhotoMime(file.type);
    } catch {
      setError("Could not read selected photo.");
    }
  }

  async function handleEstimateSharedPhoto() {
    if (!sharedPhotoDataUrl || !sharedPhotoMime) return;
    setEstimating(true);
    setError(null);
    try {
      const res = await fetch("/api/meals/shared", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "estimate",
          text: sharedTitle,
          images: [{ mimeType: sharedPhotoMime, dataUrl: sharedPhotoDataUrl }],
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        estimate?: {
          title: string;
          calories: number;
          proteinG: number;
          carbsG: number;
          fatG: number;
        };
      };
      if (!res.ok) {
        setError(json.error ?? "Estimation failed; you can enter totals manually.");
        return;
      }
      if (json.estimate) {
        setSharedTitle(json.estimate.title);
        setTotalCalories(String(json.estimate.calories));
        setTotalProtein(String(json.estimate.proteinG));
        setTotalCarbs(String(json.estimate.carbsG));
        setTotalFat(String(json.estimate.fatG));
        setSharedSource("assistant_photo");
      }
    } finally {
      setEstimating(false);
    }
  }

  async function handleSaveSharedMeal(e: FormEvent) {
    e.preventDefault();
    if (!selectedPartnerId) {
      setError("Select a linked partner who allows meal logging.");
      return;
    }
    setSavingShared(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/meals/shared", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerUserId: selectedPartnerId,
          title: sharedTitle,
          mealType: sharedType,
          mealDate: selectedDate,
          totalCalories: Number(totalCalories),
          totalProteinG: Number(totalProtein || 0),
          totalCarbsG: Number(totalCarbs || 0),
          totalFatG: Number(totalFat || 0),
          actorPortionRatio: mySharePct / 100,
          partnerPortionRatio: (100 - mySharePct) / 100,
          source: sharedSource,
          confidence: sharedSource === "assistant_photo" ? "medium" : "user_exact",
          photoCount: sharedPhotoDataUrl ? 1 : 0,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Failed to save shared meal.");
        return;
      }
      setSharedTitle("");
      setSharedPhotoDataUrl(null);
      setSharedPhotoMime(null);
      setSharedSource("manual");
      setNotice("Shared meal logged to both accounts with independent portions!");
      await Promise.all([loadPartners(), onMealChanged()]);
    } finally {
      setSavingShared(false);
    }
  }

  const loggablePartners = (data?.sharedWithMe ?? []).filter((p) => p.canLogMeals);
  const partnerPct = 100 - mySharePct;
  const parsedTotalKcal = Math.max(0, Number(totalCalories) || 0);
  const myPreviewKcal = Math.round((parsedTotalKcal * mySharePct) / 100);
  const partnerPreviewKcal = Math.round((parsedTotalKcal * partnerPct) / 100);

  return (
    <section aria-label="Together and partner sharing" className="space-y-5">
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      {/* Combined Dashboard */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <Users className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">
            Combined Dashboard ({selectedDate})
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5">
            <div className="text-xs font-medium text-teal-900">You ({user.displayName})</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {mySummary?.totals.calories ?? 0}
              <span className="ml-1 text-xs font-normal text-slate-500">
                / {user.dailyCalorieGoal} kcal
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-600">
              P {mySummary?.totals.proteinG ?? 0}g · C {mySummary?.totals.carbsG ?? 0}g · F{" "}
              {mySummary?.totals.fatG ?? 0}g
            </div>
          </div>

          {(data?.partnerSummaries ?? []).length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-3.5 text-xs text-slate-500">
              {loading
                ? "Loading linked partners..."
                : "No partner linked with View access yet. Invite or accept a partner code below."}
            </div>
          ) : (
            (data?.partnerSummaries ?? []).map((p) => (
              <div
                key={p.partnerUserId}
                data-testid="partner-summary-card"
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    {p.partnerDisplayName}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    {p.canEditMeals ? "View · Log · Edit" : p.canLogMeals ? "View · Log" : "View only"}
                  </span>
                </div>
                <div className="mt-1 text-xl font-bold text-slate-900">
                  {p.summary.totals.calories}
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    / {p.dailyCalorieGoal} kcal
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  P {p.summary.totals.proteinG}g · C {p.summary.totals.carbsG}g · F{" "}
                  {p.summary.totals.fatG}g
                </div>
              </div>
            ))
          )}
        </div>

        {(data?.partnerSummaries ?? []).map((p) => (
          <div key={p.partnerUserId} className="mt-4 border-t border-slate-100 pt-4">
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-600 uppercase">
              {p.partnerDisplayName}&apos;s Meals ({p.summary.totals.mealCount})
            </h3>
            <MealTimeline
              meals={p.summary.meals}
              readOnly={!p.canEditMeals}
              onChanged={async () => {
                await Promise.all([loadPartners(), onMealChanged()]);
              }}
            />
          </div>
        ))}
      </div>

      {/* Shared Meal Portion Splitter */}
      {loggablePartners.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Log a Shared Meal</h2>
              <p className="text-xs text-slate-500">
                Snap one photo or enter totals, then split portions independently.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveSharedMeal} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="shared-partner" className="block text-xs font-medium text-slate-700">
                  Share with partner
                </label>
                <select
                  id="shared-partner"
                  value={selectedPartnerId}
                  onChange={(e) => setSelectedPartnerId(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {loggablePartners.map((p) => (
                    <option key={p.partnerUserId} value={p.partnerUserId}>
                      {p.partnerDisplayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="shared-slot" className="block text-xs font-medium text-slate-700">
                  Meal slot
                </label>
                <select
                  id="shared-slot"
                  value={sharedType}
                  onChange={(e) =>
                    setSharedType(e.target.value as "breakfast" | "lunch" | "dinner" | "snack")
                  }
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="breakfast">Breakfast</option>
                  <option value="lunch">Lunch</option>
                  <option value="dinner">Dinner</option>
                  <option value="snack">Snack</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={photoRef}
                type="file"
                accept={ALLOWED_IMAGE_MIME_TYPES.join(",")}
                onChange={(e) => void handleSharedPhotoPick(e)}
                className="hidden"
                aria-label="Upload shared meal photo"
              />
              <button
                type="button"
                onClick={() => photoRef.current?.click()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                {sharedPhotoDataUrl ? "Change Photo" : "Add Single Meal Photo"}
              </button>

              {sharedPhotoDataUrl && (
                <>
                  <button
                    type="button"
                    disabled={estimating}
                    onClick={() => void handleEstimateSharedPhoto()}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-teal-50 px-3 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {estimating ? "Estimating..." : "Estimate Total with AI"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSharedPhotoDataUrl(null);
                      setSharedPhotoMime(null);
                      setSharedSource("manual");
                    }}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                    aria-label="Remove shared photo"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            <div>
              <label htmlFor="shared-title" className="block text-xs font-medium text-slate-700">
                Shared dish name
              </label>
              <input
                id="shared-title"
                type="text"
                required
                value={sharedTitle}
                onChange={(e) => setSharedTitle(e.target.value)}
                placeholder="e.g. Nasi Lemak + Ayam Goreng Platter"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div>
                <label htmlFor="shared-kcal" className="block text-xs font-medium text-slate-700">
                  Total kcal
                </label>
                <input
                  id="shared-kcal"
                  type="number"
                  min={1}
                  required
                  value={totalCalories}
                  onChange={(e) => setTotalCalories(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="shared-p" className="block text-xs font-medium text-slate-700">
                  Total P (g)
                </label>
                <input
                  id="shared-p"
                  type="number"
                  min={0}
                  value={totalProtein}
                  onChange={(e) => setTotalProtein(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="shared-c" className="block text-xs font-medium text-slate-700">
                  Total C (g)
                </label>
                <input
                  id="shared-c"
                  type="number"
                  min={0}
                  value={totalCarbs}
                  onChange={(e) => setTotalCarbs(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="shared-f" className="block text-xs font-medium text-slate-700">
                  Total F (g)
                </label>
                <input
                  id="shared-f"
                  type="number"
                  min={0}
                  value={totalFat}
                  onChange={(e) => setTotalFat(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                <span>Your portion: {mySharePct}% ({myPreviewKcal} kcal)</span>
                <span>Partner: {partnerPct}% ({partnerPreviewKcal} kcal)</span>
              </div>
              <input
                type="range"
                aria-label="Your portion percentage"
                min={10}
                max={90}
                step={5}
                value={mySharePct}
                onChange={(e) => setMySharePct(Number(e.target.value))}
                className="mt-2 w-full accent-teal-700"
              />
            </div>

            <button
              type="submit"
              disabled={savingShared}
              className="min-h-11 w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              {savingShared ? "Saving shared meal..." : "Save Shared Meal to Both Accounts"}
            </button>
          </form>
        </div>
      )}

      {/* Partner Permissions & Invites */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">Invite a Partner</h2>
          </div>

          <form onSubmit={handleCreateInvite} className="space-y-3">
            <div>
              <label htmlFor="invite-email" className="block text-xs font-medium text-slate-700">
                Partner email (optional lock)
              </label>
              <input
                id="invite-email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="partner@example.com"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-3 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={invView}
                  onChange={(e) => setInvView(e.target.checked)}
                />
                View meals
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={invLog}
                  onChange={(e) => setInvLog(e.target.checked)}
                />
                Log meals
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={invEdit}
                  onChange={(e) => setInvEdit(e.target.checked)}
                />
                Edit/delete meals
              </label>
            </div>

            <button
              type="submit"
              className="min-h-10 w-full rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Generate Invite Code
            </button>
          </form>

          {(data?.pendingInvites ?? []).length > 0 && (
            <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
              <div className="text-xs font-medium text-slate-600">Pending Invites</div>
              {(data?.pendingInvites ?? []).map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                >
                  <code className="font-mono font-semibold text-slate-900">
                    {inv.inviteCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(inv.inviteCode);
                      setCopiedCode(inv.inviteCode);
                      setTimeout(() => setCopiedCode(null), 2000);
                    }}
                    className="inline-flex items-center gap-1 text-teal-700 hover:underline"
                  >
                    {copiedCode === inv.inviteCode ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Accept Partner Invite</h2>
            <form onSubmit={handleAcceptInvite} className="space-y-3">
              <div>
                <label htmlFor="accept-code" className="block text-xs font-medium text-slate-700">
                  Invite code
                </label>
                <input
                  id="accept-code"
                  type="text"
                  required
                  value={acceptCode}
                  onChange={(e) => setAcceptCode(e.target.value)}
                  placeholder="FIT-XXXX-XXXX"
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={grantReciprocal}
                  onChange={(e) => setGrantReciprocal(e.target.checked)}
                />
                Also grant reciprocal access to my meals
              </label>
              <button
                type="submit"
                className="min-h-10 w-full rounded-xl border border-teal-200 bg-teal-50 px-3.5 text-xs font-semibold text-teal-900 hover:bg-teal-100"
              >
                Link Partner Account
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="mb-2 text-sm font-semibold text-slate-900">
              Permissions Granted to Your Account
            </h2>
            {(data?.grantedByMe ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">
                No one currently has access to your meal records.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {(data?.grantedByMe ?? []).map((grant) => (
                  <li
                    key={grant.permissionId}
                    className="rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {grant.partnerDisplayName}
                      </span>
                      <button
                        type="button"
                        onClick={() => void revokePermission(grant.permissionId)}
                        className="rounded-lg bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        Revoke
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-3 text-slate-700">
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={grant.canViewMeals}
                          onChange={() => void togglePermission(grant, "canViewMeals")}
                        />
                        View
                      </label>
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={grant.canLogMeals}
                          onChange={() => void togglePermission(grant, "canLogMeals")}
                        />
                        Log
                      </label>
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={grant.canEditMeals}
                          onChange={() => void togglePermission(grant, "canEditMeals")}
                        />
                        Edit
                      </label>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
