# FitLah Development Status

**Last updated:** 2026-12-01 (MYT)  
**Competition:** ILMUcode: Jom Bina 2026 (Submission deadline: 8 Dec 2026, 12:00 PM MYT; target freeze: 6 Dec 2026)  
**Current Increment:** Increment 0 (Baseline Repo & Governance) + Increment 1 (First Working Web Vertical Slice)

## Increment Roadmap

- [x] **Increment 0:** Clean Git repo, governance docs, secret-safe `.gitignore`, `.env.example`, CI pipeline
- [ ] **Increment 1:** Core Web Vertical Slice — Auth + isolated Postgres/Drizzle DB + manual meal logging + text AI interpreter & deterministic guardrails + meal correction + mobile-first PWA dashboard
- [ ] **Increment 2:** Photo meal logging (vision + bounded photo-to-detail merge window + payload validation across layers) + live ILMU API probe & verification (pending lead-provided ILMU key)
- [ ] **Increment 3:** Multi-user household / partner permissions, shared meal portion allocation & cross-user access revocation
- [ ] **Increment 4:** Workout logging (sets/reps/weight history), daily nutrition & fitness goals, and early public deployment (RM0 hosting)
- [ ] **Increment 5:** WhatsApp companion adapter (same assistant, same DB, isolated session/routing — never touching ClawFit resources)
- [ ] **Increment 6:** Real partner adoption & consent evidence, full release gate, demo runbook, and submission freeze

## Verification Evidence

- _Baseline pending first vertical slice verification._

## Current Blockers / Human-Only Gates

1. **ILMU API Credentials & Model Catalog (Human Gate):** No `ILMU_API_KEY` or console model ID is present in the environment yet. Live ILMU text/vision/JSON probes are blocked until the lead provides a protected key and budget cap. Development proceeds with an explicit, UI-labeled `mock` deterministic provider + full `IlmuProvider` OpenAI-compatible client ready for live probe.
2. **GitHub Remote Repository (Human Gate):** `gh` CLI is not installed and no remote is configured yet. Create a fresh GitHub repository for FitLah and push once authorized.
3. **Competition Compliance Clarification (Human Gate):** Lead to confirm ILMUcode exclusive-use rules and prior-concept eligibility with organizers (see `docs/competition-compliance.md`).
4. **Hosting Account & Production Postgres (Human Gate):** Lead to provision isolated RM0 hosting (e.g., Render/Vercel + Neon/Supabase free tier) with separate credentials from ClawFit.

## Next Increment

Complete Increment 1 (Auth, Drizzle/Postgres schema, manual meal logging, deterministic text AI pipeline + correction + idempotency, mobile-first PWA dashboard, Vitest + Playwright verification) and commit clean vertical slice.
