import { Response } from 'express';

/** HTTP 202 Accepted: the command is queued, not yet applied. */
const HTTP_ACCEPTED = 202;

/**
 * The one success response of every write route (plan rulings 12 and 13): the command was
 * published, confirmed by the broker and routed to the queue - NOT yet applied. Python applies
 * it asynchronously; semantic failures (unknown ids, a missing user) are its processing
 * outcomes, logged with this `operation_id`, never a synchronous HTTP error.
 */
export function sendAcceptedResponse(res: Response, operationId: string): void {
  res.status(HTTP_ACCEPTED).json({
    status: 'accepted',
    operation_id: operationId,
  });
}
