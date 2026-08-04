import express, { Express } from 'express';
import { HealthCheckPort } from '../../../application/ports/in/HealthCheckPort';
import { createHealthController } from './healthController';

export function createServer(healthCheck: HealthCheckPort): Express {
  const app = express();

  app.use(express.json());
  app.get('/health', createHealthController(healthCheck));

  return app;
}
