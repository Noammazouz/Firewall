import { randomUUID } from 'node:crypto';
import { PublishIpRulesPort } from '../ports/in/PublishIpRulesPort';
import { CommandPublisherPort, CreateRulesCommand } from '../ports/out/CommandPublisherPort';
import { RuleMode } from '../../domain/enums/RuleMode';
import { IPv4Address } from '../../domain/value-objects/IPv4Address';
import { ValidationError } from '../../domain/errors/ValidationError';

export class PublishIpRulesUseCase implements PublishIpRulesPort {
  constructor(private readonly publisher: CommandPublisherPort) {}

  async execute(values: string[], mode: RuleMode, userId: number): Promise<string> {
    // Validate every value before generating an id or publishing anything (ruling 3):
    // a malformed value anywhere in the array must leave the publisher untouched.
    for (const value of values) {
      new IPv4Address(value);
    }

    const [firstValue, ...restValues] = values;
    if (firstValue === undefined) {
      throw new ValidationError('values must contain at least one IP address', 'VALIDATION_ERROR');
    }

    const operationId = randomUUID();

    const command: CreateRulesCommand = {
      operation_id: operationId,
      command_type: 'create_rules',
      payload: {
        type: 'ip',
        mode,
        values: [firstValue, ...restValues],
        user_id: userId,
      },
    };

    await this.publisher.publish(command);

    return operationId;
  }
}
