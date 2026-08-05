import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';
import { RuleMode } from '../../../domain/enums/RuleMode';

export interface RuleRepositoryPort {
  save(rule: FirewallRule): Promise<FirewallRule>;
  saveMany(rules: FirewallRule[]): Promise<FirewallRule[]>;
  findById(id: number): Promise<FirewallRule | null>;
  findAll(): Promise<FirewallRule[]>;
  findByType(type: RuleType): Promise<FirewallRule[]>;
  findDuplicate(
    type: RuleType,
    mode: RuleMode,
    value: string | number
  ): Promise<FirewallRule | null>;
  deleteById(id: number): Promise<FirewallRule | null>;
  deleteMany(ids: number[]): Promise<FirewallRule[]>;
  updateStatus(id: number, active: boolean): Promise<FirewallRule | null>;
  updateManyStatuses(ids: number[], active: boolean): Promise<FirewallRule[]>;
  getNextId(): number;
}
