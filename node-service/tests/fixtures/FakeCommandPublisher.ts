import {
  CommandPublisherPort,
  CreateRulesCommand,
} from '../../src/application/ports/out/CommandPublisherPort';
import { ServiceUnavailableError } from '../../src/domain/errors/ServiceUnavailableError';

/**
 * The fixed message the real adapter throws for every broker failure. Mirrored here so a
 * test that provokes a failure sees what production would produce: a generic sentence, never
 * the broker client's own error text (which can embed the connection URL and its credentials).
 */
export const BROKER_UNAVAILABLE_MESSAGE = 'Unable to publish command to the message broker';

/**
 * A recording test double for `CommandPublisherPort`. No network, no broker client library, no
 * broker - this is what lets the Node suite run with no broker URL configured at all
 * (brief Task 5, bullet 4).
 *
 * It RECORDS rather than merely swallowing, because "no message is published" is a claim
 * about absence: a do-nothing double passes it whether or not the production code is right,
 * even if the publisher was never wired in at all. Asserting on `calls` is what turns the
 * negative tests into real evidence - but only alongside a positive control that sees
 * exactly one command on the happy path, otherwise "zero recorded" is consistent with broken
 * wiring.
 *
 * Mirrors `FakeRuleRepository.received_batches` in the Python suite: assert what the code
 * CONSTRUCTED, not just what came back.
 */
export class FakeCommandPublisher implements CommandPublisherPort {
  /** Every command handed to `publish`, in order, exactly as received. */
  public readonly calls: CreateRulesCommand[] = [];

  /** When true, `publish` rejects the way the real adapter does when the broker is down. */
  public shouldFail = false;

  async publish(command: CreateRulesCommand): Promise<void> {
    // Recorded before the failure check: the command WAS handed to the publisher, and a test
    // for the 503 path needs to see that validation passed and a publish was attempted.
    this.calls.push(command);

    if (this.shouldFail) {
      throw new ServiceUnavailableError(BROKER_UNAVAILABLE_MESSAGE);
    }
  }
}
