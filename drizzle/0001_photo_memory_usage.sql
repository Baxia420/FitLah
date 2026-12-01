-- FitLah Migration 0001: Photo meal metadata, smart food memory, and AI usage/budget logs

ALTER TABLE "meals" ADD COLUMN IF NOT EXISTS "uncertainty_note" text;
ALTER TABLE "meals" ADD COLUMN IF NOT EXISTS "photo_count" integer DEFAULT 0 NOT NULL;

CREATE TABLE IF NOT EXISTS "food_memory" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "canonical_name" text NOT NULL,
  "display_name" text NOT NULL,
  "default_meal_type" text DEFAULT 'lunch' NOT NULL,
  "calories" integer NOT NULL,
  "protein_g" real DEFAULT 0 NOT NULL,
  "carbs_g" real DEFAULT 0 NOT NULL,
  "fat_g" real DEFAULT 0 NOT NULL,
  "items_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "use_count" integer DEFAULT 1 NOT NULL,
  "last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "food_memory_user_canonical_idx"
  ON "food_memory" USING btree ("user_id", "canonical_name");
CREATE INDEX IF NOT EXISTS "food_memory_user_recent_idx"
  ON "food_memory" USING btree ("user_id", "last_used_at");

CREATE TABLE IF NOT EXISTS "ai_usage_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "correlation_id" text NOT NULL,
  "provider" text NOT NULL,
  "model_id" text NOT NULL,
  "operation" text NOT NULL,
  "prompt_tokens" integer DEFAULT 0 NOT NULL,
  "completion_tokens" integer DEFAULT 0 NOT NULL,
  "total_tokens" integer DEFAULT 0 NOT NULL,
  "latency_ms" integer DEFAULT 0 NOT NULL,
  "status" text NOT NULL,
  "usage_date" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "ai_usage_logs_user_date_idx"
  ON "ai_usage_logs" USING btree ("user_id", "usage_date");
