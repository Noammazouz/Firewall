import { GetRulesPort } from '../ports/in/GetRulesPort';
import { RuleRepositoryPort } from '../ports/out/RuleRepositoryPort';
import { RuleType } from '../../domain/enums/RuleType';
import { RuleMode } from '../../domain/enums/RuleMode';
import { FirewallRule } from '../../domain/entities/FirewallRule';

export class GetRulesUseCase implements GetRulesPort {
  constructor(private readonly repository: RuleRepositoryPort) {}

  async execute(
    userId: number,
    type?: RuleType
  ): Promise<Record<string, { blacklist: FirewallRule[]; whitelist: FirewallRule[] }>> {
    let rules: FirewallRule[];

    if (type) {
      rules = await this.repository.findByType(type, userId);
      return this.formatRulesByType(rules, type);
    }

    rules = await this.repository.findAll(userId);
    return this.formatAllRules(rules);
  }

  private formatRulesByType(
    rules: FirewallRule[],
    type: RuleType
  ): Record<string, { blacklist: FirewallRule[]; whitelist: FirewallRule[] }> {
    const grouped = this.groupByMode(rules);
    return { [type]: grouped };
  }

  private formatAllRules(
    rules: FirewallRule[]
  ): Record<string, { blacklist: FirewallRule[]; whitelist: FirewallRule[] }> {
    const ips = rules.filter(r => r.type === RuleType.IP);
    const domains = rules.filter(r => r.type === RuleType.DOMAIN);
    const ports = rules.filter(r => r.type === RuleType.PORT);

    return {
      ips: this.groupByMode(ips),
      domains: this.groupByMode(domains),
      ports: this.groupByMode(ports),
    };
  }

  private groupByMode(rules: FirewallRule[]): {
    blacklist: FirewallRule[];
    whitelist: FirewallRule[];
  } {
    const blacklist = rules.filter(r => r.mode === RuleMode.BLACKLIST);
    const whitelist = rules.filter(r => r.mode === RuleMode.WHITELIST);

    return {
      blacklist,
      whitelist,
    };
  }
}
