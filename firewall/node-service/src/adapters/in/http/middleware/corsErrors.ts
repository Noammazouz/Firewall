/**
 * The error the CORS origin callback (`server.ts`) raises for a request whose `Origin` is not in
 * `CONSTANTS.ALLOWED_ORIGINS`, so `errorHandler` can answer it as the client mistake it is - 403
 * `CORS_ORIGIN_DENIED`, logged at `warn` - instead of letting it fall through to the generic 500
 * branch (Question Q16, ruled (A); spec 35a).
 *
 * CORS is an HTTP concern, so this lives in the HTTP adapter beside `bodyParserErrors.ts`, not in
 * `domain/errors/`.
 *
 * The constructor takes no argument on purpose: the rejected origin is client input and must
 * never be stored in the error, its message, the response or a log.
 */

/** The stable error code returned to the client. */
export const CORS_ORIGIN_DENIED_CODE = 'CORS_ORIGIN_DENIED';

/** The fixed client-facing message - never derived from the request. */
export const CORS_ORIGIN_DENIED_MESSAGE = 'Cross-origin request not allowed';

export class CorsOriginDeniedError extends Error {
  public readonly code: string = CORS_ORIGIN_DENIED_CODE;

  constructor() {
    super(CORS_ORIGIN_DENIED_MESSAGE);
    this.name = 'CorsOriginDeniedError';
    Object.setPrototypeOf(this, CorsOriginDeniedError.prototype);
  }
}
