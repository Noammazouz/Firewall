import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleMode } from '../../../domain/enums/RuleMode';

export interface AddRulesPort {
  execute(values: string[] | number[], mode: RuleMode, userId: number): Promise<FirewallRule[]>;
}
