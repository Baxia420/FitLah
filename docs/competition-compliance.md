# FitLah — Competition Compliance & Provenance Record

**Competition:** ILMUcode: Jom Bina 2026 (`https://hackathon.ilmu.ai/competitions/2`)  
**Team:** Hackathon Noobies  
**Submission Deadline:** 8 December 2026, 12:00 PM MYT  
**Code Commit Window:** 1–7 December 2026

## 1. Provenance & Clean-Room Rebuild

- **Prior concept disclosure:** FitLah is inspired by the team lead's prior personal prototype, *ClawFit*.
- **Clean-room engineering:** FitLah is built from scratch in a brand-new Git repository initialized on 1 December 2026. No source code, assets, tests, scripts, or Git history from `ClawFit-reference` have been copied or imported. `ClawFit-reference/` is kept read-only and explicitly excluded via `.gitignore`.
- **Resource isolation:** FitLah uses completely separate database instances, environment secrets, deployment services, and (when configured) WhatsApp routing. Existing ClawFit production resources and user data are never accessed or modified.
- **Branch strategy (5 December 2026):** `main` preserves the long-term full edition and genuine commit history. The hackathon submission deploys from the `hackathon/competition-edition` branch, which adds a privacy-first competition edition behind `FITLAH_EDITION=competition` without removing full-edition functionality.

## 2. Tooling & AI Assistance Transparency

- Primary coding assistant: Google Antigravity (disclosed transparently; not concealed).
- Runtime AI target: YTL AI Labs **ILMU API** (OpenAI-compatible endpoint) routed through FitLah's dedicated server-side providers (`IlmuProvider` full edition, `IlmuEstimateProvider` competition edition).
- The official T&Cs (per team review, 5 December 2026) permit other development tools alongside ILMUcode; Section 16.2 prohibits collecting sensitive personal data. The competition edition is engineered specifically for that constraint (see §3).
- **Open organizer clarification required (Lead action):**
  1. Confirm whether using Google Antigravity as the primary development assistant alongside meaningful ILMUcode usage satisfies competition tooling rules.
  2. Confirm whether rebuilding a previously explored personal concept (ClawFit) from scratch in a new repository is eligible under the full T&Cs.
  3. Confirm exact ILMU API quota/credits and permitted models for runtime inference.

## 3. Privacy, Safety & Cost Guardrails

- **RM0 additional spend:** All selected stack components (Next.js, Drizzle, PostgreSQL/PGlite, Vitest, Playwright, free-tier hosting) incur RM0 cost. No paid fallback APIs are enabled.
- **Privacy (full edition):** Private health API responses send `Cache-Control: no-store`. The PWA service worker caches only static manifest/icon shell assets, never health data. Structured logs include correlation IDs and omit raw meal text, photos, or personal identifiers.
- **Privacy (competition edition, added 5 December 2026):** No registration or accounts; no persistence of uploaded photos, conversations, or individual nutrition records. Server-side enforcement via `src/middleware.ts` (403 on all `/api/meals`, `/api/partners`, `/api/assistant`, `/api/auth` routes in competition mode) and the stateless `/api/estimate` endpoint (in-memory rate/budget limits keyed by daily-salted IP hash; nothing written to the database). No weight, medical, health-profile, or workout data is collected in this mode. Illustrative dashboards use clearly labelled synthetic data.
- **Real usage evidence:** Only genuine new FitLah usage (with explicit partner consent) will be submitted. Prior ClawFit usage is never represented as FitLah usage. No adoption evidence is fabricated.
- **Medical disclaimer:** FitLah is a personal tracking/estimation tool, not a medical diagnosis or treatment system; nutrition outputs are clearly presented as estimates with uncertainty notes.
