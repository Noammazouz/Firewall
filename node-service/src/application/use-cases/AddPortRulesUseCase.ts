import { AddRulesPort } from '../ports/in/AddRulesPort';
import { RuleRepositoryPort } from '../ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../domain/entities/FirewallRule';
import { RuleMode } from '../../domain/enums/RuleMode';
import { RuleType } from '../../domain/enums/RuleType';
import { Port } from '../../domain/value-objects/Port';

export class AddPortRulesUseCase implements AddRulesPort {
  constructor(private readonly repository: RuleRepositoryPort) {}

  async execute(values: number[], mode: RuleMode, userId: number): Promise<FirewallRule[]> {
    const rules: FirewallRule[] = [];
    const processedValues = new Set<number>();

    for (const value of values) {
      new Port(value);

      // Check for duplicate in current batch
      if (processedValues.has(value)) {
        continue; // Skip duplicate within the same request
      }

      // Check for duplicate in repository
      const existing = await this.repository.findDuplicate(RuleType.PORT, value, userId);
      if (existing) {
        continue; // Skip duplicate already in storage
      }

      const rule: FirewallRule = {
        id: 0, // Postgres will auto-generate this
        type: RuleType.PORT,
        mode,
        value,
        active: true,
        userId: userId,
        expiresAt: null,
      };

      rules.push(rule);
      processedValues.add(value);
    }

    return await this.repository.saveMany(rules);
  }
}
