-- FitLah Initial PostgreSQL Schema (Migration 0000)

CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "email" text NOT NULL,
  "display_name" text NOT NULL,
  "password_hash" text NOT NULL,
  "timezone" text DEFAULT 'Asia/Kuala_Lumpur' NOT NULL,
  "daily_calorie_goal" integer DEFAULT 2000 NOT NULL,
  "daily_protein_goal_g" integer DEFAULT 120 NOT NULL,
  "daily_carbs_goal_g" integer DEFAULT 220 NOT NULL,
  "daily_fat_goal_g" integer DEFAULT 65 NOT NULL,
  "is_demo" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "users_email_unique_idx" ON "users" USING btree ("email");

CREATE TABLE IF NOT EXISTS "sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "token_hash" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "sessions_token_hash_unique_idx" ON "sessions" USING btree ("token_hash");
CREATE INDEX IF NOT EXISTS "sessions_user_id_idx" ON "sessions" USING btree ("user_id");

CREATE TABLE IF NOT EXISTS "meals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "logged_by_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "meal_date" text NOT NULL,
  "meal_type" text NOT NULL,
  "title" text NOT NULL,
  "notes" text,
  "calories" integer NOT NULL,
  "protein_g" real DEFAULT 0 NOT NULL,
  "carbs_g" real DEFAULT 0 NOT NULL,
  "fat_g" real DEFAULT 0 NOT NULL,
  "source" text NOT NULL,
  "confidence" text DEFAULT 'user_exact' NOT NULL,
  "items_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "merge_window_expires_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "meals_user_date_idx" ON "meals" USING btree ("user_id", "meal_date");
CREATE INDEX IF NOT EXISTS "meals_user_created_idx" ON "meals" USING btree ("user_id", "created_at");

CREATE TABLE IF NOT EXISTS "assistant_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "channel" text DEFAULT 'web' NOT NULL,
  "client_message_id" text,
  "correlation_id" text NOT NULL,
  "role" text NOT NULL,
  "content" text NOT NULL,
  "status" text NOT NULL,
  "provider" text,
  "linked_meal_id" uuid REFERENCES "meals"("id") ON DELETE set null,
  "metadata_json" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "assistant_messages_user_created_idx" ON "assistant_messages" USING btree ("user_id", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "assistant_messages_idempotency_idx"
  ON "assistant_messages" USING btree ("user_id", "channel", "client_message_id")
  WHERE ("client_message_id" IS NOT NULL AND "role" = 'user');

CREATE TABLE IF NOT EXISTS "household_permissions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "grantee_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "can_log_meals" boolean DEFAULT true NOT NULL,
  "can_view_meals" boolean DEFAULT true NOT NULL,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "household_permissions_pair_idx"
  ON "household_permissions" USING btree ("owner_user_id", "grantee_user_id");
