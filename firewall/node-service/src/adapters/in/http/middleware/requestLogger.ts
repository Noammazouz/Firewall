import { Request, Response, NextFunction } from 'express';
import { Logger } from '../../../../main/Logger';

const logger = Logger.getInstance();

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  logger.info(`${req.method} ${req.path}`, {
    method: req.method,
    path: req.path,
    ip: req.ip,
  });
  next();
}
