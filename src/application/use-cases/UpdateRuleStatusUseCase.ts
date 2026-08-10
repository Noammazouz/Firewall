import { UpdateRuleStatusPort } from '../ports/in/UpdateRuleStatusPort';
import { RuleRepositoryPort } from '../ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../domain/entities/FirewallRule';

export class UpdateRuleStatusUseCase implements UpdateRuleStatusPort {
  constructor(private readonly repository: RuleRepositoryPort) {}

  async execute(ids: number[], active: boolean, userId: number): Promise<FirewallRule[]> {
    return await this.repository.updateManyStatuses(ids, active, userId);
  }
}
