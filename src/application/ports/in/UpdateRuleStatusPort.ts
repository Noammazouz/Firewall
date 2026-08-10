import { FirewallRule } from '../../../domain/entities/FirewallRule';

export interface UpdateRuleStatusPort {
  execute(ids: number[], active: boolean, userId: number): Promise<FirewallRule[]>;
}
