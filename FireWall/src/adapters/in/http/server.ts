import express, { Express, Router } from 'express';
import { requestLogger } from './middleware/requestLogger';
import { errorHandler } from './middleware/errorHandler';

export function createServer(firewallRoutes: Router): Express {
  const app = express();

  app.use(express.json());
  app.use(requestLogger);

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/firewall', firewallRoutes);

  app.use(errorHandler);

  return app;
}
