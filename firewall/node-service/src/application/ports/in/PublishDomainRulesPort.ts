import { RuleMode } from '../../../domain/enums/RuleMode';

export interface PublishDomainRulesPort {
  /** Validates and normalizes, then publishes a create_rules command. Resolves to the operation_id. */
  execute(values: string[], mode: RuleMode, userId: number): Promise<string>;
}
