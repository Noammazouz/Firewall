import { connect, ChannelModel, ConfirmChannel } from 'amqplib';
import {
  CommandPublisherPort,
  CreateRulesCommand,
} from '../../../application/ports/out/CommandPublisherPort';
import { ServiceUnavailableError } from '../../../domain/errors/ServiceUnavailableError';
import { Logger } from '../../../main/Logger';
import { BROKER_PUBLISH_FAILED_MESSAGE } from './brokerErrorMessages';

const logger = Logger.getInstance();

/**
 * The only file in this service permitted to import `amqplib`. One connection and one
 * confirm channel, created once at `connect()` and reused for every `publish()` - Task 2:
 * "do not open a new RabbitMQ connection for every HTTP request."
 *
 * `amqplib`'s own error text is never forwarded to a log line or thrown message: it can
 * embed the connection URL, credentials included. Only the pre-redacted URL supplied by
 * the caller is ever logged.
 */
export class RabbitMqCommandPublisher implements CommandPublisherPort {
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;

  constructor(
    private readonly url: string,
    private readonly urlRedacted: string,
    private readonly exchange: string,
    private readonly routingKey: string
  ) {}

  async connect(): Promise<void> {
    try {
      this.connection = await connect(this.url);
      this.channel = await this.connection.createConfirmChannel();
      await this.channel.assertExchange(this.exchange, 'direct', { durable: true });
    } catch {
      this.connection = null;
      this.channel = null;
      logger.error('Failed to connect to the message broker', { broker: this.urlRedacted });
      throw new ServiceUnavailableError('Unable to connect to the message broker');
    }
  }

  async publish(command: CreateRulesCommand): Promise<void> {
    if (!this.channel) {
      throw new ServiceUnavailableError('Message broker channel is not open');
    }

    try {
      const content = Buffer.from(JSON.stringify(command));
      this.channel.publish(this.exchange, this.routingKey, content, {
        persistent: true,
        contentType: 'application/json',
      });
      // channel.publish's boolean return is local flow control, not delivery -
      // waitForConfirms is what "wait for broker confirmation" means (Task 2), and it
      // rejects on a negative confirm.
      await this.channel.waitForConfirms();
    } catch {
      logger.error('Failed to publish command to the message broker', {
        broker: this.urlRedacted,
        operationId: command.operation_id,
      });
      throw new ServiceUnavailableError(BROKER_PUBLISH_FAILED_MESSAGE);
    }
  }

  /**
   * Closes the channel then the connection, in that order. Safe to call when never
   * connected, and safe to call twice.
   *
   * The bindingless `catch` matters as much here as in connect() and publish(): amqplib's
   * error object can embed the connection URL, credentials and all. Letting it propagate
   * would leave every caller responsible for remembering not to log it - and the caller
   * in main/index.ts previously discarded it entirely, which was safe only by accident.
   * Converting it here makes the leak structurally impossible rather than a rule someone
   * has to re-remember at each call site.
   */
  async close(): Promise<void> {
    try {
      if (this.channel) {
        await this.channel.close();
      }
      if (this.connection) {
        await this.connection.close();
      }
    } catch {
      throw new ServiceUnavailableError('Unable to close the message broker connection');
    } finally {
      // In `finally` so a failed close still clears the handles: a half-closed channel
      // must not be reused by a later publish, which would fail in a far more confusing
      // place than here.
      this.channel = null;
      this.connection = null;
    }
  }
}
