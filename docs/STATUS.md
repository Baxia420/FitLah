# FitLah Development Status

**Last updated:** 2026-12-05 17:35 MYT  
**Repository:** `https://github.com/Baxia420/FitLah.git` (`main` + `hackathon/competition-edition`)  
**Competition:** ILMUcode: Jom Bina 2026 (Submission deadline: 8 Dec 2026, 12:00 PM MYT)  
**Current Checkpoint:** Competition Slices 1–2 Complete (privacy-first estimator, live-ILMU verified, demo runbook; deployment is the only remaining lead-gated step)

## Branch Strategy (2026-12-05)

- **`main`:** Preserves the long-term full edition (accounts, persistence, partners, WhatsApp-ready) and its genuine commit history.
- **`hackathon/competition-edition`:** Submission branch. Adds a privacy-first competition edition activated by `FITLAH_EDITION=competition`; the full edition remains the default when the flag is unset. All competition restrictions are enforced server-side (`src/middleware.ts` + the stateless `/api/estimate` route).

## Increment Roadmap

- [x] **Increment 0:** Clean Git repo (`main`), governance docs, secret-safe `.gitignore`, `.env.example`, GitHub Actions CI (passing)
- [x] **Increment 1:** Core Web Vertical Slice — scrypt/session auth + isolated PostgreSQL/Drizzle DB (`pg` & `pglite`) + manual meal CRUD + text AI interpreter + deterministic guardrails + mobile-first PWA dashboard
- [x] **Increment 2:** Live ILMU API 4-model probe + data-driven model routing (`ilmu-mini-v3.3` text, `ilmu-vision-v1.3` vision, `ilmu-glm-5.3-flash` bounded fallback) + multimodal photo meal logging + shared client/server media limits + 5m photo-to-detail merge window + smart food memory + conversational undo + uncertainty reporting + per-user AI usage monitoring
- [x] **Increment 3:** Partner invitations & account linking + granular revocable permissions (`view`, `log`, `edit`) + single-photo/manual shared meal portion splitter + individual & combined Together dashboards + creator/editor attribution + unified assistant partner routing + app-wide AI daily budget & per-minute sliding rate limits
- [x] **Competition Slice 1 (hackathon branch, 2026-12-05, commit `4c84d4c`):** `FITLAH_EDITION=competition` switch; server-side 403 blocks on all persistence/account routes via middleware; anonymous stateless `/api/estimate` (live-ILMU `IlmuEstimateProvider` with fibre-aware Malaysian/South Asian prompt + quota-free mock); in-memory per-IP-hash rate & app-wide budget limits; shared pure-math estimate module (portion scaling, shared meal splits, conversational corrections, deterministic fibre fallback); no-registration mobile-first UI with clearly labelled synthetic dashboard; per-day idempotent demo seeding fix
- [x] **Competition Slice 2 (2026-12-05, commits `880a83d`–`2f1166d`):** Live-ILMU smoke passed (see below); bounded retry verified against a real transient upstream error; edition-aware PWA manifest; demo & deployment runbook (`docs/demo-runbook.md`) with a 60-second judge script and post-deploy verification checklist
- [ ] **Competition Slice 3:** RM0 public deployment of the competition edition (isolated hosting; lead provision), live smoke on the public URL
- [ ] **Increment 4 (full edition, main):** Workout logging, goals editor, early public deployment
- [ ] **Increment 5 (full edition, main):** WhatsApp companion adapter
- [ ] **Increment 6:** Submission freeze — demo runbook, usage evidence, README

## Live ILMU API Probe Results (`https://api.ilmu.ai/v1`, 2026-12-01 21:36 MYT)

Synthetic inputs only (zero private meal data); catalog verified 11 models including all 4 targets:

| Model | Modality | HTTP | Latency | Total Tokens | JSON / Schema | Routing Role |
| --- | --- | --- | ---: | ---: | --- | --- |
| `ilmu-mini-v3.3` | Text | 200 | 763 ms | 244 | Valid / Valid | Primary text interpreter (both editions) |
| `ilmu-vision-v1.3` | Vision | 200 | 815 ms | 220 | Valid / Valid | Primary photo/vision interpreter (both editions) |
| `ilmu-vision-v1.3` | Text | 200 | 1306 ms | 270 | Valid / Valid | Verified text-capable |
| `ilmu-glm-5.3-flash` | Text / Vision | 200 | 1633 ms / 3280 ms | 463 / 480 | Valid / Normalized* | Bounded single fallback (both editions) |
| `ilmu-glm-5.3` | Text | 200 | 2979 ms | 561 | Valid / Normalized* | Not routed (higher latency/cost) |

*\*Resilient Zod item normalization in `src/server/ai/types.ts` (full) and `src/shared/estimate-schema.ts` (competition).*

## Verification Evidence (2026-12-05 17:25 MYT, hackathon branch commit `4c84d4c`)

- `pnpm typecheck`: **PASS**
- `pnpm lint` (`oxlint src tests`): **PASS**
- `pnpm test` (Vitest, quota-free, isolated PGlite): **PASS** — 11 files, **54/54 tests** (30 full-edition + 24 competition: estimate math 6, mock estimate provider 6, anonymous limiter 5, estimate provider 7)
- `pnpm build` (Next.js 15.5.29): **PASS** (edge middleware bundled, `/api/estimate` present)
- `pnpm test:e2e` (full edition, Pixel 7 mobile Chromium): **PASS** (1/1)
- `pnpm test:e2e:competition` (competition mode on port 3101, Pixel 7): **PASS** (1/1 — anonymous access with no session cookies, text + photo estimation, conversational correction, portion scaling, shared split, synthetic-dashboard labelling, server-side 403 on `/api/meals`, `/api/auth/register`, `/api/assistant/messages`)

Prior full-edition evidence (CI run `46662099999` on `ae8d7db`, 2026-12-01) remains in GitHub Actions history.

Note: live-ILMU smoke of the competition estimator **ran successfully on 2026-12-05 17:30 MYT** via `scripts/estimate-smoke.ts` (synthetic input, single request): model `ilmu-glm-5.3` (per local `.env` override), 4.5 s latency, 1548 tokens, full estimate — 740 kcal, 30/73/38/4 g protein/carbs/fat/**fibre**, 4 items, medium confidence, dish-specific uncertainty note. One transient upstream error recovered by the bounded retry as designed. CI and E2E continue to use the mock provider (labelled in UI).

## Current Blockers / External Gates

1. **Competition Compliance Clarification:** Organizer guidance pending on tooling and clean-room rebuild disclosures (tracked in `docs/competition-compliance.md`).
2. **Isolated RM0 Hosting:** Provision a hosting target for the competition-edition public URL (human-only: account/credentials). Local + CI verification is complete; deployment pending.

## Next Increment

**Competition Slice 3 (lead-gated):** deploy the competition edition to an RM0 host (runbook §2; Vercel import of `hackathon/competition-edition` with `FITLAH_EDITION=competition` + ILMU key set in the host dashboard), then run the post-deploy verification checklist on the public URL. Code work is complete pending any issues found on the live host.
