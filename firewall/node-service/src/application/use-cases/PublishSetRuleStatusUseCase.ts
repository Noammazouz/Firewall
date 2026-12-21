import { PublishSetRuleStatusPort } from '../ports/in/PublishSetRuleStatusPort';
import { CommandPublisherPort } from '../ports/out/CommandPublisherPort';
import { publishNewCommand, requireNonEmpty } from '../utils/commandHelpers';
import { CommandType } from '../../domain/enums/CommandType';

/**
 * PATCH /rules/status (Project 9, Task 3): publish one `set_rule_status` command. The ids were
 * range-checked at the HTTP boundary (plan ruling 6); "not found" is Python's asynchronous
 * outcome (migration analysis §5), not a Node 404.
 */
export class PublishSetRuleStatusUseCase implements PublishSetRuleStatusPort {
  constructor(private readonly publisher: CommandPublisherPort) {}

  async execute(ids: number[], active: boolean, userId: number): Promise<string> {
    const nonEmptyIds = requireNonEmpty(ids, 'ids must contain at least one ID');

    return publishNewCommand(this.publisher, operationId => ({
      operation_id: operationId,
      command_type: CommandType.SET_RULE_STATUS,
      payload: {
        ids: nonEmptyIds,
        active,
        user_id: userId,
      },
    }));
  }
}
