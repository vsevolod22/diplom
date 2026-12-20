// Explicit nonsecret descriptor maintenance, not a deployment or ledger migration.
// Two atomic renames are NOT an atomic pair: uncertainty retains the shared HOLD.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual as equal } from 'node:util';
import { acquireLock } from './public-image-stand.mjs';
import {
  validateOpenAiDeployment,
  validateModuleApiDeployment,
  validateModuleApiBuildDeployment,
  selectOpenAiOperations,
} from './public-llm-source-build.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SETTINGS = '.local/state/diplom-public-images/llm';
const NAMES = ['openai-deployment.json', 'moduleapi-deployment.json'];
const FIELD = 'LLM_QUOTA_LIFETIME_USER_COST_MICROS';
const HOLD = 'LIFETIME_UPGRADE_HOLD: preserve shared lock and originals; no automatic retry or rollback.';
const TIMEOUT = 10000;
const need = (ok) => {
  if (!ok) {
    throw Error(HOLD);
  }
};

export function planLifetimeUpgrade(descriptors) {
  need(equal(Object.keys(descriptors).sort(), [...NAMES].sort()));
  const openai = descriptors[NAMES[0]],
    moduleapi = descriptors[NAMES[1]];
  need(
    equal(validateOpenAiDeployment(openai), openai) &&
      equal(validateModuleApiDeployment(moduleapi), moduleapi),
  );
  need(openai.environment[FIELD] === '5000000' && moduleapi.environment[FIELD] === '5000000');
  // The protected v6 file may legitimately omit an operations-only publication.
  const protectedPrior = selectOpenAiOperations(openai, moduleapi.openai);
  need(equal(protectedPrior, moduleapi.openai));
  validateModuleApiBuildDeployment({ prior: protectedPrior, next: moduleapi });
  const after = structuredClone(descriptors);
  after[NAMES[0]].environment[FIELD] = '10000000';
  after[NAMES[1]].environment[FIELD] = '10000000';
  after[NAMES[1]].openai.environment[FIELD] = '10000000';
  validateOpenAiDeployment(after[NAMES[0]]);
  validateModuleApiBuildDeployment({ prior: moduleapi, next: after[NAMES[1]] });
  const upgradedPrior = selectOpenAiOperations(after[NAMES[0]], after[NAMES[1]].openai);
  need(equal(upgradedPrior, after[NAMES[1]].openai));
  validateModuleApiBuildDeployment({ prior: upgradedPrior, next: after[NAMES[1]] });

  return after;
}

async function run(root, settings, apply, timeout = TIMEOUT) {
  // Check also holds the ordinary barrier while capturing a coherent pair.
  const lock = acquireLock(root);
  let child, reader;
  try {
    child = spawn('python3', ['-I', '-B', join(HERE, 'public-llm-lifetime-upgrade.py')], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' },
    });
    let fail;
    const failed = new Promise((_, reject) => {
      fail = reject;
    });
    failed.catch(() => {});
    const exited = new Promise((resolveExit, reject) => {
      child.once('error', (error) => {
        fail(error);
        reject(error);
      });
      child.once('close', (code) => {
        if (code === 0) {
          resolveExit();
        } else {
          fail(Error(HOLD));
          reject(Error(HOLD));
        }
      });
    });
    exited.catch(() => {});
    child.stderr.resume();
    for (const stream of [child.stdin, child.stdout, child.stderr]) {
      stream.on('error', fail);
    }
    let bytes = 0;
    child.stdout.on('data', (chunk) => {
      bytes += chunk.length;

      if (bytes > 4 * 65537) {
        fail(Error(HOLD));
      }
    });
    reader = createInterface({ input: child.stdout });
    const lines = reader[Symbol.asyncIterator]();
    const phase = async (operation) => {
      let timer;
      try {
        return await Promise.race([
          operation,
          failed,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error(HOLD)), timeout);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    };
    const receive = async () => {
      const line = await phase(lines.next());
      need(!line.done && Buffer.byteLength(line.value) <= 65536);

      return JSON.parse(line.value);
    };
    const decode = (values) => {
      need(equal(Object.keys(values).sort(), [...NAMES].sort()));

      return Object.fromEntries(
        NAMES.map((name) => [name, JSON.parse(Buffer.from(values[name], 'base64').toString('utf8'))]),
      );
    };
    child.stdin.write(JSON.stringify({ settings, apply }) + '\n');
    const prepared = await receive();
    need(equal(planLifetimeUpgrade(decode(prepared.before)), decode(prepared.after)));
    lock.verify();
    child.stdin.write('COMMIT\n');

    if (apply) {
      need(equal(await receive(), { status: 'ready' }));
      lock.verify();
      child.stdin.write('PUBLISH_OPENAI\n');
      need(equal(await receive(), { status: 'published-openai' }));
      lock.verify();
      child.stdin.write('PUBLISH_MODULEAPI\n');
    }

    const result = await receive();
    need(
      result.status === (apply ? 'applied' : 'check') &&
        equal(result.bytes, apply ? prepared.after : prepared.before),
    );
    lock.verify();
    child.stdin.end('ACK\n');
    await phase(exited);
    lock.verify();
    lock.release();
    reader.close();

    return { status: result.status, field: FIELD, from: '5000000', to: '10000000', files: [...NAMES] };
  } catch {
    child?.stdin.destroy();
    reader?.close();
    child?.stdout.destroy();
    child?.stderr.destroy();
    child?.kill('SIGKILL');
    throw Error(HOLD);
  }
}

// Import-only disposable-fixture seam; CLI has no path, environment or cap override.
export function lifetimeUpgradeFixture(root, { phaseTimeoutMs = TIMEOUT } = {}) {
  need(
    resolve(root) === root &&
      Number.isInteger(phaseTimeoutMs) &&
      phaseTimeoutMs > 0 &&
      phaseTimeoutMs <= TIMEOUT,
  );

  return {
    check: () => run(root, join(root, SETTINGS), false, phaseTimeoutMs),
    apply: () => run(root, join(root, SETTINGS), true, phaseTimeoutMs),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);

    if (equal(args, ['--help'])) {
      console.log(
        'Nonsecret descriptors only; preserves all spend/UNKNOWN. --check or --apply --ack-lifetime-5-to-10-usd. Partial publication retains shared HOLD; no retry/rollback. Normal reviewed deployment required separately.',
      );
    } else {
      need(equal(args, ['--check']) || equal(args, ['--apply', '--ack-lifetime-5-to-10-usd']));
      console.log(JSON.stringify(await run(dirname(HERE), join(homedir(), SETTINGS), args[0] === '--apply')));
    }
  } catch {
    console.error(HOLD);
    process.exitCode = 1;
  }
}
