module.exports = {
  testEnvironment: 'node',
  moduleNameMapper: {
    '@control-surface/shared': '<rootDir>/../../packages/shared/src/index.ts',
  },
  testMatch: ['**/tests/**/*.test.ts', '**/src/**/*.spec.ts', '**/scripts/**/*.spec.ts'],
  // NestJS 12 ships ES modules. Keep the agent's CommonJS tests and mocks working.
  transformIgnorePatterns: ['[/\\\\]node_modules[/\\\\](?!@nestjs[/\\\\])'],
  transform: {
    '^.+\\.js$': ['@swc/jest', { module: { type: 'commonjs' } }],
    '^.+\\.tsx?$': ['ts-jest', {
      tsconfig: 'tsconfig.test.json',
    }],
  },
};
