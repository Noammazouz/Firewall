import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';

export interface GetRulesPort {
  execute(type?: RuleType): Promise<Record<string, any>>;
}
