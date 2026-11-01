import { RabbitMqCommandPublisher } from '../adapters/out/messaging/RabbitMqCommandPublisher';
import { Logger } from './Logger';

const logger = Logger.getInstance();

/** The broker settings the publisher is built from - the getters on `config` that throw when unset. */
export interface BrokerConfig {
  readonly CLOUDAMQP_URL: string;
  readonly CLOUDAMQP_URL_REDACTED: string;
  readonly RABBITMQ_EXCHANGE: string;
  readonly RABBITMQ_ROUTING_KEY: string;
}

export type BrokerStartupOutcome = 'connected' | 'degraded';

/**
 * Builds the publisher from configuration. Missing or malformed broker settings throw from
 * the `config` getters right here, BEFORE any connection attempt - and this function is
 * deliberately not called inside the degraded-start `try`, so a misconfiguration still
 * fails fast instead of being mistaken for "the broker is down".
 */
export function createCommandPublisher(brokerConfig: BrokerConfig): RabbitMqCommandPublisher {
  return new RabbitMqCommandPublisher(
    brokerConfig.CLOUDAMQP_URL,
    brokerConfig.CLOUDAMQP_URL_REDACTED,
    brokerConfig.RABBITMQ_EXCHANGE,
    brokerConfig.RABBITMQ_ROUTING_KEY
  );
}

/**
 * Tries the first broker connection and, if it fails, lets the service start anyway.
 *
 * Why: the brief's failure test is "use an unavailable RabbitMQ configuration and verify
 * the API returns 503 instead of 202". If an unreachable broker killed the process at
 * startup the API would never answer at all. A later `publish()` retries the connection
 * lazily (one attempt per request), so a broker that comes back is picked up without a
 * restart.
 *
 * Only the adapter's fixed-message ServiceUnavailableError is involved here; the error
 * object is never logged.
 */
export async function connectOrStartDegraded(
  publisher: { connect(): Promise<void> },
  brokerRedacted: string
): Promise<BrokerStartupOutcome> {
  try {
    await publisher.connect();
    return 'connected';
  } catch {
    logger.warn('Message broker unavailable at startup - starting degraded', {
      broker: brokerRedacted,
    });
    return 'degraded';
  }
}
