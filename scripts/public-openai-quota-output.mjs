// Offline descriptor maintenance only. Uncertain dispatch deliberately leaves the
// persistent shared operation lock for reviewed operator reconciliation.

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { acquireLock } from './public-image-stand.mjs';
import { validateOpenAiDeployment, validateOpenAiBuildDeployment } from './public-openai-descriptor.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
const SETTINGS = '.local/state/diplom-public-images/llm';
const HOLD = 'QUOTA_OUTPUT_HOLD: preserve shared lock and artifacts for operator inspection.';
const FIELD = 'LLM_QUOTA_USER_OUTPUT';
const need = (v) => {
  if (!v) {
    throw Error(HOLD);
  }
};
async function run(root, settings, apply) {
  let lock;

  if (apply) {
    lock = acquireLock(root);
  }

  let child;
  try {
    child = spawn('python3', ['-I', '-B', join(HERE, 'public-openai-quota-output.py')], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' },
    });
  } catch {
    lock?.release();
    throw Error(HOLD);
  }
  // No finally-release: even an error event after dispatch is treated as uncertain.
  try {
    const exited = new Promise((resolveExit, reject) => {
      child.once('error', reject);
      child.once('close', (code) => (code === 0 ? resolveExit() : reject(Error(HOLD))));
    });
    exited.catch(() => {});
    child.stderr.resume();
    child.stdin.on('error', () => {});
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    const receive = async () => {
      const line = await lines.next();
      need(!line.done && line.value.length <= 65536);

      return JSON.parse(line.value);
    };
    child.stdin.write(JSON.stringify({ settings, apply }) + '\n');
    const prepared = await receive();
    const before = JSON.parse(Buffer.from(prepared.before, 'base64').toString('utf8'));
    const after = JSON.parse(Buffer.from(prepared.after, 'base64').toString('utf8'));
    need(isDeepStrictEqual(validateOpenAiDeployment(before), before));
    need(isDeepStrictEqual(validateOpenAiDeployment(after), after));
    need(before.environment[FIELD] === '32768');
    const expected = structuredClone(before);
    expected.environment[FIELD] = '131072';
    need(isDeepStrictEqual(expected, after));
    validateOpenAiBuildDeployment({ prior: before, next: after });
    lock?.verify();
    child.stdin.write('COMMIT\n');
    const result = await receive();
    need(result.status === (apply ? 'applied' : 'check'));
    need(result.bytes === (apply ? prepared.after : prepared.before));
    lock?.verify();
    child.stdin.end('ACK\n');
    await exited;
    lock?.verify();
    lock?.release();

    return { status: result.status, field: FIELD, from: '32768', to: '131072' };
  } catch {
    child.stdin.destroy();
    throw Error(HOLD);
  }
}

// Test injection is import-only; CLI accepts no filesystem override.
export function quotaOutputFixture(root) {
  need(resolve(root) === root);

  return {
    check: () => run(root, join(root, SETTINGS), false),
    apply: () => run(root, join(root, SETTINGS), true),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    need(process.argv.length === 3 && ['--check', '--apply'].includes(process.argv[2]));
    console.log(
      JSON.stringify(await run(dirname(HERE), join(homedir(), SETTINGS), process.argv[2] === '--apply')),
    );
  } catch {
    console.error(HOLD);
    process.exitCode = 1;
  }
}
