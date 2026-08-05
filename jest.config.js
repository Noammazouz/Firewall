module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/FireWall'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  collectCoverageFrom: [
    'FireWall/src/**/*.ts',
    '!FireWall/src/**/*.d.ts',
    '!FireWall/src/index.ts',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  verbose: true,
};
