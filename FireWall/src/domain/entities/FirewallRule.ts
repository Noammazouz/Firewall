import { RuleType } from '../enums/RuleType';
import { RuleMode } from '../enums/RuleMode';

export interface FirewallRule {
  id: number;
  type: RuleType;
  mode: RuleMode;
  value: string | number;
  active: boolean;
}
