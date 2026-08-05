import { FirewallRule } from '../../../domain/entities/FirewallRule';

export interface UpdateRuleStatusPort {
  execute(ids: number[], active: boolean): Promise<FirewallRule[]>;
}
