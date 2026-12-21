import { Request, Response, NextFunction } from 'express';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { NotFoundError } from '../../../../domain/errors/NotFoundError';
import { ServiceUnavailableError } from '../../../../domain/errors/ServiceUnavailableError';
import { Logger } from '../../../../main/Logger';
import { BODY_PARSER_ERROR_RESPONSES, isBodyParserError } from './bodyParserErrors';
import { CORS_ORIGIN_DENIED_MESSAGE, CorsOriginDeniedError } from './corsErrors';

const logger = Logger.getInstance();

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ValidationError) {
    logger.warn('Validation error', { code: err.code, message: err.message });
    res.status(400).json({
      status: 'error',
      code: err.code,
      message: err.message,
    });
    return;
  }

  if (err instanceof NotFoundError) {
    logger.warn('Not found error', { code: err.code, message: err.message });
    res.status(404).json({
      status: 'error',
      code: err.code,
      message: err.message,
    });
    return;
  }

  if (err instanceof ServiceUnavailableError) {
    logger.error('Service unavailable', { code: err.code, message: err.message });
    res.status(503).json({
      status: 'error',
      code: err.code,
      message: err.message,
    });
    return;
  }

  if (isBodyParserError(err)) {
    // A client mistake, not a server fault: warn, code only - no stack, no err.message
    // (it quotes the body), no body.
    const { code, message } = BODY_PARSER_ERROR_RESPONSES[err.type];
    logger.warn('Rejected request body', { code });
    res.status(err.status).json({
      status: 'error',
      code,
      message,
    });
    return;
  }

  if (err instanceof CorsOriginDeniedError) {
    // A client mistake, not a server fault: warn, code only - no origin, no stack, no
    // err.message. No Access-Control-Allow-Origin is set, so the browser still blocks the page.
    logger.warn('Rejected cross-origin request', { code: err.code });
    res.status(403).json({
      status: 'error',
      code: err.code,
      message: CORS_ORIGIN_DENIED_MESSAGE,
    });
    return;
  }

  logger.error('Unexpected error', { error: err.message, stack: err.stack });
  res.status(500).json({
    status: 'error',
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred',
  });
}
