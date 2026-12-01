import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export interface MealItemRecord {
  name: string;
  portion: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface MealUndoSnapshot {
  mealId: string;
  title: string;
  mealType: string;
  mealDate: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  notes: string | null;
  confidence: string;
  uncertaintyNote: string | null;
  items: MealItemRecord[];
}

export interface AssistantMessageMetadata {
  intent?: string;
  action?: string;
  errorCode?: string;
  confidence?: string;
  uncertaintyNote?: string;
  modelId?: string;
  photoCount?: number;
  deduplicated?: boolean;
  merged?: boolean;
  clarificationReason?: string;
  previousMealSnapshot?: MealUndoSnapshot;
}

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    timezone: text("timezone").notNull().default("Asia/Kuala_Lumpur"),
    dailyCalorieGoal: integer("daily_calorie_goal").notNull().default(2000),
    dailyProteinGoalG: integer("daily_protein_goal_g").notNull().default(120),
    dailyCarbsGoalG: integer("daily_carbs_goal_g").notNull().default(220),
    dailyFatGoalG: integer("daily_fat_goal_g").notNull().default(65),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_email_unique_idx").on(table.email)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_unique_idx").on(table.tokenHash),
    index("sessions_user_id_idx").on(table.userId),
  ],
);

export const meals = pgTable(
  "meals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    loggedByUserId: uuid("logged_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mealDate: text("meal_date").notNull(),
    mealType: text("meal_type").notNull(), // breakfast | lunch | dinner | snack
    title: text("title").notNull(),
    notes: text("notes"),
    calories: integer("calories").notNull(),
    proteinG: real("protein_g").notNull().default(0),
    carbsG: real("carbs_g").notNull().default(0),
    fatG: real("fat_g").notNull().default(0),
    source: text("source").notNull(), // manual | assistant_text | assistant_photo | whatsapp
    confidence: text("confidence").notNull().default("user_exact"), // user_exact | high | medium | low
    uncertaintyNote: text("uncertainty_note"),
    photoCount: integer("photo_count").notNull().default(0),
    sharedMealGroupId: uuid("shared_meal_group_id"),
    portionRatio: real("portion_ratio").notNull().default(1),
    modifiedByUserId: uuid("modified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    itemsJson: jsonb("items_json").$type<MealItemRecord[]>().notNull().default([]),
    mergeWindowExpiresAt: timestamp("merge_window_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("meals_user_date_idx").on(table.userId, table.mealDate),
    index("meals_user_created_idx").on(table.userId, table.createdAt),
  ],
);

export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    channel: text("channel").notNull().default("web"), // web | whatsapp
    clientMessageId: text("client_message_id"),
    correlationId: text("correlation_id").notNull(),
    role: text("role").notNull(), // user | assistant
    content: text("content").notNull(),
    status: text("status").notNull(), // pending | saved | answered | needs_clarification | failed
    provider: text("provider"), // ilmu | mock | none
    linkedMealId: uuid("linked_meal_id").references(() => meals.id, {
      onDelete: "set null",
    }),
    metadataJson: jsonb("metadata_json").$type<AssistantMessageMetadata>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("assistant_messages_user_created_idx").on(table.userId, table.createdAt),
    uniqueIndex("assistant_messages_idempotency_idx")
      .on(table.userId, table.channel, table.clientMessageId)
      .where(sql`${table.clientMessageId} IS NOT NULL AND ${table.role} = 'user'`),
  ],
);

export const foodMemory = pgTable(
  "food_memory",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    canonicalName: text("canonical_name").notNull(),
    displayName: text("display_name").notNull(),
    defaultMealType: text("default_meal_type").notNull().default("lunch"),
    calories: integer("calories").notNull(),
    proteinG: real("protein_g").notNull().default(0),
    carbsG: real("carbs_g").notNull().default(0),
    fatG: real("fat_g").notNull().default(0),
    itemsJson: jsonb("items_json").$type<MealItemRecord[]>().notNull().default([]),
    useCount: integer("use_count").notNull().default(1),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("food_memory_user_canonical_idx").on(table.userId, table.canonicalName),
    index("food_memory_user_recent_idx").on(table.userId, table.lastUsedAt),
  ],
);

export const aiUsageLogs = pgTable(
  "ai_usage_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    correlationId: text("correlation_id").notNull(),
    provider: text("provider").notNull(),
    modelId: text("model_id").notNull(),
    operation: text("operation").notNull(), // text | vision
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    totalTokens: integer("total_tokens").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    status: text("status").notNull(), // ok | error | budget_blocked
    usageDate: text("usage_date").notNull(), // YYYY-MM-DD
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("ai_usage_logs_user_date_idx").on(table.userId, table.usageDate)],
);

export const householdPermissions = pgTable(
  "household_permissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    granteeUserId: uuid("grantee_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    canLogMeals: boolean("can_log_meals").notNull().default(true),
    canViewMeals: boolean("can_view_meals").notNull().default(true),
    canEditMeals: boolean("can_edit_meals").notNull().default(false),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("household_permissions_pair_idx").on(
      table.ownerUserId,
      table.granteeUserId,
    ),
  ],
);

export const partnerInvites = pgTable(
  "partner_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    inviterUserId: uuid("inviter_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    inviteeEmail: text("invitee_email"),
    inviteCode: text("invite_code").notNull(),
    canViewMeals: boolean("can_view_meals").notNull().default(true),
    canLogMeals: boolean("can_log_meals").notNull().default(true),
    canEditMeals: boolean("can_edit_meals").notNull().default(false),
    status: text("status").notNull().default("pending"), // pending | accepted | revoked | expired
    acceptedByUserId: uuid("accepted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("partner_invites_code_unique_idx").on(table.inviteCode),
    index("partner_invites_inviter_idx").on(table.inviterUserId),
  ],
);
