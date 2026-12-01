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

## ADR-006: Verified ILMU Model Routing, Shared Media Limits & Daily Budget Guard (2026-12-01)
- **Status:** Accepted (backed by live probe against `https://api.ilmu.ai/v1` on 2026-12-01 21:36 MYT)
- **Context:** Live synthetic probes of `ilmu-glm-5.3`, `ilmu-glm-5.3-flash`, `ilmu-vision-v1.3`, and `ilmu-mini-v3.3` showed all 4 models support HTTP 200 JSON responses with `response_format: { type: "json_object" }`, with sharp differences in latency and token consumption:
  - `ilmu-mini-v3.3` (text): **763 ms**, **244 tokens**, 100% schema-valid on first try.
  - `ilmu-vision-v1.3` (vision): **815 ms**, **220 tokens**, 100% schema-valid on first try (also 1306 ms / 270 tokens on text).
  - `ilmu-glm-5.3-flash` (text / vision): **1633 ms** (463 tokens) text, **3280 ms** (480 tokens) vision.
  - `ilmu-glm-5.3` (text): **2979 ms** (561 tokens).
- **Decision:**
  1. Route routine text interpretation (logging, corrections, undo, questions, chatter) to **`ilmu-mini-v3.3`**.
  2. Route multimodal food photo messages (1–4 images) to **`ilmu-vision-v1.3`**.
  3. Use **`ilmu-glm-5.3-flash`** strictly as a bounded single-attempt fallback on transient failures, with resilient Zod item normalization so minor sub-item formatting differences never fail valid estimates.
  4. Share one media validation module (`src/shared/media-limits.ts`: JPEG/PNG/WebP, 4 MB/image, 10 MB total, max 4 photos/message) across client and server.
  5. Record redacted token/latency telemetry in `ai_usage_logs` and enforce configurable per-user daily request/token caps (`AI_DAILY_REQUEST_LIMIT=60`, `AI_DAILY_TOKEN_LIMIT=120000`) before calling any AI provider.
- **Consequences:** Sub-second median AI latency, lowest credit consumption per turn, aligned client/server payload safety, and hard protection against runaway API spend.

## ADR-007: Granular Partner Permissions, Shared Meal Attribution & App-Wide AI Limits (2026-12-01)
- **Status:** Accepted
- **Context:** Real-world household tracking requires sharing meals and dashboards with a partner without risking unauthorized writes, demo-account leakage, or runaway public-demo AI spend.
- **Decision:**
  1. Model partner linking via explicit, revocable invite codes (`partner_invites`) and granular capability flags (`can_view_meals`, `can_log_meals`, `can_edit_meals`) in `household_permissions`, enforced by a single deterministic server gate (`assertCanAccessUserMeals`).
  2. Strictly isolate `isDemo` accounts from creating or accepting partner links or participating in cross-user reads/writes.
  3. Split shared meals from a single photo or manual entry into two independent `meals` records linked by `shared_meal_group_id` with independent `portion_ratio`, scaled macros, and explicit `logged_by_user_id` / `modified_by_user_id` attribution.
  4. Layer database-backed sliding per-minute rate limits (`AI_RATE_LIMIT_PER_MINUTE=6`, `AI_APP_RATE_LIMIT_PER_MINUTE=20`), tighter demo caps (`AI_DEMO_DAILY_REQUEST_LIMIT=10`, `AI_DEMO_DAILY_TOKEN_LIMIT=15000`), and app-wide daily caps (`AI_APP_DAILY_REQUEST_LIMIT=250`, `AI_APP_DAILY_TOKEN_LIMIT=500000`) before invoking any AI provider.
- **Consequences:** Zero unauthorized cross-user access even after instant revocation, clean audit attribution for every meal/edit, and RM0 Postgres-backed protection against public demo traffic exhausting ILMU credits.

