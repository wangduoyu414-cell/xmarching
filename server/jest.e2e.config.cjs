module.exports = {
  preset: 'ts-jest',
  modulePathIgnorePatterns: ['<rootDir>/.local/', '<rootDir>/dist/'],
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/*e2e.spec.ts'],
  setupFilesAfterEnv: ['<rootDir>/test/reset-loopback-quota.ts'],
  testTimeout: 30000,
  clearMocks: true,
};
