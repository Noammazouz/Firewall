import type { Config } from 'jest';
import nextJest from 'next/jest.js';

/* `npm run test:system`: against the running dev stack and the real broker. Never part of `npm test`. */

const createJestConfig = nextJest({ dir: './' });

const config: Config = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/system/**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testTimeout: 60_000,
};

export default createJestConfig(config);
