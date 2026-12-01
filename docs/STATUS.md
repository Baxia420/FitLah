# FitLah Development Status

**Last updated:** 2026-12-01 21:49 MYT  
**Repository:** `https://github.com/Baxia420/FitLah.git` (`main`)  
**Competition:** ILMUcode: Jom Bina 2026 (Submission deadline: 8 Dec 2026, 12:00 PM MYT; target freeze: 6 Dec 2026)  
**Current Checkpoint:** Increment 2 Complete (Live ILMU Probe + Verified Model Routing + Photo Meal Logging + Food Memory + Undo + Budget Protection)

## Increment Roadmap

- [x] **Increment 0:** Clean Git repo (`main`), governance docs, secret-safe `.gitignore`, `.env.example`, CI pipeline, pushed to GitHub
- [x] **Increment 1:** Core Web Vertical Slice — scrypt/session auth + isolated PostgreSQL/Drizzle DB (`pg` & `pglite`) + manual meal CRUD + text AI interpreter + deterministic guardrails + mobile-first PWA dashboard
- [x] **Increment 2:** Live ILMU API 4-model probe + data-driven model routing (`ilmu-mini-v3.3` text, `ilmu-vision-v1.3` vision, `ilmu-glm-5.3-flash` bounded fallback) + multimodal photo meal logging + shared client/server media limits + 5m photo-to-detail merge window + smart food memory + conversational undo + uncertainty reporting + AI usage monitoring & daily budget protection
- [ ] **Increment 3:** Multi-user household / partner permissions, shared meal portion allocation & cross-user access revocation
- [ ] **Increment 4:** Workout logging (sets/reps/weight history), daily nutrition & fitness goals editor, and early public deployment (RM0 hosting)
- [ ] **Increment 5:** WhatsApp companion adapter (same assistant, same DB, isolated session/routing — never touching ClawFit resources)
- [ ] **Increment 6:** Real partner adoption & consent evidence, full release gate, demo runbook, and submission freeze

## Live ILMU API Probe Results (`https://api.ilmu.ai/v1`, 2026-12-01 21:36 MYT)

Synthetic inputs only (zero private meal data); catalog verified 11 models including all 4 targets:

| Model | Modality | HTTP | Latency | Total Tokens | JSON Valid | Schema Valid | Routing Role |
| --- | --- | ---: | ---: | ---: | --- | --- | --- |
| `ilmu-mini-v3.3` | Text | 200 | 763 ms | 244 | Yes | Yes | Primary text interpreter |
| `ilmu-vision-v1.3` | Vision | 200 | 815 ms | 220 | Yes | Yes | Primary photo/vision interpreter |
| `ilmu-vision-v1.3` | Text | 200 | 1306 ms | 270 | Yes | Yes | Verified text-capable |
| `ilmu-glm-5.3-flash` | Text | 200 | 1633 ms | 463 | Yes | Minor item shape* | Bounded fallback |
| `ilmu-glm-5.3-flash` | Vision | 200 | 3280 ms | 480 | Yes | Minor item shape* | Bounded vision fallback |
| `ilmu-glm-5.3` | Text | 200 | 2979 ms | 561 | Yes | Minor item shape* | Not routed (higher latency/cost) |

*\*`ilmu-glm-5.3` and `ilmu-glm-5.3-flash` returned valid JSON but emitted string items or omitted sub-item calories; resilient Zod item normalization was added in `src/server/ai/types.ts`.*

## Automated Verification Evidence (2026-12-01 21:48 MYT)

- `pnpm typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `pnpm lint` (`oxlint src tests`): **PASS** (0 warnings, 0 errors across 46 files)
- `pnpm test` (`vitest run`, isolated in-memory PGlite, quota-free): **PASS** (6 test files, 26/26 tests)
  - `tests/unit/media-limits.test.ts` (4 tests): valid uploads, 5+ image burst rejection, MIME & header mismatch rejection, oversized raw/base64 rejection
  - `tests/unit/ilmu-provider.test.ts` (6 tests): text vs vision model routing, bounded fallback to `ilmu-glm-5.3-flash`, token usage accounting, 429 retries, malformed JSON, timeout
  - `tests/unit/recipient-guard.test.ts` (4 tests) & `tests/unit/time.test.ts` (3 tests)
  - `tests/integration/auth-and-isolation.test.ts` (3 tests)
  - `tests/integration/assistant-pipeline.test.ts` (6 tests): auto-log, dedupe, 5m photo-to-detail merge, in-place correction, conversational undo snapshot restore, smart food memory recall, non-logging guards, daily AI budget cap enforcement, AI outage + manual fallback
- `pnpm build` (`next build`, Next.js 15.5.29): **PASS**
- `pnpm test:e2e` (Playwright Pixel 7 mobile Chromium against `next start` with PGlite): **PASS** (1/1 end-to-end journey including photo upload + `Photo` badge + text AI + correction + question guard + manual log + logout)

## Current Blockers / Human-Only Gates

1. **Competition Compliance Clarification (Human Gate):** Lead to confirm organizer guidance on primary Antigravity use + meaningful ILMUcode usage and fresh-repo rebuild eligibility (tracked in `docs/competition-compliance.md`).
2. **Isolated RM0 Hosting & Production Postgres (Human Gate):** Provision a fresh RM0 hosting target (e.g., Render/Vercel + Neon/Supabase free Postgres) isolated from ClawFit so we can deploy the web alpha early for partner adoption.
3. **Local `.env` Activation Note:** Local `.env` has a freshly rotated random `SESSION_SECRET` and live `ILMU_API_KEY`; set `AI_PROVIDER=ilmu` in `.env` when you want local `pnpm dev` to use live ILMU routing (`ilmu-mini-v3.3` + `ilmu-vision-v1.3`).

## Next Increment

**Increment 3:** Multi-user household / partner permissions, shared meal portion allocation (one shared meal → two distinct user portions), and cross-user permission revocation with full isolation regression tests.
