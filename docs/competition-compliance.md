# FitLah — Competition Compliance & Provenance Record

**Competition:** ILMUcode: Jom Bina 2026 (`https://hackathon.ilmu.ai/competitions/2`)  
**Team:** Hackathon Noobies  
**Submission Deadline:** 8 December 2026, 12:00 PM MYT  
**Code Commit Window:** 1–7 December 2026

## 1. Provenance & Clean-Room Rebuild

- **Prior concept disclosure:** FitLah is inspired by the team lead's prior personal prototype, *ClawFit*.
- **Clean-room engineering:** FitLah is built from scratch in a brand-new Git repository initialized on 1 December 2026. No source code, assets, tests, scripts, or Git history from `ClawFit-reference` have been copied or imported. `ClawFit-reference/` is kept read-only and explicitly excluded via `.gitignore`.
- **Resource isolation:** FitLah uses completely separate database instances, environment secrets, deployment services, and (when configured) WhatsApp routing. Existing ClawFit production resources and user data are never accessed or modified.

## 2. Tooling & AI Assistance Transparency

- Primary coding assistant: Google Antigravity (disclosed transparently; not concealed).
- Runtime AI target: YTL AI Labs **ILMU API** (OpenAI-compatible endpoint) routed through FitLah's dedicated server-side `IlmuProvider`.
- **Open organizer clarification required (Lead action):**
  1. Confirm whether using Google Antigravity as the primary development assistant alongside meaningful ILMUcode usage satisfies competition tooling rules.
  2. Confirm whether rebuilding a previously explored personal concept (ClawFit) from scratch in a new repository is eligible under the full T&Cs.
  3. Confirm exact ILMU API quota/credits and permitted models for runtime inference.

## 3. Privacy, Safety & Cost Guardrails

- **RM0 additional spend:** All selected stack components (Next.js, Drizzle, PostgreSQL/PGlite, Vitest, Playwright, free-tier hosting) incur RM0 cost. No paid fallback APIs are enabled.
- **Privacy:** Private health API responses send `Cache-Control: no-store`. The PWA service worker caches only static manifest/icon shell assets, never health data. Structured logs include correlation IDs and omit raw meal text, photos, or personal identifiers.
- **Real usage evidence:** Only genuine new FitLah usage (with explicit partner consent) will be submitted. Prior ClawFit usage is never represented as FitLah usage.
- **Medical disclaimer:** FitLah is a personal tracking tool, not a medical diagnosis or treatment system; nutrition outputs are clearly presented as estimates.
