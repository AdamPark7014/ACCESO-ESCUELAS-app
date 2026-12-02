module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  // redact.spec.ts usa node:test + tsx; no lo corre Jest.
  testPathIgnorePatterns: ['/node_modules/', 'redact\\.spec\\.ts$'],
  transform: { '^.+\\.ts$': 'ts-jest' },
  testEnvironment: 'node',
  moduleNameMapper: {
    // Sin dist: Jest lee el TS del workspace (main apunta a dist/).
    '^@hik/client$': '<rootDir>/../../../packages/hct-client/src/index.ts',
    '^@escuela/dominio$': '<rootDir>/../../../packages/dominio/src/index.ts',
  },
};
