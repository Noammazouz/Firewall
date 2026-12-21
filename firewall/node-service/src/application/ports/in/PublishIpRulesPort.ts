import { RuleMode } from '../../../domain/enums/RuleMode';
import { RuleDirection } from '../../../domain/enums/RuleDirection';

export interface PublishIpRulesPort {
  /** Validates, then publishes a create_rules command. Resolves to the generated operation_id. */
  execute(
    values: string[],
    mode: RuleMode,
    userId: number,
    direction: RuleDirection
  ): Promise<string>;
}
