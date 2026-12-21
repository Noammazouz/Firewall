/**
 * The fixed message thrown for every failed publish. Kept in its own module, free of
 * `amqplib`, so test doubles can import the exact text without loading the broker client.
 * Never replace it with the broker client's own error text: that can embed the connection
 * URL and its credentials.
 */
export const BROKER_PUBLISH_FAILED_MESSAGE = 'Unable to publish command to the message broker';

/**
 * The fixed message thrown when the broker confirmed a publish but returned it as unroutable
 * (`basic.return` on a `mandatory` publish): no queue is bound for its routing key, so the
 * command would be silently dropped. Plan ruling 8 - this is a 503, never a 202.
 */
export const BROKER_UNROUTABLE_MESSAGE = 'Command could not be routed to the message queue';
