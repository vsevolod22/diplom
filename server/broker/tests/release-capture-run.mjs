import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(new URL('../../api/package.json', import.meta.url));
const cwd = fileURLToPath(new URL('../../api/', import.meta.url));
const evidence = fileURLToPath(new URL('../../../test-results/release-20261114-broker/', import.meta.url));
const suite = fileURLToPath(new URL('./release-capture-chain.test.mts', import.meta.url));
const mode = process.argv[2] ?? 'qualification';
const commands = {
  qualification: [require.resolve('tsx/cli'), '--tsconfig', `${cwd}tsconfig.json`, '--test', suite],
  regression: [
    require.resolve('tsx/cli'),
    '--tsconfig',
    `${cwd}tsconfig.json`,
    '--test',
    ...[
      'core',
      'engine',
      'ingress',
      'json',
      'policy',
      'races',
      'transport',
      'release-final-20261114-sol-broker',
    ].map((name) => fileURLToPath(new URL(`./${name}.test.ts`, import.meta.url))),
  ],
  typecheck: [
    require.resolve('typescript/bin/tsc'),
    '--noEmit',
    '--target',
    'ES2023',
    '--module',
    'NodeNext',
    '--moduleResolution',
    'NodeNext',
    '--strict',
    '--esModuleInterop',
    '--skipLibCheck',
    '--experimentalDecorators',
    '--emitDecoratorMetadata',
    '--types',
    'node',
    '--typeRoots',
    `${cwd}node_modules/@types`,
    suite,
  ],
  'broker-typecheck': [
    require.resolve('typescript/bin/tsc'),
    '--project',
    fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
    '--noEmit',
    '--typeRoots',
    `${cwd}node_modules/@types`,
  ],
  'api-chain-regression': [
    require.resolve('tsx/cli'),
    '--tsconfig',
    `${cwd}tsconfig.json`,
    '--test',
    `${cwd}src/runtime/release-final-20261114-sol-broker-chain.test.ts`,
  ],
  'default-start': [require.resolve('tsx/cli'), fileURLToPath(new URL('../src/main.ts', import.meta.url))],
};

if (!(mode in commands)) {
  throw new Error('unknown_release_capture_mode');
}

const args = commands[mode];
mkdirSync(evidence, { recursive: true });
const start = Date.now();
// No inherited credentials, endpoints, provider settings, Docker variables or NODE_OPTIONS.
const result = spawnSync(process.execPath, args, {
  cwd,
  env: { PATH: '/usr/bin:/bin', TSX_DISABLE_CACHE: '1' },
  encoding: 'utf8',
  timeout: 90000,
  maxBuffer: 8 * 1024 * 1024,
});
writeFileSync(`${evidence}${mode}.stdout.log`, result.stdout ?? '');
writeFileSync(`${evidence}${mode}.stderr.log`, result.stderr ?? '');
writeFileSync(
  `${evidence}${mode}.receipt.json`,
  JSON.stringify(
    {
      mode,
      command: [process.execPath, ...args],
      cwd,
      environment: ['PATH=/usr/bin:/bin', 'TSX_DISABLE_CACHE=1'],
      inheritedEnvironment: false,
      timeoutMs: 90000,
      elapsedMs: Date.now() - start,
      status: result.status,
      signal: result.signal,
      error: result.error ? { code: result.error.code, message: result.error.message } : null,
      nativePlatform: process.platform,
      realEngineProof: false,
      linuxQualification: false,
    },
    null,
    2,
  ) + '\n',
);
process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
process.exit(result.status ?? 1);
