import { PublishPortRulesPort } from '../ports/in/PublishPortRulesPort';
import { CommandPublisherPort } from '../ports/out/CommandPublisherPort';
import { publishNewCommand, requireNonEmpty } from '../utils/commandHelpers';
import { CommandType } from '../../domain/enums/CommandType';
import { RuleMode } from '../../domain/enums/RuleMode';
import { Port } from '../../domain/value-objects/Port';

/**
 * POST /ports (Project 9, Task 3): format-check every port, then publish one `create_rules`
 * command of type `port` with integer values (Python's model is strict `int`).
 */
export class PublishPortRulesUseCase implements PublishPortRulesPort {
  constructor(private readonly publisher: CommandPublisherPort) {}

  async execute(values: number[], mode: RuleMode, userId: number): Promise<string> {
    // Every value through the Port value object before an id is generated or anything is
    // published (the same all-or-nothing rule as IPs and domains).
    const ports = values.map(value => new Port(value).toNumber());

    const nonEmptyValues = requireNonEmpty(ports, 'values must contain at least one port');

    return publishNewCommand(this.publisher, operationId => ({
      operation_id: operationId,
      command_type: CommandType.CREATE_RULES,
      payload: {
        type: 'port',
        mode,
        values: nonEmptyValues,
        user_id: userId,
      },
    }));
  }
}
