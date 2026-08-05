import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';

interface RuleModeGroup {
  blacklist: FirewallRule[];
  whitelist: FirewallRule[];
}

export interface GetRulesPort {
  execute(type?: RuleType): Promise<Record<string, RuleModeGroup>>;
}
