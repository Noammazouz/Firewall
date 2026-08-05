import { RuleRepositoryPort } from '../../../application/ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';
import { RuleMode } from '../../../domain/enums/RuleMode';

export class InMemoryRuleRepository implements RuleRepositoryPort {
  private rules: Map<number, FirewallRule> = new Map();
  private currentId: number = 1;

  async save(rule: FirewallRule): Promise<FirewallRule> {
    this.rules.set(rule.id, rule);
    return rule;
  }

  async saveMany(rules: FirewallRule[]): Promise<FirewallRule[]> {
    for (const rule of rules) {
      this.rules.set(rule.id, rule);
    }
    return rules;
  }

  async findById(id: number): Promise<FirewallRule | null> {
    return this.rules.get(id) || null;
  }

  async findAll(): Promise<FirewallRule[]> {
    return Array.from(this.rules.values());
  }

  async findByType(type: RuleType): Promise<FirewallRule[]> {
    return Array.from(this.rules.values()).filter(rule => rule.type === type);
  }

  async findDuplicate(
    type: RuleType,
    mode: RuleMode,
    value: string | number
  ): Promise<FirewallRule | null> {
    const normalizedValue = typeof value === 'string' ? value.toLowerCase() : value;

    for (const rule of this.rules.values()) {
      const ruleValue = typeof rule.value === 'string' ? rule.value.toLowerCase() : rule.value;

      if (rule.type === type && rule.mode === mode && ruleValue === normalizedValue) {
        return rule;
      }
    }

    return null;
  }

  async deleteById(id: number): Promise<FirewallRule | null> {
    const rule = this.rules.get(id);
    if (rule) {
      this.rules.delete(id);
      return rule;
    }
    return null;
  }

  async deleteMany(ids: number[]): Promise<FirewallRule[]> {
    const deleted: FirewallRule[] = [];
    for (const id of ids) {
      const rule = await this.deleteById(id);
      if (rule) {
        deleted.push(rule);
      }
    }
    return deleted;
  }

  async updateStatus(id: number, active: boolean): Promise<FirewallRule | null> {
    const rule = this.rules.get(id);
    if (rule) {
      const updated = { ...rule, active };
      this.rules.set(id, updated);
      return updated;
    }
    return null;
  }

  async updateManyStatuses(ids: number[], active: boolean): Promise<FirewallRule[]> {
    const updated: FirewallRule[] = [];
    for (const id of ids) {
      const rule = await this.updateStatus(id, active);
      if (rule) {
        updated.push(rule);
      }
    }
    return updated;
  }

  getNextId(): number {
    return this.currentId++;
  }
}
