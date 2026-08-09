import { pgTable, serial, text, timestamp, pgEnum } from "drizzle-orm/pg-core";

export const usersRole = pgEnum("usersRoles", ["admin", "user"]);
export const usersTable = pgTable("users", {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    password: text("password").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    role: usersRole("usersRoles").notNull().default("user"),
});