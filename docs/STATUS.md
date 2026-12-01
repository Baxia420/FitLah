# FitLah Development Status

**Last updated:** 2026-12-01 18:42 MYT  
**Competition:** ILMUcode: Jom Bina 2026 (Submission deadline: 8 Dec 2026, 12:00 PM MYT; target freeze: 6 Dec 2026)  
**Current Checkpoint:** Increment 0 + Increment 1 (First Working Web Vertical Slice) — **Verified Locally**

## Increment Roadmap

- [x] **Increment 0:** Clean Git repo (`main`), governance docs, secret-safe `.gitignore`, `.env.example`, CI pipeline
- [x] **Increment 1:** Core Web Vertical Slice — scrypt/session auth + isolated PostgreSQL/Drizzle DB (`pg` & `pglite`) + manual meal CRUD + text AI interpreter (`IlmuProvider` + labeled `MockAIProvider`) + deterministic guardrails (non-recipient phrases, idempotency, 5m merge window, in-place correction, question/plan/chatter guard, AI failure recovery) + mobile-first PWA dashboard & chat
- [ ] **Increment 2:** Photo meal logging (vision + bounded photo-to-detail merge window + aligned payload limits) + live ILMU API probe & verification (pending lead-provided ILMU key)
- [ ] **Increment 3:** Multi-user household / partner permissions, shared meal portion allocation & cross-user access revocation
- [ ] **Increment 4:** Workout logging (sets/reps/weight history), daily nutrition & fitness goals editor, and early public deployment (RM0 hosting)
- [ ] **Increment 5:** WhatsApp companion adapter (same assistant, same DB, isolated session/routing — never touching ClawFit resources)
- [ ] **Increment 6:** Real partner adoption & consent evidence, full release gate, demo runbook, and submission freeze

## Verification Evidence (2026-12-01 MYT — Local / Mock Provider)

- `pnpm typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `pnpm lint` (`oxlint src tests`): **PASS** (0 warnings, 0 errors across 42 files)
- `pnpm test` (`vitest run`, isolated in-memory PGlite): **PASS** (5 test files, 20/20 tests)
  - `tests/unit/recipient-guard.test.ts` (4 tests): verified `for breakfast`, `for nasi`, `for yesterday`, `for me` are never treated as recipients; `for Sarah` / `for my partner` / ambiguous dates prompt clarification
  - `tests/unit/time.test.ts` (3 tests): verified `Asia/Kuala_Lumpur` midnight boundary and `America/New_York` DST spring/fall boundaries
  - `tests/unit/ilmu-provider.test.ts` (5 tests): verified OpenAI-compatible JSON parsing, unconfigured guard, 429 rate-limit bounded retries, malformed JSON error, and AbortError timeout
  - `tests/integration/auth-and-isolation.test.ts` (3 tests): verified scrypt hashing, session lifecycle/revocation, and strict per-user isolation (including Judge Demo isolation)
  - `tests/integration/assistant-pipeline.test.ts` (5 tests): verified auto-log once, idempotency deduplication, 5m merge window, in-place correction, explicit repeat, `for yesterday`, zero silent writes on questions/plans/chatter/ambiguity, and AI timeout recovery with working manual fallback
- `pnpm build` (`next build`, Next.js 15.5.29): **PASS**
- `pnpm test:e2e` (Playwright Pixel 7 mobile Chromium against production `next start` with PGlite): **PASS** (1/1 end-to-end journey: `/api/health`, `/manifest.webmanifest`, Judge Demo login, AI meal logging, in-place calorie correction, question non-logging guard, manual meal log, Today timeline update, sign out)

> **Honest verification boundary:** All AI tests so far ran with `AI_PROVIDER=mock` (explicitly labeled `"Demo Estimator (Offline Mock)"` in the UI) and `IlmuProvider` HTTP unit tests with mocked `fetch`. Live ILMU API inference and live Linux production hosting have **not** been verified yet pending credentials/provisioning below.

## Current Blockers / Human-Only Gates

1. **ILMU API Credentials & Model Catalog (Human Gate):** No `ILMU_API_KEY` or console model ID is configured yet. Provide a protected key, exact text/vision model IDs, and budget cap in local `.env` so we can run `pnpm ai:probe` and verify live ILMU text/JSON/vision support.
2. **GitHub Remote Repository (Human Gate):** `gh` CLI is not installed and no Git remote is set. Create a fresh GitHub repo for FitLah and share the URL or push from your authorized session.
3. **Competition Compliance Clarification (Human Gate):** Confirm with organizers whether primary Antigravity use + meaningful ILMUcode usage and rebuilding a prior personal concept from scratch are fully eligible (tracked in `docs/competition-compliance.md`).
4. **Isolated RM0 Hosting & Production Postgres (Human Gate):** Provision a fresh RM0 hosting target (e.g., Render/Vercel + Neon/Supabase free Postgres) completely isolated from ClawFit so we can deploy the web alpha early for partner testing.

## Next Increment

**Increment 2:** Add photo meal logging with strict aligned payload limits across UI/API/storage, bounded photo-to-detail merge window, and live ILMU API probe (`pnpm ai:probe`) once credentials are provided — plus `pnpm db:migrate` smoke check against live Postgres when provisioned.
