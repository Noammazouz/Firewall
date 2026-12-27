import type { Config } from 'jest';
import nextJest from 'next/jest.js';

const createJestConfig = nextJest({ dir: './' });

const config: Config = {
  // Server code is the default. A component test asks for a browser with `@jest-environment jsdom`.
  testEnvironment: 'node',
  // Not `tests/system/`: it writes real rules (`npm run test:system`).
  testMatch: ['<rootDir>/tests/unit/**/*.test.{ts,tsx}'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^next/cache$': '<rootDir>/tests/helpers/nextCache.ts',
  },
  collectCoverageFrom: ['src/**/*.{ts,tsx,mjs}', '!src/**/*.d.ts'],
  coverageThreshold: { global: { statements: 100 } },
};

export default createJestConfig(config);
