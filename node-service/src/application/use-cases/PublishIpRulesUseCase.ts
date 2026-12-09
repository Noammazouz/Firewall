import { PublishIpRulesPort } from '../ports/in/PublishIpRulesPort';
import { CommandPublisherPort } from '../ports/out/CommandPublisherPort';
import { publishNewCommand, requireNonEmpty } from '../utils/commandHelpers';
import { CommandType } from '../../domain/enums/CommandType';
import { RuleMode } from '../../domain/enums/RuleMode';
import { RuleDirection } from '../../domain/enums/RuleDirection';
import { IPv4Address } from '../../domain/value-objects/IPv4Address';

export class PublishIpRulesUseCase implements PublishIpRulesPort {
  constructor(private readonly publisher: CommandPublisherPort) {}

  async execute(
    values: string[],
    mode: RuleMode,
    userId: number,
    direction: RuleDirection
  ): Promise<string> {
    // Validate every value before generating an id or publishing anything (ruling 3):
    // a malformed value anywhere in the array must leave the publisher untouched.
    for (const value of values) {
      new IPv4Address(value);
    }

    const nonEmptyValues = requireNonEmpty(values, 'values must contain at least one IP address');

    return publishNewCommand(this.publisher, operationId => ({
      operation_id: operationId,
      command_type: CommandType.CREATE_RULES,
      payload: {
        type: 'ip',
        mode,
        direction,
        values: nonEmptyValues,
        user_id: userId,
      },
    }));
  }
}
