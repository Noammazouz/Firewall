import { RuleType } from '../enums/RuleType';
import { RuleMode } from '../enums/RuleMode';
import { RuleDirection } from '../enums/RuleDirection';

export interface FirewallRule {
  id: number;
  userId: number;
  expiresAt: Date | null;
  type: RuleType;
  mode: RuleMode;
  direction: RuleDirection;
  value: string | number;
  active: boolean;
}
