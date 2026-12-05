# FitLah

**FitLah** is a mobile-first AI food & nutrition estimator built from scratch for **ILMUcode: Jom Bina 2026**, designed for everyday Malaysian and South Asian meals. It ships in two editions from one codebase:

- **Competition edition (privacy-first, this branch's deploy target):** anonymous, no sign-up, nothing saved. Photos and descriptions get instant calorie / protein / carbs / fat / **fibre** estimates with clear uncertainty notes, interactive portion adjustment, and shared-meal portion splits. All privacy restrictions are enforced **server-side**, not just hidden in the UI.
- **Full edition (`main` branch, default):** the long-term personal tracker — accounts, persistent meal history, partner sharing with granular revocable permissions, WhatsApp-ready architecture.

> FitLah is a wellness estimation tool, not a medical diagnosis or treatment system. Nutrition figures are estimates.

## Switching editions

The same build serves both; an environment variable selects the edition:

```dotenv
FITLAH_EDITION=competition   # privacy-first anonymous estimator (hackathon submission)
FITLAH_EDITION=full          # default: accounts + personal tracking (as on main)
```

In competition mode, `src/middleware.ts` blocks every persistence endpoint (`/api/meals`, `/api/partners`, `/api/assistant`, `/api/auth`) with HTTP 403 before any handler runs, and the only AI endpoint is the stateless `/api/estimate`:

- No accounts, sessions, or registration.
- No persistence of photos, conversations, or nutrition records (nothing is written to the database).
- Rate limiting and app-wide AI budget caps run in memory, keyed by a daily-salted hash of the client IP (the raw IP is never stored or logged).
- Illustrative dashboards use clearly labelled synthetic data.

## Key Capabilities

- **Anonymous AI estimation (competition edition):** `IlmuEstimateProvider` calls live ILMU models (text: `ilmu-mini-v3.3`, vision: `ilmu-vision-v1.3`, bounded fallback: `ilmu-glm-5.3-flash`) with a fibre-aware Malaysian & South Asian food prompt; a deterministic mock provider is used in CI/offline and clearly labelled in the UI.
- **Interactive estimate cards:** portion presets (half / standard / large), shared-meal split with adjustable percentages and labels, item-level breakdowns, confidence levels and uncertainty notes — all computed client-side with shared pure-math modules.
- **Conversational corrections:** "actually change calories to 500", "it was half rice" refine the current estimate without any server-side state.
- **Full edition (main):** scrypt auth + database-backed sessions, manual meal CRUD, conversational logging with deterministic recipient/date guards, 5-minute photo-to-detail merge window, partner permissions (`view`/`log`/`edit`), shared meal allocation with attribution, per-user and app-wide AI budget/rate limits, isolated Judge Demo account.

## Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript, React 19) with edge middleware for edition enforcement
- **AI:** ILMU API (OpenAI-compatible) with data-driven model routing and bounded retries
- **Database (full edition):** Drizzle ORM + PostgreSQL (`pg` in production; `@electric-sql/pglite` for zero-setup local dev and isolated tests). The competition edition performs zero database writes.
- **Validation:** Zod
- **Testing:** Vitest (quota-free unit & integration) + Playwright (separate configs for full and competition editions)
- **Package Manager:** pnpm 11, Node 24

## Local Development

```powershell
Copy-Item .env.example .env
pnpm install
pnpm db:migrate        # full edition only; competition mode is stateless
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

Defaults use `DATABASE_URL=pglite://./.data/fitlah-pglite`, `AI_PROVIDER=mock`, and `FITLAH_EDITION=full`, so you can run locally with zero external services or API quota spend.

To preview the competition edition locally: set `FITLAH_EDITION=competition` in `.env` and restart.  
To use live ILMU inference (either edition): set `AI_PROVIDER=ilmu`, `ILMU_API_BASE_URL`, `ILMU_API_KEY`, and the model IDs in `.env` (never commit `.env`).

## Verification Commands

```powershell
pnpm typecheck              # Strict TypeScript check
pnpm lint                   # oxlint static analysis
pnpm test                   # Quota-free Vitest suite (unit + integration, 54 tests)
pnpm build                  # Production Next.js build
pnpm test:e2e               # Playwright browser smoke (full edition)
pnpm test:e2e:competition   # Playwright browser smoke (competition edition)
```

## Documentation

- [Development Status](docs/STATUS.md)
- [Architecture Decisions](docs/DECISIONS.md)
- [Competition Compliance & Provenance](docs/competition-compliance.md)
