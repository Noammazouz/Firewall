import { Request, Response } from 'express';
import { HealthCheckPort } from '../../../application/ports/in/HealthCheckPort';

export function createHealthController(healthCheck: HealthCheckPort) {
  return (_req: Request, res: Response): void => {
    const result = healthCheck.execute();
    res.status(200).json(result);
  };
}
