import { FirewallRule } from '../../../domain/entities/FirewallRule';

export interface RemoveRulesPort {
  execute(ids: number[], userId: number): Promise<FirewallRule[]>;
}
