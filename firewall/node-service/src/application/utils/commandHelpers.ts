import { randomUUID } from 'node:crypto';
import { CommandPublisherPort, NonEmptyList, RuleCommand } from '../ports/out/CommandPublisherPort';
import { ValidationError } from '../../domain/errors/ValidationError';

/*
 * The two steps every Publish…UseCase shares (FIREWALL_RULES "Code Duplication Assessment":
 * the same block in 3+ files is extracted). The per-type use cases stay separate - each owns its
 * own value checks and command shape - and only this mechanical tail is common. No Express, no
 * amqplib: the application layer talks to the broker only through CommandPublisherPort.
 */

/**
 * Narrows an array to a NonEmptyList, or throws a 400-class ValidationError with the caller's
 * fixed message. The HTTP schemas already reject an empty array, so this is the type-level
 * proof the command needs rather than a second validation the client can reach.
 */
export function requireNonEmpty<T>(items: readonly T[], emptyMessage: string): NonEmptyList<T> {
  const [first, ...rest] = items;
  if (first === undefined) {
    throw new ValidationError(emptyMessage, 'VALIDATION_ERROR');
  }
  return [first, ...rest];
}

/**
 * Generates the command's `operation_id`, builds the command around it, publishes it and
 * resolves to the id - only after the publisher has confirmed (it rejects otherwise, and that
 * rejection propagates unchanged so the error handler can answer 503).
 *
 * Callers validate every value BEFORE calling this: no id is generated and nothing is
 * published for a request that fails a format check.
 */
export async function publishNewCommand(
  publisher: CommandPublisherPort,
  buildCommand: (operationId: string) => RuleCommand
): Promise<string> {
  const operationId = randomUUID();
  await publisher.publish(buildCommand(operationId));
  return operationId;
}
