import { connect, ChannelModel, ConfirmChannel, Message } from 'amqplib';
import {
  CommandPublisherPort,
  RuleCommand,
} from '../../../application/ports/out/CommandPublisherPort';
import { CommandType } from '../../../domain/enums/CommandType';
import { ServiceUnavailableError } from '../../../domain/errors/ServiceUnavailableError';
import { Logger } from '../../../main/Logger';
import { CONSTANTS } from '../../../main/env';
import { BROKER_PUBLISH_FAILED_MESSAGE, BROKER_UNROUTABLE_MESSAGE } from './brokerErrorMessages';

const logger = Logger.getInstance();

/**
 * Maps a command type to the routing key it is published under (plan ruling 7). Supplied by
 * the composition root from configuration; the key is never built from request input.
 */
export type RoutingKeyResolver = (commandType: CommandType) => string;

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
  // `messageId`s (= operation_ids) the broker handed back with `basic.return`. Written by the
  // channel's `return` listener, read and cleared by the publish() that owns the id - so an
  // entry lives only while its own publish is awaiting confirmation, and the set cannot grow.
  private readonly returnedMessageIds = new Set<string>();

  constructor(
    private readonly url: string,
    private readonly urlRedacted: string,
    private readonly exchange: string,
    private readonly routingKeyFor: RoutingKeyResolver
  ) {}

  async connect(): Promise<void> {
    this.closed = false;
    await this.ensureChannel();
  }

  async publish(command: RuleCommand): Promise<void> {
    // One attempt per request: if there is no open channel this tries to connect once and a
    // failure is a 503. No loop, no timer, no delay.
    const channel = await this.ensureChannel();
    const routingKey = this.routingKeyFor(command.command_type);
    const operationId = command.operation_id;

    try {
      const content = Buffer.from(JSON.stringify(command));
      channel.publish(this.exchange, routingKey, content, {
        persistent: true,
        contentType: 'application/json',
        // Plan ruling 8: ask the broker to hand the message back (basic.return) instead of
        // silently dropping it when no queue is bound for this routing key - e.g. a missing
        // binding or one removed by CloudAMQP's idle expiry. `messageId` is how the return is
        // matched to THIS publish (see the `return` listener in registerListeners).
        mandatory: true,
        messageId: operationId,
      });
      // channel.publish's boolean return is local flow control, not delivery -
      // waitForConfirms is what "wait for broker confirmation" means (Task 2), and it
      // rejects on a negative confirm.
      await channel.waitForConfirms();
    } catch {
      this.returnedMessageIds.delete(operationId);
      logger.error('Failed to publish command to the message broker', {
        broker: this.urlRedacted,
        operationId,
      });
      throw new ServiceUnavailableError(BROKER_PUBLISH_FAILED_MESSAGE);
    }

    // An unroutable mandatory message is still CONFIRMED (basic.ack) - the broker has dealt
    // with it - but RabbitMQ sends its basic.return BEFORE that basic.ack: "For unroutable
    // messages, the broker will issue a confirm once the exchange verifies a message won't
    // route to any queue (returns an empty list of queues). If the message is also published
    // as mandatory, the basic.return is sent to the client before basic.ack."
    // (https://www.rabbitmq.com/docs/confirms#when-publishes-are-confirmed). So once
    // waitForConfirms() has resolved, a return for this publish has already been recorded.
    //
    // Correlated by messageId, never by "the last publish": waitForConfirms() waits for EVERY
    // outstanding confirm on the shared channel, so another request's return may arrive while
    // this one waits. delete() both checks and clears this publish's entry.
    if (this.returnedMessageIds.delete(operationId)) {
      logger.warn('Command was not routed to any queue', {
        broker: this.urlRedacted,
        operationId,
        commandType: command.command_type,
        routingKey,
      });
      throw new ServiceUnavailableError(BROKER_UNROUTABLE_MESSAGE);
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
    // Once per channel, here where the channel is created - not per publish, which would add
    // a listener per request. Records the returned message's id for publish() to find.
    channel.on('return', (message: Message) => this.recordReturned(message));
  }

  /**
   * Remembers an unroutable message's `messageId`. Only the id is read: the message body
   * carries client values and is never logged here. A return without a `messageId` cannot be
   * matched to a request - every message this class publishes carries one - so it is reported
   * rather than silently dropped.
   */
  private recordReturned(message: Message): void {
    const messageId: unknown = message.properties.messageId;
    if (typeof messageId === 'string' && messageId.length > 0) {
      this.returnedMessageIds.add(messageId);
      return;
    }
    logger.warn('Unroutable message returned without a messageId', { broker: this.urlRedacted });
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
