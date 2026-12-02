import { RuleMode } from '../../../domain/enums/RuleMode';

export interface PublishPortRulesPort {
  /** Validates, then publishes a create_rules command. Resolves to the generated operation_id. */
  execute(values: number[], mode: RuleMode, userId: number): Promise<string>;
}
