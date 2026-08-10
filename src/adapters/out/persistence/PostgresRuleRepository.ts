import { RuleRepositoryPort } from '../../../application/ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';
import { RuleMode } from '../../../domain/enums/RuleMode';
import { db } from '../../database/db';
import { rulesTable } from '../../database/schema';
import { eq, and , inArray } from 'drizzle-orm';

export class PostgresRuleRepository implements RuleRepositoryPort {
    async  save(rule: FirewallRule): Promise<FirewallRule> {
        const [inserted] = await db.insert(rulesTable)
        .values({
            userId: rule.userId,
            type: rule.type,
            mode: rule.mode,
            value: String(rule.value),
            active: rule.active,
            expiresAt: rule.expiresAt,
        }).returning();
        return this.toDomain(inserted);
    };

    async  saveMany(rules: FirewallRule[]): Promise<FirewallRule[]> {
        const rows = await db.insert(rulesTable)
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
    };

    async  findById(id: number, userId: number): Promise<FirewallRule | null> {
        const [row] = await db.select()
        .from(rulesTable)
        .where(and(
            eq(rulesTable.id, id),
        eq(rulesTable.userId, userId)
        ))
        .limit(1);
        return row ? this.toDomain(row) : null;
    };

    async  findAll(userId: number): Promise<FirewallRule[]> {
        const rows = await db.select()
        .from(rulesTable)
        .where(eq(rulesTable.userId, userId));
        return rows.map(row => this.toDomain(row));
    };

    async  findByType(type: RuleType, userId: number): Promise<FirewallRule[]> {
        const rows = await db.select()
        .from(rulesTable)
        .where(and(
            eq(rulesTable.type, type),
            eq(rulesTable.userId, userId)
        ));
        return rows.map(row => this.toDomain(row));
    };

    async  findDuplicate(type: RuleType, value: string | number, userId: number): Promise<FirewallRule | null> {
        const [row] = await db.select()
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
        const [deleted] = await db.delete(rulesTable)
        .where(and(
            eq(rulesTable.id, id),
            eq(rulesTable.userId, userId)
        ))
        .returning();
        return deleted ? this.toDomain(deleted) : null;
    };

    async  deleteMany(ids: number[], userId: number): Promise<FirewallRule[]> {
        const rows = await db.delete(rulesTable)
        .where(and(
            inArray(rulesTable.id, ids),
            eq(rulesTable.userId, userId)
        ))
        .returning();
        return rows.map(row => this.toDomain(row));
    };

    async  updateStatus(id: number, active: boolean, userId: number): Promise<FirewallRule | null> {
        const [updated] = await db.update(rulesTable)
        .set({ active })
        .where(and(
            eq(rulesTable.id, id),
            eq(rulesTable.userId, userId)
        ))
        .returning();
        return updated ? this.toDomain(updated) : null;
    };

    async  updateManyStatuses(ids: number[], active: boolean, userId: number): Promise<FirewallRule[]> {
        const rows = await db.update(rulesTable)
        .set({ active })
        .where(and(
            inArray(rulesTable.id, ids),
            eq(rulesTable.userId, userId)
        ))
        .returning();
        return rows.map(row => this.toDomain(row));
    };

    getNextId() : number { throw new Error('getNextId not supported - Postgres auto-generates IDs'); }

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