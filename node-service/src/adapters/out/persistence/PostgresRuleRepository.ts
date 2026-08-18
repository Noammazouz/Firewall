import { RuleRepositoryPort } from '../../../application/ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';
import { RuleMode } from '../../../domain/enums/RuleMode';
import { NotFoundError } from '../../../domain/errors/NotFoundError';
import { ConflictError } from '../../../domain/errors/ConflictError';
import { Database } from '../../database/db';
import { rulesTable } from '../../database/schema';
import { eq, and , inArray } from 'drizzle-orm';
import { PostgresError } from 'postgres';

const FOREIGN_KEY_VIOLATION = '23503';
const UNIQUE_VIOLATION = '23505';

export class PostgresRuleRepository implements RuleRepositoryPort {
    async  save(rule: FirewallRule): Promise<FirewallRule> {
        try {
            const [inserted] = await Database.getInstance().insert(rulesTable)
            .values({
                userId: rule.userId,
                type: rule.type,
                mode: rule.mode,
                value: String(rule.value),
                active: rule.active,
                expiresAt: rule.expiresAt,
            }).returning();
            return this.toDomain(inserted);
        } catch (error) {
            throw this.translateError(error, rule.userId);
        }
    };

    async  saveMany(rules: FirewallRule[]): Promise<FirewallRule[]> {
        if (rules.length === 0) {
            return [];
        }
        try {
            const rows = await Database.getInstance().insert(rulesTable)
            .values(rules.map(rule => ({
                userId: rule.userId,
                type: rule.type,
                mode: rule.mode,
                value: String(rule.value),
                active: rule.active,
                expiresAt: rule.expiresAt,
            })))
            .returning();
            return rows.map(row => this.toDomain(row));
        } catch (error) {
            throw this.translateError(error, rules[0]?.userId);
        }
    };

    async  findById(id: number, userId: number): Promise<FirewallRule | null> {
        const [row] = await Database.getInstance().select()
        .from(rulesTable)
        .where(and(
            eq(rulesTable.id, id),
        eq(rulesTable.userId, userId)
        ))
        .limit(1);
        return row ? this.toDomain(row) : null;
    };

    async  findAll(userId: number): Promise<FirewallRule[]> {
        const rows = await Database.getInstance().select()
        .from(rulesTable)
        .where(eq(rulesTable.userId, userId));
        return rows.map(row => this.toDomain(row));
    };

    async  findByType(type: RuleType, userId: number): Promise<FirewallRule[]> {
        const rows = await Database.getInstance().select()
        .from(rulesTable)
        .where(and(
            eq(rulesTable.type, type),
            eq(rulesTable.userId, userId)
        ));
        return rows.map(row => this.toDomain(row));
    };

    async  findDuplicate(type: RuleType, value: string | number, userId: number): Promise<FirewallRule | null> {
        const [row] = await Database.getInstance().select()
        .from(rulesTable)
        .where(and(
            eq(rulesTable.type, type),
            eq(rulesTable.value, String(value)),
            eq(rulesTable.userId, userId)
        ))
        .limit(1);
        return row ? this.toDomain(row) : null;
    };

    async  deleteById(id: number, userId: number): Promise<FirewallRule | null> {
        const [deleted] = await Database.getInstance().delete(rulesTable)
        .where(and(
            eq(rulesTable.id, id),
            eq(rulesTable.userId, userId)
        ))
        .returning();
        return deleted ? this.toDomain(deleted) : null;
    };

    async  deleteMany(ids: number[], userId: number): Promise<FirewallRule[]> {
        const rows = await Database.getInstance().delete(rulesTable)
        .where(and(
            inArray(rulesTable.id, ids),
            eq(rulesTable.userId, userId)
        ))
        .returning();
        return rows.map(row => this.toDomain(row));
    };

    async  updateStatus(id: number, active: boolean, userId: number): Promise<FirewallRule | null> {
        const [updated] = await Database.getInstance().update(rulesTable)
        .set({ active })
        .where(and(
            eq(rulesTable.id, id),
            eq(rulesTable.userId, userId)
        ))
        .returning();
        return updated ? this.toDomain(updated) : null;
    };

    async  updateManyStatuses(ids: number[], active: boolean, userId: number): Promise<FirewallRule[]> {
        const rows = await Database.getInstance().update(rulesTable)
        .set({ active })
        .where(and(
            inArray(rulesTable.id, ids),
            eq(rulesTable.userId, userId)
        ))
        .returning();
        return rows.map(row => this.toDomain(row));
    };

    getNextId() : number { throw new Error('getNextId not supported - Postgres auto-generates IDs'); }

    private translateError(error: unknown, userId?: number): Error {
        const pgError = this.findPostgresError(error);
        if (pgError?.code === FOREIGN_KEY_VIOLATION) {
            return new NotFoundError(`User not found: ${userId}`, 'USER_NOT_FOUND');
        }
        if (pgError?.code === UNIQUE_VIOLATION) {
            return new ConflictError(
                'A rule with this type and value already exists for this user.',
                'DUPLICATE_RULE'
            );
        }
        return error instanceof Error ? error : new Error(String(error));
    }

    private findPostgresError(error: unknown): PostgresError | undefined {
        if (error instanceof PostgresError) {
            return error;
        }
        if (error instanceof Error && error.cause instanceof PostgresError) {
            return error.cause;
        }
        return undefined;
    }

    private toDomain(dbRow: any): FirewallRule {
        return {
          id: dbRow.id,
          userId: dbRow.userId,
          type: dbRow.type,
          mode: dbRow.mode,
          value: dbRow.type === 'port' ? Number(dbRow.value) : dbRow.value,
          active: dbRow.active,
          expiresAt: dbRow.expiresAt,
        };
      }
}