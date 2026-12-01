# FitLah Architecture & Engineering Decisions

## ADR-001: Fresh Repository & Modular Monolith (2026-12-01)
- **Status:** Accepted
- **Context:** Original ClawFit split Fastify API, Next.js web, and OpenClaw Gateway across separate services and hosts, creating deployment fragility, token-heavy agent tool loops, and duplicated payload/auth logic.
- **Decision:** Build FitLah from scratch as a TypeScript **Next.js (App Router) modular monolith** with **Drizzle ORM + PostgreSQL**, **Zod** schema validation, **Vitest**, and **Playwright**. Keep domain logic cleanly separated under `src/server/domain/` so both the Web/PWA UI and future WhatsApp companion invoke the exact same authoritative assistant and database layer.
- **Consequences:** Single deployable artifact, RM0 hosting viability, zero duplicated validation rules, strict separation between AI interpretation and deterministic server writes.

## ADR-002: PostgreSQL via Drizzle with PGlite Local/Test Driver (2026-12-01)
- **Status:** Accepted
- **Context:** Production targets managed PostgreSQL (e.g., Neon/Supabase free tier), while local Windows development and CI should run reliably even when Docker Desktop is stopped.
- **Decision:** Use Drizzle ORM (`drizzle-orm/pg-core`) with standard PostgreSQL SQL migrations. At runtime, select `drizzle-orm/node-postgres` (`pg`) when `DATABASE_URL` is `postgres://` or `postgresql://`, and `drizzle-orm/pglite` (`@electric-sql/pglite`) for `pglite://` or in-memory test runs.
- **Consequences:** True PostgreSQL dialect everywhere (including JSONB, unique constraints, transactions, timestamps with timezone), fast isolated automated tests with zero external DB flakiness, and seamless production promotion.

## ADR-003: Model as Interpreter, Deterministic Server as Authority (2026-12-01)
- **Status:** Accepted
- **Context:** In ClawFit, LLM tool-calling loops caused unpredictable token burn, ambiguous recipient parsing (`for breakfast` treated as a person name), and accidental writes on questions/chatter.
- **Decision:** The AI model only returns a strict Zod-validated structured intent (`log_meal`, `correct_meal`, `delete_meal`, `question`, `chatter`, `clarify`). All authentication, actor/recipient resolution, non-recipient phrase guards (`for breakfast`, `for nasi`, `for yesterday`, etc.), permission checks, idempotency deduplication, bounded merge windows, and database mutations are executed by deterministic TypeScript server code.
- **Consequences:** Predictable single-call latency, zero unauthorized writes, reliable automated testing with injected fakes, and graceful degradation when AI is unavailable (manual meal logging stays 100% available).

## ADR-004: First-Party Session Auth & Isolated Judge Account (2026-12-01)
- **Status:** Accepted
- **Context:** Need strict per-user privacy isolation with zero paid auth vendor lock-in and an easy, safe playtest experience for hackathon judges.
- **Decision:** Implement email + password authentication using Node's `crypto.scrypt` password hashing and opaque cryptographically random session tokens stored in PostgreSQL (`sessions` table), delivered via `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies. Provide an isolated, clearly labeled demo account (`judge@fitlah.demo`) with pre-seeded synthetic data that never shares rows with personal/partner accounts.
- **Consequences:** RM0 cost, works offline/online, instant session revocation, and strict multi-tenant data isolation from day one.

## ADR-005: Pluggable AI Provider with Honest Status Labeling (2026-12-01)
- **Status:** Accepted
- **Context:** Live ILMU API credentials are not yet present in the workspace.
- **Decision:** Implement an OpenAI-compatible `IlmuProvider` (with strict timeout, bounded retry, correlation ID logging without raw health data, and structured JSON validation) alongside a deterministic `MockAIProvider` for CI/offline development. Expose the active provider mode (`ilmu` vs `mock`) cleanly in API responses and UI badges so FitLah never falsely claims live AI inference when running in mock mode.
- **Consequences:** Immediate end-to-end testability and zero surprise quota burn; trivial one-env-var switch once ILMU credentials are probed and verified.
