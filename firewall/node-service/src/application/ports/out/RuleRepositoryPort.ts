import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';

/**
 * READS ONLY (Project 9, plan rulings 12 and 18). Node no longer writes firewall configuration:
 * every create, delete and status change is a command published to the queue, and Python is the
 * only writer of `rules`. Node keeps exactly the reads `GetRulesUseCase` (GET /rules) uses.
 *
 * Do not add a write method back - tests/unit/architecture/noRuleWrites.test.ts fails on a
 * `rulesTable` insert/update/delete anywhere in src/ and on any removed write method name.
 */
export interface RuleRepositoryPort {
  findAll(userId: number): Promise<FirewallRule[]>;
  findByType(type: RuleType, userId: number): Promise<FirewallRule[]>;
}
