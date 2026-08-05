import { AddRulesPort } from '../ports/in/AddRulesPort';
import { RuleRepositoryPort } from '../ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../domain/entities/FirewallRule';
import { RuleMode } from '../../domain/enums/RuleMode';
import { RuleType } from '../../domain/enums/RuleType';
import { Port } from '../../domain/value-objects/Port';

export class AddPortRulesUseCase implements AddRulesPort {
  constructor(private readonly repository: RuleRepositoryPort) {}

  async execute(values: number[], mode: RuleMode): Promise<FirewallRule[]> {
    const rules: FirewallRule[] = [];

    for (const value of values) {
      new Port(value);

      // Check for duplicate
      const existing = await this.repository.findDuplicate(RuleType.PORT, mode, value);
      if (existing) {
        continue; // Skip duplicate
      }

      const rule: FirewallRule = {
        id: this.repository.getNextId(),
        type: RuleType.PORT,
        mode,
        value,
        active: true,
      };

      rules.push(rule);
    }

    return await this.repository.saveMany(rules);
  }
}
