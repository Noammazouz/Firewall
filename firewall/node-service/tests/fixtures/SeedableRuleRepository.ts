import { InMemoryRuleRepository } from '../../src/adapters/out/persistence/InMemoryRuleRepository';
import { FirewallRule } from '../../src/domain/entities/FirewallRule';

/**
 * Test-only: the read-only InMemoryRuleRepository plus a way to put rules in it, so the
 * GET /rules tests can arrange state now that Node has no write path (Project 9, plan ruling 12).
 *
 * `seed` reproduces the removed `save`/`saveMany` exactly - a rule with `id: 0` gets the next
 * auto-incremented id starting at 1, any other id is kept - so the tests that used to call those
 * methods arrange identical data. It lives in tests/, never in src/, which is what keeps the
 * architecture guard (tests/unit/architecture/noRuleWrites.test.ts) honest.
 */
export class SeedableRuleRepository extends InMemoryRuleRepository {
  private nextId = 1;

  seed(rules: FirewallRule[]): FirewallRule[] {
    return rules.map(rule => {
      const stored = rule.id === 0 ? { ...rule, id: this.nextId++ } : rule;
      this.rules.set(stored.id, stored);
      return stored;
    });
  }
}
