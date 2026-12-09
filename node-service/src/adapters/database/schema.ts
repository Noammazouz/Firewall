// Alembic (python-rule-service/migrations/) owns the database schema. This file only
// describes the same tables for drizzle's query builder and must be kept in step by hand -
// nothing checks that it matches the migrations.
import {
  pgTable,
  serial,
  text,
  timestamp,
  pgEnum,
  boolean,
  integer,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { RuleDirection } from '../../domain/enums/RuleDirection';

//enums
export const usersRole = pgEnum('usersRoles', ['admin', 'user']);
export const rulesType = pgEnum('rules_type', ['ip', 'domain', 'port']);
export const rulesMode = pgEnum('rules_mode', ['blacklist', 'whitelist']);
// Read side only: Python's alembic migration 0003 creates this type and column (P8 ruling 2).
// Never generate or run a Drizzle migration for it.
export const rulesDirection = pgEnum('rules_direction', [
  RuleDirection.SRC,
  RuleDirection.DST,
  RuleDirection.ANY,
]);

//tables
export const usersTable = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  password: text('password').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  role: usersRole('usersRoles').notNull().default('user'),
});

export const rulesTable = pgTable(
  'rules',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => usersTable.id)
      .notNull(),
    type: rulesType('type').notNull(),
    mode: rulesMode('mode').notNull(),
    direction: rulesDirection('direction').notNull().default(RuleDirection.ANY),
    value: text('value').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
    expiresAt: timestamp('expires_at'),
  },
  table => [uniqueIndex('unique_user_id_type_value').on(table.userId, table.type, table.value)]
);
