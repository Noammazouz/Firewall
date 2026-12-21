import { RuleRepositoryPort } from '../../../application/ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';

/**
 * In-memory read side of the rules, the stand-in for PostgresRuleRepository in tests and in a
 * database-free run. Like the port, it has no write method (plan ruling 12): Node does not write
 * firewall configuration. Tests fill it through tests/fixtures/SeedableRuleRepository.ts, which
 * lives outside src/ so production code has no way to write a rule.
 */
export class InMemoryRuleRepository implements RuleRepositoryPort {
  protected readonly rules: Map<number, FirewallRule> = new Map();

  async findAll(userId: number): Promise<FirewallRule[]> {
    return Array.from(this.rules.values()).filter(rule => rule.userId === userId);
  }

  async findByType(type: RuleType, userId: number): Promise<FirewallRule[]> {
    return Array.from(this.rules.values()).filter(
      rule => rule.type === type && rule.userId === userId
    );
  }
}
