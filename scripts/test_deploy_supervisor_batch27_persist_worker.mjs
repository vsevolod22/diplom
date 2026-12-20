// Real-process fixture worker. All engine/provider/HTTP boundaries are synthetic.
import * as fs from 'node:fs';
import fsDefault from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { mock } from 'node:test';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { adapterFixture } from './test_deploy_supervisor_batch27_fixture.mjs';
import { runDeployment } from './deploy-core.mjs';
import { deployAdapterDiagnostic } from './deploy-adapter.mjs';
const [, , action, stateFile, profile = 'plain', fault = 'none'] = process.argv;
const t = { after() {}, mock }; // Preserve every fixture directory/evidence, including after SIGKILL.
// A supervisor killed by an outer test deadline must not leave its child alive.
setTimeout(() => process.exit(124), 100000).unref();
const hash = (b) => createHash('sha256').update(b).digest('hex');
let f;
try {
  const saved = action === 'init' ? null : JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  f = await adapterFixture(t, { persisted: saved, pinnedCve: profile === 'cve' });

  if (action === 'init') {
    const open = fsDefault.openSync;
    mock.method(fsDefault, 'openSync', (path, ...args) => {
      if (typeof path === 'string' && basename(path) === 'start-worker-submission.json') {
        const audit = join(
          f.stand,
          'deploy-adapter-v1',
          fs.readdirSync(join(f.stand, 'deploy-adapter-v1'))[0],
        );

        if (!fs.existsSync(join(audit, 'history-v5-prestart.json'))) {
          throw Error('MISSING_REAL_CHECKPOINT');
        }

        f.persist(stateFile);
        fs.writeFileSync(stateFile + '.crash', JSON.stringify({ pid: process.pid, root: f.root, audit }), {
          mode: 0o600,
        });
        process.kill(process.pid, 'SIGKILL');
      }

      return open(path, ...args);
    });
    syncBuiltinESMExports();
    const result = await runDeployment(f.adapter, {
      mode: 'app',
      services: ['web', 'api'],
      apply: true,
      migrateHistoryV4ToV5: true,
    });
    throw Error('DID_NOT_REACH_CHECKPOINT_CRASH:' + result.code);
  }

  const nonce = fs.readdirSync(join(f.stand, 'deploy-adapter-v1'))[0];
  const checkpoint = hash(
    fs.readFileSync(join(f.stand, 'deploy-adapter-v1', nonce, 'history-v5-prestart.json')),
  );

  if (fault === 'hold') {
    fs.writeFileSync(stateFile + '.held', JSON.stringify({ pid: process.pid }), { mode: 0o600 });
    const deadline = Date.now() + 15000;
    while (!fs.existsSync(stateFile + '.go')) {
      if (Date.now() > deadline) {
        throw Error('FIXTURE_GATE_TIMEOUT');
      }

      await delay(25);
    }
  }

  if (fault === 'late-publication' || fault === 'crash-publication') {
    const open = fsDefault.openSync;
    mock.method(fsDefault, 'openSync', (path, ...args) => {
      if (typeof path === 'string' && path.includes('/recovery-v5/') && basename(path) === 'published.json') {
        if (fault === 'crash-publication') {
          f.persist(stateFile + '.interrupted-state');
          fs.writeFileSync(stateFile + '.recovery-crash', JSON.stringify({ pid: process.pid }), {
            mode: 0o600,
          });
          process.kill(process.pid, 'SIGKILL');
        }

        throw Error('SYNTHETIC_PUBLICATION_ACK_LOST');
      }

      return open(path, ...args);
    });
    syncBuiltinESMExports();
  }

  const options = { audit: nonce, checkpoint, apply: action === 'apply' };
  let value, error;
  try {
    value = await f.rawAdapter[action === 'plan' ? 'planRecovery' : 'applyRecovery']({ options });
  } catch (e) {
    error = {
      ...deployAdapterDiagnostic(e),
      message: e.message === 'DEPLOY_AUTHORITY_INVALID' ? 'DEPLOY_AUTHORITY_INVALID' : 'withheld',
    };
  }
  f.persist(stateFile + '.' + action + '-' + fault + '.state');
  f.persist(stateFile + '.result-state');
  const report = JSON.stringify({ pid: process.pid, action, value, error });
  fs.writeFileSync(stateFile + '.' + action + '-' + fault + '.result', report, { mode: 0o600 });
  fs.writeFileSync(stateFile + '.result', report, { mode: 0o600 });
  console.log(JSON.stringify({ pid: process.pid, action, value, error }));
  process.exitCode = error ? 31 : 0;
} catch (e) {
  console.log(
    JSON.stringify({
      fixtureFailure: true,
      diagnostic: deployAdapterDiagnostic(e).code,
      name: e.name,
      message: e.message?.slice(0, 180),
    }),
  );
  process.exitCode = 32;
}
