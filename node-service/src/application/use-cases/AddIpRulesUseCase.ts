import { AddRulesPort } from '../ports/in/AddRulesPort';
import { RuleRepositoryPort } from '../ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../domain/entities/FirewallRule';
import { RuleMode } from '../../domain/enums/RuleMode';
import { RuleType } from '../../domain/enums/RuleType';
import { IPv4Address } from '../../domain/value-objects/IPv4Address';

export class AddIpRulesUseCase implements AddRulesPort {
  constructor(private readonly repository: RuleRepositoryPort) {}

  async execute(values: string[], mode: RuleMode, userId: number): Promise<FirewallRule[]> {
    const rules: FirewallRule[] = [];
    const processedValues = new Set<string>();

    for (const value of values) {
      new IPv4Address(value);

      // Check for duplicate in current batch
      if (processedValues.has(value)) {
        continue; // Skip duplicate within the same request
      }

      // Check for duplicate in repository
      const existing = await this.repository.findDuplicate(RuleType.IP, value, userId);
      if (existing) {
        continue; // Skip duplicate already in storage
      }

      const rule: FirewallRule = {
        id: 0, // Postgres will auto-generate this
        type: RuleType.IP,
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
