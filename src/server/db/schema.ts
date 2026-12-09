import { sql } from "drizzle-orm";
import { boolean, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

// --- Better Auth tables (+ username plugin fields and our rating) ---
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  username: text("username").unique(),
  displayUsername: text("display_username"),
  rating: integer("rating").notNull().default(1200),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// --- Games: a pending private room is simply a game with status 'waiting' ---
export const game = pgTable(
  "game",
  {
    id: text("id").primaryKey(),
    status: text("status", { enum: ["waiting", "active", "finished", "cancelled"] }).notNull(),
    whiteId: text("white_id").references(() => user.id),
    blackId: text("black_id").references(() => user.id),
    creatorId: text("creator_id").references(() => user.id),
    code: text("code"), // 6-char invitation code, private rooms only
    expiresAt: timestamp("expires_at"),
    rated: boolean("rated").notNull().default(false),
    timeControl: text("time_control").notNull(),
    whiteMs: integer("white_ms").notNull().default(0), // remaining at lastMoveAt
    blackMs: integer("black_ms").notNull().default(0),
    lastMoveAt: timestamp("last_move_at").notNull().defaultNow(),
    drawOffer: text("draw_offer", { enum: ["white", "black"] }),
    result: text("result", { enum: ["1-0", "0-1", "1/2-1/2"] }),
    reason: text("reason"),
    whiteRating: integer("white_rating"), // ratings at game start
    blackRating: integer("black_rating"),
    whiteDelta: integer("white_delta"), // set once, when a rated game finishes
    blackDelta: integer("black_delta"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    endedAt: timestamp("ended_at"),
  },
  (t) => [
    uniqueIndex("game_code_open").on(t.code).where(sql`${t.status} = 'waiting'`),
    index("game_white").on(t.whiteId),
    index("game_black").on(t.blackId),
    index("game_status").on(t.status),
  ],
);

export const move = pgTable(
  "move",
  {
    gameId: text("game_id").notNull().references(() => game.id, { onDelete: "cascade" }),
    ply: integer("ply").notNull(), // 1-based
    san: text("san").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.ply] })],
);
