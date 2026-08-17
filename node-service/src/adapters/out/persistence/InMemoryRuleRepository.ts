import { RuleRepositoryPort } from '../../../application/ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../../domain/entities/FirewallRule';
import { RuleType } from '../../../domain/enums/RuleType';
import { RuleMode } from '../../../domain/enums/RuleMode';

export class InMemoryRuleRepository implements RuleRepositoryPort {
  private rules: Map<number, FirewallRule> = new Map();
  private currentId: number = 1;

  async save(rule: FirewallRule): Promise<FirewallRule> {
    // Auto-generate ID if not set (for compatibility with Postgres-style usage)
    const savedRule = rule.id === 0 ? { ...rule, id: this.currentId++ } : rule;
    this.rules.set(savedRule.id, savedRule);
    return savedRule;
  }

  async saveMany(rules: FirewallRule[]): Promise<FirewallRule[]> {
    const savedRules: FirewallRule[] = [];
    for (const rule of rules) {
      // Auto-generate ID if not set (for compatibility with Postgres-style usage)
      const savedRule = rule.id === 0 ? { ...rule, id: this.currentId++ } : rule;
      this.rules.set(savedRule.id, savedRule);
      savedRules.push(savedRule);
    }
    return savedRules;
  }

  async findById(id: number, userId: number): Promise<FirewallRule | null> {
    const rule = this.rules.get(id);
    // Filter by userId for per-user isolation
    return (rule && rule.userId === userId) ? rule : null;
  }

  async findAll(userId: number): Promise<FirewallRule[]> {
    return Array.from(this.rules.values()).filter(rule => rule.userId === userId);
  }

  async findByType(type: RuleType, userId: number): Promise<FirewallRule[]> {
    return Array.from(this.rules.values())
      .filter(rule => rule.type === type && rule.userId === userId);
  }

  async findDuplicate(
    type: RuleType,
    value: string | number,
    userId: number
  ): Promise<FirewallRule | null> {
    const normalizedValue = typeof value === 'string' ? value.toLowerCase() : value;

    for (const rule of this.rules.values()) {
      if (rule.userId !== userId) continue; // Skip other users' rules
      
      const ruleValue = typeof rule.value === 'string' ? rule.value.toLowerCase() : rule.value;

      // Match on userId, type, and value (not mode, as per new uniqueness constraint)
      if (rule.type === type && ruleValue === normalizedValue) {
        return rule;
      }
    }

    return null;
  }

  async deleteById(id: number, userId: number): Promise<FirewallRule | null> {
    const rule = this.rules.get(id);
    // Only delete if it belongs to this user
    if (rule && rule.userId === userId) {
      this.rules.delete(id);
      return rule;
    }
    return null;
  }

  async deleteMany(ids: number[], userId: number): Promise<FirewallRule[]> {
    const deleted: FirewallRule[] = [];
    for (const id of ids) {
      const rule = await this.deleteById(id, userId);
      if (rule) {
        deleted.push(rule);
      }
    }
    return deleted;
  }

  async updateStatus(id: number, active: boolean, userId: number): Promise<FirewallRule | null> {
    const rule = this.rules.get(id);
    // Only update if it belongs to this user
    if (rule && rule.userId === userId) {
      const updated = { ...rule, active };
      this.rules.set(id, updated);
      return updated;
    }
    return null;
  }

  async updateManyStatuses(ids: number[], active: boolean, userId: number): Promise<FirewallRule[]> {
    const updated: FirewallRule[] = [];
    for (const id of ids) {
      const rule = await this.updateStatus(id, active, userId);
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
