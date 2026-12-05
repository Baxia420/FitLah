# FitLah Competition Edition — Demo & Deployment Runbook

**Target:** ILMUcode Jom Bina 2026 judges' live link  
**Edition:** `FITLAH_EDITION=competition` (privacy-first anonymous estimator)

## 1. What judges see (60-second demo script)

1. Open the URL on a phone (or phone-sized browser window). **No sign-up, no login** — the estimator is immediately usable.
2. Tap a quick prompt ("nasi lemak with fried chicken") or type any Malaysian/South Asian dish. Within seconds: calories, protein, carbs, fat, **fibre**, per-item breakdown, confidence level, and a plain-language uncertainty note.
3. Say "actually change calories to 500" — the estimate updates conversationally.
4. Tap "Half portion" — macros rescale.
5. Tap "Split as a shared meal" — two labelled portions calculated live, on-device.
6. Upload a real meal photo — vision model estimates the plate.
7. Point out the "Synthetic data — illustration only" badge on the example dashboard: FitLah stores **nothing**.
8. (Privacy proof) `curl -X POST <url>/api/meals` returns **403** — persistence is blocked server-side, not hidden.

## 2. Deployment (RM0)

The competition edition is stateless: no database, no sessions, no writes. Any free-tier Next.js host works.

### Vercel (recommended)

1. Import the GitHub repo `Baxia420/FitLah`, branch `hackathon/competition-edition`.
2. Environment variables (Production + Preview):
   - `FITLAH_EDITION=competition`
   - `AI_PROVIDER=ilmu`
   - `ILMU_API_BASE_URL=https://api.ilmu.ai/v1`
   - `ILMU_API_KEY=<lead-provided key, set by lead in dashboard — never in Git>`
   - `ILMU_TEXT_MODEL_ID=ilmu-mini-v3.3`
   - `ILMU_VISION_MODEL_ID=ilmu-vision-v1.3`
   - `ILMU_FALLBACK_MODEL_ID=ilmu-glm-5.3-flash`
   - `ILMU_REQUEST_TIMEOUT_MS=15000`
   - `ILMU_MAX_RETRIES=1`
   - `APP_TIMEZONE=Asia/Kuala_Lumpur`
   - `NEXT_PUBLIC_APP_URL=<deployed URL>`
   - `SESSION_SECRET=<any 32+ char string; unused in competition mode but validated at boot>`
   - Rate/budget limits (defaults are tuned for judging): `AI_RATE_LIMIT_PER_MINUTE=6`, `AI_APP_RATE_LIMIT_PER_MINUTE=20`, `AI_APP_DAILY_REQUEST_LIMIT=250`.
3. Deploy. Verify `/api/health` returns `{"ok":true}`.
4. Verify the estimate flow end-to-end with a real dish query.

Fallbacks if Vercel is unavailable: Netlify (Next.js runtime), Render free web service, Railway trial. All run `next build`/`next start` with the same env vars; no DB is needed.

### Post-deploy verification checklist

- [ ] `/api/health` → ok
- [ ] Home page shows "Privacy-first" badge, no login form
- [ ] Text estimate returns all five macros incl. fibre + uncertainty note
- [ ] Photo estimate works (vision model)
- [ ] `POST /api/meals` → 403; `POST /api/auth/register` → 403
- [ ] Synthetic dashboard badge visible
- [ ] Rate-limit message appears after rapid repeated requests (per-IP limit 6/min)
- [ ] Fresh browser session (no cookies) — no session cookie ever set

## 3. Rollback

- Redeploy previous build from Vercel dashboard (every deploy is kept), or
- Flip `FITLAH_EDITION`/`AI_PROVIDER` env vars to a known-good combo and redeploy.
- The repository's `main` branch is untouched by competition work.

## 4. Human-only actions (lead)

1. Provision the hosting account + deploy with the ILMU key (never commit the key).
2. Obtain organizer clarification on tooling/clean-room disclosure (tracked in `docs/competition-compliance.md`).
3. Record genuine usage evidence (with consent) if desired — never fabricate.
