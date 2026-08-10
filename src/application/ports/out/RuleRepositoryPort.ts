import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';
import { RuleMode } from '../../../domain/enums/RuleMode';

export interface RuleRepositoryPort {
  save(rule: FirewallRule): Promise<FirewallRule>;
  saveMany(rules: FirewallRule[]): Promise<FirewallRule[]>;
  findById(id: number, userId: number): Promise<FirewallRule | null>;
  findAll(userId: number): Promise<FirewallRule[]>;
  findByType(type: RuleType, userId: number): Promise<FirewallRule[]>;
  findDuplicate(
    type: RuleType,
    mode: RuleMode,
    value: string | number,
    userId: number
  ): Promise<FirewallRule | null>;
  deleteById(id: number, userId: number): Promise<FirewallRule | null>;
  deleteMany(ids: number[], userId: number): Promise<FirewallRule[]>;
  updateStatus(id: number, active: boolean, userId: number): Promise<FirewallRule | null>;
  updateManyStatuses(ids: number[], active: boolean, userId: number): Promise<FirewallRule[]>;
  getNextId(): number;
}
