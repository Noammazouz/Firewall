import { z } from 'zod';

// Environment schema with Zod validation
const envSchema = z.object({
  ENV: z.enum(['dev', 'production']).default('dev'),
  PORT: z
    .string()
    .transform(val => parseInt(val, 10))
    .refine(val => val >= 1 && val <= 65535, {
      message: 'PORT must be between 1 and 65535',
    }),
  DATABASE_URI_DEV: z.string().url().optional().default('mongodb://localhost:27017/firewall-dev'),
  DATABASE_URI_PROD: z.string().url().optional().default('mongodb://localhost:27017/firewall-prod'),
  DATABASE_CONNECTION_INTERVAL: z.string().transform(val => parseInt(val, 10)).refine(val => val >= 1000 && val <= 10000, {
    message: 'DATABASE_CONNECTION_INTERVAL must be between 1000 and 10000 milliseconds',
  }),
  DATABASE_MAX_RETRIES: z.string().transform(val => parseInt(val, 10)).refine(val => val >= 1 && val <= 20, {
    message: 'DATABASE_MAX_RETRIES must be between 1 and 20',
  }),
});

// Parse and validate environment variables
function loadConfig(): {
  ENV: 'dev' | 'production';
  PORT: number;
  DATABASE_URI: string;
  IS_PRODUCTION: boolean;
  IS_DEVELOPMENT: boolean;
  DATABASE_CONNECTION_INTERVAL: number;
  DATABASE_MAX_RETRIES: number;
} {
  try {
    const parsed = envSchema.parse({
      ENV: process.env.ENV,
      PORT: process.env.PORT || '3000',
      DATABASE_URI_DEV: process.env.DATABASE_URI_DEV,
      DATABASE_URI_PROD: process.env.DATABASE_URI_PROD,
      DATABASE_CONNECTION_INTERVAL: process.env.DATABASE_CONNECTION_INTERVAL || '1000',
      DATABASE_MAX_RETRIES: process.env.DATABASE_MAX_RETRIES || '10',
    });

    // Select database URI based on environment
    const DATABASE_URI =
      parsed.ENV === 'production' ? parsed.DATABASE_URI_PROD : parsed.DATABASE_URI_DEV;

    return {
      ENV: parsed.ENV,
      PORT: parsed.PORT,
      DATABASE_URI: DATABASE_URI!,
      IS_PRODUCTION: parsed.ENV === 'production',
      IS_DEVELOPMENT: parsed.ENV === 'dev',
      DATABASE_CONNECTION_INTERVAL: parsed.DATABASE_CONNECTION_INTERVAL,
      DATABASE_MAX_RETRIES: parsed.DATABASE_MAX_RETRIES,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('❌ Environment variable validation failed:');
      error.issues.forEach((err: z.ZodIssue) => {
        console.error(`  - ${err.path.join('.')}: ${err.message}`);
      });
      console.error('\n💡 Please set the required environment variables and try again.');
      process.exit(1);
    }
    throw error;
  }
}

// Export validated config
export const config = loadConfig();

// Constants used across the application
export const CONSTANTS = {
  APP_NAME: 'Firewall API',
  API_PREFIX: '/api/firewall',
  HEALTH_ENDPOINT: '/health',
  LOG_DIR: 'logs',
  MAX_REQUEST_SIZE: '10mb',
  ALLOWED_ORIGINS: ['http://localhost:3000', 'http://localhost:3001'],
  RATE_LIMIT: {
    WINDOW_MS: 15 * 60 * 1000, // 15 minutes
    MAX_REQUESTS: 100, // Max requests per window per IP
  },
} as const;

// Rule-related constants
export const RULE_CONSTANTS = {
  MIN_PORT: 1,
  MAX_PORT: 65535,
  SUPPORTED_RULE_TYPES: ['ip', 'domain', 'port'] as const,
  SUPPORTED_MODES: ['blacklist', 'whitelist'] as const,
} as const;
