module.exports = {
  roots: ['<rootDir>/tests'],
  testEnvironment: 'node',
  testMatch: ['**/*.test.ts', '**/*.test.cjs'],
  moduleNameMapper: {
    '^@/app/(.*)$': '<rootDir>/src/app/$1',
    '^@/pages/(.*)$': '<rootDir>/src/pages/$1',
    '^@/features/(.*)$': '<rootDir>/src/features/$1',
    '^@/assets/(.*)$': '<rootDir>/src/shared/assets/$1',
    '^@/shared/(.*)$': '<rootDir>/src/shared/$1',
    '^@/hooks/(.*)$': '<rootDir>/src/shared/hooks/$1',
    '^@/ui/(.*)$': '<rootDir>/src/shared/ui/$1',
  },
  transform: {
    '^.+\\.(ts|tsx)$': '<rootDir>/tests/jest/ts-jest-transformer.cjs',
  },
};
