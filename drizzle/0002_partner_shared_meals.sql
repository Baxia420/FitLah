-- FitLah Migration 0002: Partner invitations, granular permissions, shared meal portions & attribution

ALTER TABLE "household_permissions"
  ADD COLUMN IF NOT EXISTS "can_edit_meals" boolean DEFAULT false NOT NULL;
ALTER TABLE "household_permissions"
  ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;

ALTER TABLE "meals"
  ADD COLUMN IF NOT EXISTS "shared_meal_group_id" uuid;
ALTER TABLE "meals"
  ADD COLUMN IF NOT EXISTS "portion_ratio" real DEFAULT 1 NOT NULL;
ALTER TABLE "meals"
  ADD COLUMN IF NOT EXISTS "modified_by_user_id" uuid REFERENCES "users"("id") ON DELETE set null;

CREATE INDEX IF NOT EXISTS "meals_shared_group_idx"
  ON "meals" USING btree ("shared_meal_group_id")
  WHERE ("shared_meal_group_id" IS NOT NULL);

CREATE TABLE IF NOT EXISTS "partner_invites" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "inviter_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "invitee_email" text,
  "invite_code" text NOT NULL,
  "can_view_meals" boolean DEFAULT true NOT NULL,
  "can_log_meals" boolean DEFAULT true NOT NULL,
  "can_edit_meals" boolean DEFAULT false NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "accepted_by_user_id" uuid REFERENCES "users"("id") ON DELETE set null,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "partner_invites_code_unique_idx"
  ON "partner_invites" USING btree ("invite_code");
CREATE INDEX IF NOT EXISTS "partner_invites_inviter_idx"
  ON "partner_invites" USING btree ("inviter_user_id");

CREATE INDEX IF NOT EXISTS "ai_usage_logs_date_created_idx"
  ON "ai_usage_logs" USING btree ("usage_date", "created_at");
