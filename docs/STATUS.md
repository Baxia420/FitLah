# FitLah Development Status

**Last updated:** 2026-12-01 22:10 MYT  
**Repository:** `https://github.com/Baxia420/FitLah.git` (`main`)  
**Competition:** ILMUcode: Jom Bina 2026 (Submission deadline: 8 Dec 2026, 12:00 PM MYT)  
**Current Checkpoint:** Increment 3 Complete (Partner Linking, Granular Revocable Permissions, Shared Meal Portion Splits, Combined Dashboard & App-Wide AI Budget/Rate Limits)

## Increment Roadmap

- [x] **Increment 0:** Clean Git repo (`main`), governance docs, secret-safe `.gitignore`, `.env.example`, GitHub Actions CI (passing)
- [x] **Increment 1:** Core Web Vertical Slice — scrypt/session auth + isolated PostgreSQL/Drizzle DB (`pg` & `pglite`) + manual meal CRUD + text AI interpreter + deterministic guardrails + mobile-first PWA dashboard
- [x] **Increment 2:** Live ILMU API 4-model probe + data-driven model routing (`ilmu-mini-v3.3` text, `ilmu-vision-v1.3` vision, `ilmu-glm-5.3-flash` bounded fallback) + multimodal photo meal logging + shared client/server media limits + 5m photo-to-detail merge window + smart food memory + conversational undo + uncertainty reporting + per-user AI usage monitoring
- [x] **Increment 3:** Partner invitations & account linking + granular revocable permissions (`view`, `log`, `edit`) + single-photo/manual shared meal portion splitter + individual & combined Together dashboards + creator/editor attribution + unified assistant partner routing + app-wide AI daily budget & per-minute sliding rate limits
- [ ] **Increment 4:** Workout logging (sets/reps/weight history), daily nutrition & fitness goals editor, and early public deployment (RM0 hosting)
- [ ] **Increment 5:** WhatsApp companion adapter (same assistant, same DB, isolated session/routing)
- [ ] **Increment 6:** Real partner adoption & consent evidence, full release gate, demo runbook, and submission freeze

## Live ILMU API Probe Results (`https://api.ilmu.ai/v1`, 2026-12-01 21:36 MYT)

Synthetic inputs only (zero private meal data); catalog verified 11 models including all 4 targets:

| Model | Modality | HTTP | Latency | Total Tokens | JSON / Schema | Routing Role |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `ilmu-mini-v3.3` | Text | 200 | 763 ms | 244 | Valid / Valid | Primary text interpreter |
| `ilmu-vision-v1.3` | Vision | 200 | 815 ms | 220 | Valid / Valid | Primary photo/vision interpreter |
| `ilmu-vision-v1.3` | Text | 200 | 1306 ms | 270 | Valid / Valid | Verified text-capable |
| `ilmu-glm-5.3-flash` | Text / Vision | 200 | 1633 ms / 3280 ms | 463 / 480 | Valid / Normalized* | Bounded single fallback |
| `ilmu-glm-5.3` | Text | 200 | 2979 ms | 561 | Valid / Normalized* | Not routed (higher latency/cost) |

*\*Resilient Zod item normalization added in `src/server/ai/types.ts`.*

## Automated Verification Evidence (2026-12-01 22:09 MYT)

- **GitHub Actions CI (`verify`):** **PASS** (commit `ae8d7db`, run `46662099999`)
- `pnpm typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `pnpm lint` (`oxlint src tests`): **PASS** (0 warnings, 0 errors across 55 files)
- `pnpm test` (`vitest run`, isolated in-memory PGlite, quota-free): **PASS** (7 test files, 30/30 tests)
  - `tests/integration/partner-and-shared-meals.test.ts` (4 tests): invite rules & email locks, Judge Demo isolation, 60/40 shared meal split + unified assistant sharing, granular edit attribution & immediate revocation, per-minute sliding rate limit & app-wide daily budget cap
  - `tests/integration/assistant-pipeline.test.ts` (6 tests) & `tests/integration/auth-and-isolation.test.ts` (3 tests)
  - `tests/unit/ilmu-provider.test.ts` (6 tests), `tests/unit/media-limits.test.ts` (4 tests), `tests/unit/recipient-guard.test.ts` (4 tests), `tests/unit/time.test.ts` (3 tests)
- `pnpm build` (`next build`, Next.js 15.5.29): **PASS**
- `pnpm test:e2e` (Playwright Pixel 7 mobile Chromium against `next start` with PGlite): **PASS** (1/1 end-to-end journey including Together tab isolation check, photo upload, text AI, correction, question guard, manual log, and logout)

## Current Blockers / External Gates

1. **Competition Compliance Clarification:** Organizer guidance pending on tooling and clean-room rebuild disclosures (tracked in `docs/competition-compliance.md`).
2. **Isolated Hosting & Managed Postgres:** Provision an isolated RM0 hosting target and managed PostgreSQL database for public alpha deployment.

## Next Increment

**Increment 4:** Workout logging (sets/reps/weight history), editable daily nutrition & fitness goals, and early public alpha deployment on isolated RM0 hosting.
