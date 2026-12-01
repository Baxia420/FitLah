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

export interface AssistantMessageMetadata {
  intent?: string;
  action?: string;
  errorCode?: string;
  confidence?: string;
  deduplicated?: boolean;
  merged?: boolean;
  clarificationReason?: string;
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
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("household_permissions_pair_idx").on(
      table.ownerUserId,
      table.granteeUserId,
    ),
  ],
);
