import { AddRulesPort } from '../ports/in/AddRulesPort';
import { RuleRepositoryPort } from '../ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../domain/entities/FirewallRule';
import { RuleMode } from '../../domain/enums/RuleMode';
import { RuleType } from '../../domain/enums/RuleType';
import { Domain } from '../../domain/value-objects/Domain';

export class AddDomainRulesUseCase implements AddRulesPort {
  constructor(private readonly repository: RuleRepositoryPort) {}

  async execute(values: string[], mode: RuleMode): Promise<FirewallRule[]> {
    const rules: FirewallRule[] = [];

    for (const value of values) {
      new Domain(value);

      const rule: FirewallRule = {
        id: this.repository.getNextId(),
        type: RuleType.DOMAIN,
        mode,
        value,
        active: true
      };

      rules.push(rule);
    }

    return await this.repository.saveMany(rules);
  }
}
