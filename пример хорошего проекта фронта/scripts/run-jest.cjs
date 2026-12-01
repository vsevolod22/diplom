const { spawnSync } = require('node:child_process');

const forwardedArgs = process.argv.slice(2);
const normalizedArgs = forwardedArgs[0] === '--' ? forwardedArgs.slice(1) : forwardedArgs;
const jestBin = require.resolve('jest/bin/jest');

const result = spawnSync(process.execPath, [jestBin, '--config', 'jest.config.cjs', ...normalizedArgs], {
  stdio: 'inherit',
});

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);
