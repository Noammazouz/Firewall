/**
 * Recognises the errors `express.json()` (body-parser) raises for a request body it cannot
 * accept, so `errorHandler` can answer them as the client mistakes they are - 400 / 413 -
 * instead of letting them fall through to the generic 500 branch (plan ruling 12, spec 26).
 *
 * An Express concern, so it lives in the HTTP adapter; no domain error class is involved.
 *
 * The response message is always the fixed text below, never body-parser's own `message`:
 * that quotes the client's input (`Unexpected token j in JSON at position 12`, and newer Node
 * versions quote the surrounding text), which would echo untrusted input into the response
 * and the log.
 */

/** The two body-parser error `type` values this module answers. */
export enum BodyParserErrorType {
  ParseFailed = 'entity.parse.failed',
  TooLarge = 'entity.too.large',
}

/** The stable error codes returned to the client. */
export enum BodyParserErrorCode {
  InvalidJson = 'INVALID_JSON',
  PayloadTooLarge = 'PAYLOAD_TOO_LARGE',
}

export const INVALID_JSON_MESSAGE = 'Request body is not valid JSON';
export const PAYLOAD_TOO_LARGE_MESSAGE = 'Request body exceeds the maximum allowed size';

/** The shape of a body-parser error, as far as this module reads it: `type` and `status` only. */
export interface BodyParserError {
  type: BodyParserErrorType;
  status: number;
}

/** The client-facing code and fixed message for each recognised body-parser error type. */
export const BODY_PARSER_ERROR_RESPONSES: Readonly<
  Record<BodyParserErrorType, { code: BodyParserErrorCode; message: string }>
> = {
  [BodyParserErrorType.ParseFailed]: {
    code: BodyParserErrorCode.InvalidJson,
    message: INVALID_JSON_MESSAGE,
  },
  [BodyParserErrorType.TooLarge]: {
    code: BodyParserErrorCode.PayloadTooLarge,
    message: PAYLOAD_TOO_LARGE_MESSAGE,
  },
};

const KNOWN_TYPES: readonly string[] = Object.values(BodyParserErrorType);

/**
 * True when `err` is one of the body-parser errors above: an object whose `type` is a known
 * body-parser type and whose `status` is a number. Reads nothing else from the error.
 */
export function isBodyParserError(err: unknown): err is BodyParserError {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  if (!('type' in err) || !('status' in err)) {
    return false;
  }
  return (
    typeof err.type === 'string' && KNOWN_TYPES.includes(err.type) && typeof err.status === 'number'
  );
}
