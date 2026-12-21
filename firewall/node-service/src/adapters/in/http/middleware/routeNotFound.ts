import { Request, Response, NextFunction } from 'express';
import { NotFoundError } from '../../../../domain/errors/NotFoundError';

/**
 * The app-level catch-all for a request no route matched (plan ruling 13, spec 27). Mounted after
 * every router and before `errorHandler`, so an unknown path or an unsupported method on a known
 * path is answered by `errorHandler`'s `NotFoundError` branch as JSON 404 - not Express's HTML page.
 *
 * The message is fixed text on purpose: the path and method are client input, and echoing them
 * into the response or the `warn` log line would be an XSS / log-injection shape.
 */

/** The stable error code returned for an unmatched route. */
export const ROUTE_NOT_FOUND_CODE = 'ROUTE_NOT_FOUND';

export const ROUTE_NOT_FOUND_MESSAGE = 'Route not found';

export function routeNotFound(_req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(ROUTE_NOT_FOUND_MESSAGE, ROUTE_NOT_FOUND_CODE));
}
