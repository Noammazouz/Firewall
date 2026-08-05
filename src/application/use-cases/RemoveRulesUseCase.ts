import { RemoveRulesPort } from '../ports/in/RemoveRulesPort';
import { RuleRepositoryPort } from '../ports/out/RuleRepositoryPort';
import { FirewallRule } from '../../domain/entities/FirewallRule';

export class RemoveRulesUseCase implements RemoveRulesPort {
  constructor(private readonly repository: RuleRepositoryPort) {}

  async execute(ids: number[]): Promise<FirewallRule[]> {
    return await this.repository.deleteMany(ids);
  }
}
