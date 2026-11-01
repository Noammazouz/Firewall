import { connect, ChannelModel, ConfirmChannel } from 'amqplib';
import {
  CommandPublisherPort,
  CreateRulesCommand,
} from '../../../application/ports/out/CommandPublisherPort';
import { ServiceUnavailableError } from '../../../domain/errors/ServiceUnavailableError';
import { Logger } from '../../../main/Logger';
import { CONSTANTS } from '../../../main/env';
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
  // The in-flight connection attempt, shared by every caller that arrives while it runs
  // (single-flight). Cleared when it settles, success or failure.
  private connectAttempt: Promise<ConfirmChannel> | null = null;
  // Set by our own close(): the close events it causes are not reported as a lost
  // connection, and publish() no longer reconnects - a service that is shutting down must
  // not open a fresh connection it would then leak. An explicit connect() clears it.
  private closed = false;

  constructor(
    private readonly url: string,
    private readonly urlRedacted: string,
    private readonly exchange: string,
    private readonly routingKey: string
  ) {}

  async connect(): Promise<void> {
    this.closed = false;
    await this.ensureChannel();
  }

  async publish(command: CreateRulesCommand): Promise<void> {
    // One attempt per request: if there is no open channel this tries to connect once and a
    // failure is a 503. No loop, no timer, no delay.
    const channel = await this.ensureChannel();

    try {
      const content = Buffer.from(JSON.stringify(command));
      channel.publish(this.exchange, this.routingKey, content, {
        persistent: true,
        contentType: 'application/json',
      });
      // channel.publish's boolean return is local flow control, not delivery -
      // waitForConfirms is what "wait for broker confirmation" means (Task 2), and it
      // rejects on a negative confirm.
      await channel.waitForConfirms();
    } catch {
      logger.error('Failed to publish command to the message broker', {
        broker: this.urlRedacted,
        operationId: command.operation_id,
      });
      throw new ServiceUnavailableError(BROKER_PUBLISH_FAILED_MESSAGE);
    }
  }

  /**
   * Returns the open channel, or starts ONE connection attempt and shares it with every
   * caller that arrives meanwhile. The stored promise is cleared when it settles, so the
   * next request after a failure makes a fresh attempt - lazy reconnection driven by
   * traffic, not by a timer.
   */
  private ensureChannel(): Promise<ConfirmChannel> {
    if (this.channel) {
      return Promise.resolve(this.channel);
    }
    if (this.closed) {
      return Promise.reject(new ServiceUnavailableError('Message broker channel is not open'));
    }
    if (!this.connectAttempt) {
      this.connectAttempt = this.openChannel().finally(() => {
        this.connectAttempt = null;
      });
    }
    return this.connectAttempt;
  }

  private async openChannel(): Promise<ConfirmChannel> {
    // Kept outside the `try` so the `catch` can close what this attempt opened: a failure
    // after connect() succeeded would otherwise leak an open AMQP connection per request.
    let opened: ChannelModel | null = null;
    try {
      // Deliberately NOT amqplib's `recovery` option: that is exponential backoff with
      // jitter and a retry cap - the "retry backoff infrastructure" the brief forbids in
      // this phase. Reconnection here is one lazy attempt per publish().
      const connection = await connect(this.url, {
        timeout: CONSTANTS.BROKER_CONNECT_TIMEOUT_MS,
      });
      opened = connection;
      this.connection = connection;
      const channel = await connection.createConfirmChannel();
      this.channel = channel;
      this.registerListeners(connection, channel);
      await channel.assertExchange(this.exchange, 'direct', { durable: true });
      if (this.closed) {
        // close() ran while this attempt was in flight: it found nothing (or only part) to
        // close, so this connection is ours to release - never hand it out after shutdown.
        throw new ServiceUnavailableError('Message broker channel is not open');
      }
      return channel;
    } catch {
      this.connection = null;
      this.channel = null;
      if (opened) {
        await this.closeQuietly(opened);
      }
      logger.error('Failed to connect to the message broker', { broker: this.urlRedacted });
      throw new ServiceUnavailableError('Unable to connect to the message broker');
    }
  }

  /** Closes a connection whose error is of no use to anyone; the error is not logged. */
  private async closeQuietly(connection: ChannelModel): Promise<void> {
    try {
      await connection.close();
    } catch {
      // Already closed, or the broker is gone: either way there is nothing left to release.
    }
  }

  /**
   * Both objects emit `error` and `close`. An `error` event with no listener is thrown by
   * EventEmitter and would take the process down, so the listeners are not optional. They
   * only drop the handles and log; the next publish() reconnects.
   *
   * Each handler checks the handle is still the one it was registered for: a late event
   * from a connection we already replaced must not null the new one.
   */
  private registerListeners(connection: ChannelModel, channel: ConfirmChannel): void {
    const onConnectionLost =
      (event: 'error' | 'close') =>
      (reason?: unknown): void => {
        if (this.connection !== connection) {
          return;
        }
        this.connection = null;
        this.channel = null;
        this.reportLost('connection', event, reason);
      };
    const onChannelLost =
      (event: 'error' | 'close') =>
      (reason?: unknown): void => {
        if (this.channel !== channel) {
          return;
        }
        this.channel = null;
        this.reportLost('channel', event, reason);
        this.releaseConnection(connection);
      };

    connection.on('error', onConnectionLost('error'));
    connection.on('close', onConnectionLost('close'));
    channel.on('error', onChannelLost('error'));
    channel.on('close', onChannelLost('close'));
  }

  /**
   * A lost channel leaves its connection open but unusable for us: forget it and close it in
   * the background, so the next publish() opens a fresh pair instead of leaking this one.
   */
  private releaseConnection(connection: ChannelModel): void {
    if (this.connection === connection) {
      this.connection = null;
    }
    connection.close().catch(() => {
      logger.warn('Failed to close a stale message broker connection', {
        broker: this.urlRedacted,
      });
    });
  }

  /**
   * Logs which handle was lost and the error's class name at most - never `error.message`,
   * which amqplib can build from the connection URL.
   */
  private reportLost(handle: 'connection' | 'channel', event: string, reason: unknown): void {
    if (this.closed) {
      return;
    }
    logger.warn('Message broker connection lost', {
      broker: this.urlRedacted,
      handle,
      event,
      errorType: reason instanceof Error ? reason.constructor.name : undefined,
    });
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
    this.closed = true;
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
