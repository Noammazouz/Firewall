import { PublishDeleteRulesPort } from '../ports/in/PublishDeleteRulesPort';
import { CommandPublisherPort } from '../ports/out/CommandPublisherPort';
import { publishNewCommand, requireNonEmpty } from '../utils/commandHelpers';
import { CommandType } from '../../domain/enums/CommandType';

/**
 * DELETE /rules (Project 9, Task 3): publish one `delete_rules` command. The ids were
 * range-checked at the HTTP boundary (1..2 147 483 647, plan ruling 6). Whether they exist or
 * belong to the user is Python's question, answered asynchronously (migration analysis §4) -
 * Node no longer answers 404/207 for it.
 */
export class PublishDeleteRulesUseCase implements PublishDeleteRulesPort {
  constructor(private readonly publisher: CommandPublisherPort) {}

  async execute(ids: number[], userId: number): Promise<string> {
    const nonEmptyIds = requireNonEmpty(ids, 'ids must contain at least one ID');

    return publishNewCommand(this.publisher, operationId => ({
      operation_id: operationId,
      command_type: CommandType.DELETE_RULES,
      payload: {
        ids: nonEmptyIds,
        user_id: userId,
      },
    }));
  }
}
