/**
 * The fixed message thrown for every failed publish. Kept in its own module, free of
 * `amqplib`, so test doubles can import the exact text without loading the broker client.
 * Never replace it with the broker client's own error text: that can embed the connection
 * URL and its credentials.
 */
export const BROKER_PUBLISH_FAILED_MESSAGE = 'Unable to publish command to the message broker';
