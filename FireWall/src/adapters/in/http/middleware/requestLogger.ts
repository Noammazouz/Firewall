import { Request, Response, NextFunction } from 'express';
import logger from '../../../out/logging/logger';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  logger.info(`${req.method} ${req.path}`, {
    method: req.method,
    path: req.path,
    ip: req.ip,
  });
  next();
}
