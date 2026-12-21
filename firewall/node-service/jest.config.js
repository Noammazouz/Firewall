module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests', '<rootDir>/src'],
  testMatch: ['**/tests/**/*.test.ts'],
  // tests/system/ needs the live stack (spec 35): run it with `npm run test:system`, never in `npm test`.
  testPathIgnorePatterns: ['/node_modules/', '/tests/system/'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts', '!src/main/index.ts'],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  coverageThreshold: { global: { statements: 100 } },
  moduleFileExtensions: ['ts', 'js', 'json'],
  // verbose:true prints a line per individual test AND keeps redrawing a "RUNS" block for
  // every in-flight suite. In any terminal that does not handle the cursor repositioning -
  // a piped run, CI, PowerShell - that block is reprinted literally, hundreds of times,
  // and the pass/fail counts that actually matter end up buried. One line per suite is
  // the readable default; use `npx jest --verbose` when you want the per-test detail.
  verbose: false,
};
