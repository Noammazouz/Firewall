import {
  CommandPublisherPort,
  CreateRulesCommand,
} from '../../src/application/ports/out/CommandPublisherPort';
import { ServiceUnavailableError } from '../../src/domain/errors/ServiceUnavailableError';
import { BROKER_PUBLISH_FAILED_MESSAGE } from '../../src/adapters/out/messaging/brokerErrorMessages';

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
  /**
   * Every command handed to `publish`, in order, exactly as received. These are publish
   * ATTEMPTS: a command is recorded even when `shouldFail` then rejects it, so a length of
   * zero means validation stopped the request before the publisher was ever called.
   */
  public readonly calls: CreateRulesCommand[] = [];

  /** When true, `publish` rejects the way the real adapter does when the broker is down. */
  public shouldFail = false;

  async publish(command: CreateRulesCommand): Promise<void> {
    this.calls.push(command);

    if (this.shouldFail) {
      throw new ServiceUnavailableError(BROKER_PUBLISH_FAILED_MESSAGE);
    }
  }
}
