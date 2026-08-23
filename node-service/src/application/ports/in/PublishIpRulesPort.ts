import { RuleMode } from '../../../domain/enums/RuleMode';

export interface PublishIpRulesPort {
  /** Validates, then publishes a create_rules command. Resolves to the generated operation_id. */
  execute(values: string[], mode: RuleMode, userId: number): Promise<string>;
}
