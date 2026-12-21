import { PublishDomainRulesPort } from '../ports/in/PublishDomainRulesPort';
import { CommandPublisherPort } from '../ports/out/CommandPublisherPort';
import { publishNewCommand, requireNonEmpty } from '../utils/commandHelpers';
import { CommandType } from '../../domain/enums/CommandType';
import { RuleMode } from '../../domain/enums/RuleMode';
import { Domain } from '../../domain/value-objects/Domain';

/**
 * POST /domains (Project 9, Task 3): format-check every domain, then publish one
 * `create_rules` command of type `domain`. Python stores the rules (spec 21); Node never
 * writes them (plan ruling 12).
 */
export class PublishDomainRulesUseCase implements PublishDomainRulesPort {
  constructor(private readonly publisher: CommandPublisherPort) {}

  async execute(values: string[], mode: RuleMode, userId: number): Promise<string> {
    // Every value through the Domain value object BEFORE an id is generated or anything is
    // published: one bad domain anywhere rejects the whole request with 400 INVALID_DOMAIN.
    // The command carries the normalized form (trimmed, lower-cased) - the form Python stores
    // and contracts/value-object-cases.json lists as `normalized`.
    const normalized = values.map(value => new Domain(value).toString());

    const nonEmptyValues = requireNonEmpty(normalized, 'values must contain at least one domain');

    return publishNewCommand(this.publisher, operationId => ({
      operation_id: operationId,
      command_type: CommandType.CREATE_RULES,
      payload: {
        type: 'domain',
        mode,
        values: nonEmptyValues,
        user_id: userId,
      },
    }));
  }
}
