# FitLah

**FitLah** is a mobile-first conversational nutrition & fitness tracker built from scratch for **ILMUcode: Jom Bina 2026**. One assistant, one PostgreSQL database, and deterministic server-side safety guardrails — designed for everyday Malaysian meals, quick corrections, and reliable offline-resilient manual tracking.

> FitLah is a personal wellness tracking tool, not a medical diagnosis or treatment system. Nutrition figures are estimates.

## Key Capabilities (Current Slice)

- **Mobile-first Web & Installable PWA**: Clean responsive dashboard with daily calorie/macro progress, meal timeline, conversational assistant, and a fast manual meal logger that works even if AI is unavailable.
- **Deterministic AI Guardrails**: The AI model acts strictly as a structured JSON interpreter (`IlmuProvider` OpenAI-compatible client, or labeled `mock` provider in CI/offline mode). Deterministic server code enforces authentication, actor/recipient rules, non-recipient guards (`for breakfast`, `for nasi`, `for yesterday`), idempotency deduplication, meal correction, and no silent logging on questions or chatter.
- **Privacy & Account Isolation**: Scrypt-hashed credentials, database-backed HTTP-only sessions, strict per-user scoping, `Cache-Control: no-store` on all health APIs, and a PWA service worker that never caches private health data.
- **Isolated Judge Demo Mode**: One-click demo account (`judge@fitlah.demo`) with synthetic data isolated from personal accounts.

## Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript, React 19)
- **Database:** Drizzle ORM + PostgreSQL (`pg` for production Postgres; `@electric-sql/pglite` for zero-setup local dev and isolated tests)
- **Validation:** Zod
- **Testing:** Vitest (quota-free unit & integration suite) + Playwright (end-to-end browser verification)
- **Package Manager:** pnpm 11, Node 24

## Local Development

```powershell
Copy-Item .env.example .env
pnpm install
pnpm db:migrate
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

By default, `.env.example` uses `DATABASE_URL=pglite://./.data/fitlah-pglite` and `AI_PROVIDER=mock`, so you can run FitLah locally with zero external services or API quota spend.

To use a live PostgreSQL instance (Neon / Supabase / Render / Docker), set `DATABASE_URL=postgresql://...` and run `pnpm db:migrate`.  
To test live ILMU inference, set `AI_PROVIDER=ilmu`, `ILMU_API_BASE_URL`, `ILMU_API_KEY`, and `ILMU_MODEL_ID` in `.env` (never commit `.env`).

## Verification Commands

```powershell
pnpm typecheck      # Strict TypeScript check
pnpm lint           # ESLint / static lint
pnpm test           # Quota-free Vitest suite (unit + API/DB integration)
pnpm test:e2e       # Playwright browser smoke test
pnpm build          # Production Next.js build
```

## Documentation

- [Project Plan](FitLah_PROJECT_PLAN.md)
- [Development Status](docs/STATUS.md)
- [Architecture Decisions](docs/DECISIONS.md)
- [Competition Compliance & Provenance](docs/competition-compliance.md)
