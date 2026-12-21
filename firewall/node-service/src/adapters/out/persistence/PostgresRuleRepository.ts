import { RuleRepositoryPort } from '../../../application/ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';
import { RuleMode } from '../../../domain/enums/RuleMode';
import { Database } from '../../database/db';
import { rulesTable } from '../../database/schema';
import { eq, and } from 'drizzle-orm';

/**
 * The read side of `rules` (plan ruling 18: Node may keep reading firewall state from
 * PostgreSQL). It has no write method by design - Python is the only writer (ruling 12).
 */
export class PostgresRuleRepository implements RuleRepositoryPort {
  async findAll(userId: number): Promise<FirewallRule[]> {
    const rows = await Database.getInstance()
      .select()
      .from(rulesTable)
      .where(eq(rulesTable.userId, userId));
    return rows.map(row => this.toDomain(row));
  }

  async findByType(type: RuleType, userId: number): Promise<FirewallRule[]> {
    const rows = await Database.getInstance()
      .select()
      .from(rulesTable)
      .where(and(eq(rulesTable.type, type), eq(rulesTable.userId, userId)));
    return rows.map(row => this.toDomain(row));
  }

  private toDomain(dbRow: typeof rulesTable.$inferSelect): FirewallRule {
    return {
      id: dbRow.id,
      userId: dbRow.userId,
      // The pgEnum columns are plain string unions; the domain enums have the same values.
      type: dbRow.type as RuleType,
      mode: dbRow.mode as RuleMode,
      direction: dbRow.direction,
      value: dbRow.type === 'port' ? Number(dbRow.value) : dbRow.value,
      active: dbRow.active,
      expiresAt: dbRow.expiresAt,
    };
  }
}
