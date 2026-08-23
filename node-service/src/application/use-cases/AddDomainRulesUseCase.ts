import { AddRulesPort } from '../ports/in/AddRulesPort';
import { RuleRepositoryPort } from '../ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../domain/entities/FirewallRule';
import { RuleMode } from '../../domain/enums/RuleMode';
import { RuleType } from '../../domain/enums/RuleType';
import { Domain } from '../../domain/value-objects/Domain';

export class AddDomainRulesUseCase implements AddRulesPort {
  constructor(private readonly repository: RuleRepositoryPort) {}

  async execute(values: string[], mode: RuleMode, userId: number): Promise<FirewallRule[]> {
    const rules: FirewallRule[] = [];
    const processedValues = new Set<string>();

    for (const value of values) {
      const domain = new Domain(value);
      const normalizedValue = domain.toString();

      // Check for duplicate in current batch
      if (processedValues.has(normalizedValue)) {
        continue; // Skip duplicate within the same request
      }

      // Check for duplicate in repository
      const existing = await this.repository.findDuplicate(
        RuleType.DOMAIN,
        normalizedValue,
        userId
      );
      if (existing) {
        continue; // Skip duplicate already in storage
      }

      const rule: FirewallRule = {
        id: 0, // Postgres will auto-generate this
        type: RuleType.DOMAIN,
        userId: userId,
        expiresAt: null,
        mode: mode,
        value: normalizedValue,
        active: true,
      };

      rules.push(rule);
      processedValues.add(normalizedValue);
    }

    return await this.repository.saveMany(rules);
  }
}
