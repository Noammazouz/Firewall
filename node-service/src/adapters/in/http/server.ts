import express, { Express, Request, Router } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { requestLogger } from './middleware/requestLogger';
import { errorHandler } from './middleware/errorHandler';
import { routeNotFound } from './middleware/routeNotFound';
import { CorsOriginDeniedError } from './middleware/corsErrors';
import { CONSTANTS } from '../../../main/env';

/** HTTP methods that only read: they count against the read limit; every other method is a write. */
const READ_METHODS: readonly string[] = ['GET', 'HEAD'];

/** The 429 body, defined once and used by both limiters. */
const RATE_LIMIT_BODY = {
  status: 'error',
  code: 'RATE_LIMIT_EXCEEDED',
  message: 'Too many requests from this IP, please try again later.',
} as const;

function isReadRequest(req: Request): boolean {
  return READ_METHODS.includes(req.method);
}

export function createServer(firewallRoutes: Router): Express {
  const app = express();

  // CORS configuration
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps or curl)
        if (!origin) {
          callback(null, true);
          return;
        }

        // Check if origin is in allowed list
        if ((CONSTANTS.ALLOWED_ORIGINS as readonly string[]).includes(origin)) {
          callback(null, true);
        } else {
          callback(new CorsOriginDeniedError());
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // Rate limiting: two limiters, each its own limiter instance and therefore its own
  // in-memory counter - never share a store. A GET/HEAD counts only against the read limit, every
  // other method (POST, PATCH, DELETE, unknown methods) only against the write limit. /health and
  // unknown GET routes are reads, so they count against the read limit. Exception: cors() above
  // answers every OPTIONS with 204 before either limiter, so OPTIONS counts against neither.
  const writeLimiter = rateLimit({
    windowMs: CONSTANTS.RATE_LIMIT.WRITE.WINDOW_MS,
    max: CONSTANTS.RATE_LIMIT.WRITE.MAX_REQUESTS,
    skip: isReadRequest,
    message: RATE_LIMIT_BODY,
    standardHeaders: true, // Return rate limit info in `RateLimit-*` headers
    legacyHeaders: false, // Disable `X-RateLimit-*` headers
  });
  const readLimiter = rateLimit({
    windowMs: CONSTANTS.RATE_LIMIT.READ.WINDOW_MS,
    max: CONSTANTS.RATE_LIMIT.READ.MAX_REQUESTS,
    skip: (req: Request): boolean => !isReadRequest(req),
    message: RATE_LIMIT_BODY,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use(express.json());
  app.use(requestLogger);
  app.use(writeLimiter);
  app.use(readLimiter);

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/firewall', firewallRoutes);

  // Catch-all: any request no route above matched -> JSON 404 via errorHandler (spec 27).
  app.use(routeNotFound);

  app.use(errorHandler);

  return app;
}
