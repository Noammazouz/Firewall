import { Request, Response, NextFunction } from 'express';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { NotFoundError } from '../../../../domain/errors/NotFoundError';

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (err instanceof ValidationError) {
    res.status(400).json({
      status: 'error',
      code: err.code,
      message: err.message
    });
    return;
  }

  if (err instanceof NotFoundError) {
    res.status(404).json({
      status: 'error',
      code: err.code,
      message: err.message
    });
    return;
  }

  console.error('Unexpected error:', err);
  res.status(500).json({
    status: 'error',
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred'
  });
}
