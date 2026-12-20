import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fixture, ROOT } from './public-refresh-cve-fixtures.mjs';
import { Database } from './public-cve-bridge-fixtures.mjs';
import { createPublicCveBridge } from './public-cve-bridge.mjs';
import { preflightCveCapacity } from './public-cve-bridge-capacity.mjs';
import { acquireLock, PROJECT } from './public-image-stand.mjs';
import * as llm from './public-llm-stand.mjs';
import {
  DEPLOYMENT_CAPACITY_POLICY,
  DEPLOYMENT_ACTIVE_LIMIT,
  DEPLOYMENT_TOTAL_LIMIT,
} from './public-llm-deployment-catalog.mjs';
import { syntheticOpenAiDeployment, syntheticModuleApiDeployment } from './moduleapi-source.fixture.mjs';
import { publicCveFailure } from './refresh-public-cve.mjs';

const GiB = 1024 ** 3,
  nonce = (n) => n.toString(16).padStart(32, '0');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const write = (path, value) =>
  fs.writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value), { mode: 0o600 });
function descriptor(version) {
  if (version === 6) {
    return llm.validateLlmSelection(syntheticOpenAiDeployment());
  }

  if (version === 7) {
    return llm.validateLlmSelection(syntheticModuleApiDeployment());
  }

  return llm.validateLlmSelection({
    version,
    keyVolume: null,
    ...(version >= 2 ? { timing: llm.PUBLIC_LLM_TIMING } : {}),
    ...(version >= 3
      ? {
          profile: [
            llm.PUBLIC_LLM_NVIDIA_PROFILE,
            llm.PUBLIC_LLM_DOTS_PROFILE,
            llm.PUBLIC_LLM_REPORT4K_PROFILE,
          ][version - 3],
        }
      : {}),
  });
}

function addCompleted(parent, prefix, n) {
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const path = join(parent, prefix + '-' + nonce(n));
  fs.mkdirSync(path, { mode: 0o700 });
  write(join(path, 'complete.json'), { version: 1, project: PROJECT, preserved: true });

  return path;
}

function metadata(t, { version = 7, active = 26, cve = 3 } = {}) {
  const f = fixture(t),
    selected = descriptor(version);
  write(join(f.stand, 'llm-profile.json'), selected);
  write(join(f.stand, 'compose.llm-env.json'), llm.publicLlmEnvironmentOverlay(selected));
  const deployments = Array.from({ length: active }, (_, n) =>
    addCompleted(join(f.stand, 'llm-deployments'), 'deploy', n),
  );
  const backups = Array.from({ length: cve }, (_, n) =>
    addCompleted(join(f.stand, 'cve-backups'), 'refresh', n),
  );
  // Same persisted canonical descriptor reader as loadCveRuntime, not {version:7}.
  const selection = llm.readPublicLlmBinding(f.root);
  assert.equal(selection.version, version);
  assert.deepEqual(selection, selected);
  let available = Math.floor(14.3 * GiB);
  const bridge = createPublicCveBridge({ Database, statfs: () => ({ bavail: available, bsize: 1 }) });
  const lock = acquireLock(f.root);
  const runtime = { selection, llm };

  return {
    f,
    selected,
    runtime,
    bridge,
    lock,
    deployments,
    backups,
    lowSpace: () => {
      available = 4 * GiB - 1;
    },
    reserve: () => bridge.preflightPreservation({ root: f.root, lock, runtime }),
  };
}

function retained(x, index = 0) {
  const audit = 'deploy-' + nonce(index),
    path = x.deployments[index],
    images = {};
  for (const role of llm.PUBLIC_LLM_RETENTION_ROLES) {
    const full = structuredClone(x.f.images[role === 'llm-egress' ? 'egress' : role]);

    if (role === 'llm-egress') {
      full.Config.Cmd = ['python', '-I', 'openrouter.py'];
    }

    images[role] = { Id: full.Id, Os: full.Os, Config: full.Config };
  }
  const checkpoint = {
    version: 1,
    phase: 'validated-before-build',
    sourceBasis: 'validated-before-build',
    imageMetadata: images,
    pins: {
      services: Object.fromEntries(
        Object.entries(images).map(([role, image]) => [role, { image: image.Id }]),
      ),
    },
  };
  const checkpointBytes = JSON.stringify(checkpoint);
  const receipt = {
    version: 1,
    project: PROJECT,
    audit,
    checkpointSha256: sha(checkpointBytes),
    images: Object.fromEntries(
      Object.entries(images).map(([role, image]) => [
        role,
        { image, tag: llm.publicLlmRetentionTag(audit, role) },
      ]),
    ),
  };
  llm.validatePublicLlmRetentionReceipt(receipt, audit);
  write(join(path, 'build-checkpoint.json'), checkpointBytes);
  for (const name of ['image-retention-intent.json', 'image-retention.json']) {
    write(join(path, name), receipt);
  }
  assert.equal(llm.capturePublicLlmRetentions(x.f.root).receipts.length, 1);

  return path;
}

test('CURRENT CAP validated persisted v7 plus26 complete LLM/3 CVE audits uses existing current32 policy', (t) => {
  const x = metadata(t),
    reservation = x.reserve();
  reservation.verify();
  assert.equal(reservation.llm, true);
  assert.equal(x.deployments.length, 26);
  assert.equal(x.backups.length, 3);
  assert.equal(x.f.calls.length, 0);
});
for (const version of [6, 7]) {
  for (const active of [31, 32]) {
    test(`CURRENT CAP validated v${version} active${active} ${active === 31 ? 'passes' : 'refuses'}`, (t) => {
      const x = metadata(t, { version, active });

      if (active === 31) {
        x.reserve().verify();
      } else {
        assert.throws(x.reserve);
      }

      assert.equal(x.f.calls.length, 0);
    });
  }
}
for (const version of [1, 2, 3, 4, 5]) {
  for (const active of [15, 16]) {
    test(`CURRENT CAP historical v${version} active${active} retains original16 admission`, (t) => {
      const x = metadata(t, { version, active });

      if (active === 15) {
        x.reserve().verify();
      } else {
        assert.throws(x.reserve);
      }

      assert.equal(x.f.calls.length, 0);
    });
  }
}
for (const version of [6, 7]) {
  test(`CURRENT CAP v${version} does not widen exported historical16 entry`, (t) => {
    const x = metadata(t, { version });
    assert.throws(() =>
      preflightCveCapacity(x.f.root, x.lock, { llm: true, statfs: () => ({ bavail: 15 * GiB, bsize: 1 }) }),
    );
    x.reserve().verify();
  });
}
for (const version of [6, 7]) {
  test(`CURRENT CAP v${version} fourth CVE audit remains a refusal`, (t) => {
    const x = metadata(t, { version, cve: 4 });
    assert.throws(x.reserve);
  });
}
test('CURRENT CAP current active32/combined48 policy is reused, not raised', () => {
  assert.deepEqual(DEPLOYMENT_CAPACITY_POLICY, {
    version: 2,
    active: 32,
    archived: 16,
    total: 48,
    archiveBatch: 8,
    retainedReferences: 256,
  });
  assert.equal(DEPLOYMENT_ACTIVE_LIMIT, 32);
  assert.equal(DEPLOYMENT_TOTAL_LIMIT, 48);
});
test('CURRENT CAP existing4GiB headroom remains required and is rechecked', (t) => {
  const x = metadata(t),
    reservation = x.reserve();
  x.lowSpace();
  assert.throws(() => reservation.verify());
  assert.throws(x.reserve);
});
for (const area of ['backups', 'deployments']) {
  for (const when of ['before', 'after']) {
    test(`CURRENT CAP ${area} completion ${when} reservation still refuses`, (t) => {
      const x = metadata(t),
        reservation = when === 'after' ? x.reserve() : null;
      write(join(x[area][0], 'complete.json'), { version: 1, project: PROJECT, preserved: false });

      if (reservation) {
        assert.throws(() => reservation.verify());
      } else {
        assert.throws(x.reserve);
      }
    });
  }
}
for (const fault of ['active-listing', 'active-inode', 'archive-appearance', 'operation-appearance']) {
  test('CURRENT CAP exact catalog fence rejects ' + fault, (t) => {
    const x = metadata(t),
      reservation = x.reserve(),
      parent = join(x.f.stand, 'llm-deployments');

    if (fault === 'active-listing') {
      addCompleted(parent, 'deploy', 100);
    }

    if (fault === 'active-inode') {
      fs.renameSync(parent, parent + '-retained');
      fs.cpSync(parent + '-retained', parent, { recursive: true });
    }

    if (fault === 'archive-appearance') {
      fs.mkdirSync(join(x.f.stand, 'llm-deployments-archive'), { mode: 0o700 });
    }

    if (fault === 'operation-appearance') {
      fs.mkdirSync(join(x.f.stand, 'llm-deployment-archive-operations'), { mode: 0o700 });
    }

    assert.throws(() => reservation.verify());
  });
}
for (const fault of ['receipt', 'intent', 'checkpoint', 'removed-pair', 'new-pair']) {
  test('CURRENT CAP actual retained-image proof rejects ' + fault + ' drift', (t) => {
    const x = metadata(t),
      path = retained(x),
      reservation = x.reserve();

    if (fault === 'receipt') {
      fs.appendFileSync(join(path, 'image-retention.json'), '\n');
    }

    if (fault === 'intent') {
      fs.appendFileSync(join(path, 'image-retention-intent.json'), '\n');
    }

    if (fault === 'checkpoint') {
      fs.appendFileSync(join(path, 'build-checkpoint.json'), '\n');
    }

    if (fault === 'removed-pair') {
      fs.unlinkSync(join(path, 'image-retention.json'));
      fs.unlinkSync(join(path, 'image-retention-intent.json'));
    }

    if (fault === 'new-pair') {
      for (const name of ['image-retention-intent.json', 'image-retention.json']) {
        write(join(x.deployments[1], name), '{}');
      }
    }

    assert.throws(() => reservation.verify());
  });
}
for (const fault of ['incomplete-retention', 'unreceipted-archive']) {
  test('CURRENT CAP preflight rejects ' + fault + ' even with26 active audits', (t) => {
    const x = metadata(t);

    if (fault === 'incomplete-retention') {
      write(join(x.deployments[0], 'image-retention-intent.json'), '{}');
    } else {
      addCompleted(join(x.f.stand, 'llm-deployments-archive'), 'deploy', 100);
    }

    assert.throws(x.reserve);
  });
}

// Use the full refresh entry with its ACTUAL validated runtime loader. Only public
// source-manifest files are copied; no real state/env/keys, Docker or HTTP is read.
function stageFixture(t, { version = 7, active = 26 } = {}) {
  const f = fixture(t),
    selected = descriptor(version);

  if (version >= 6) {
    const proof = llm.capturePublicLlmSource(ROOT, { openai: version === 6, moduleapi: version === 7 });
    for (const { path } of proof.manifest.files) {
      const destination = join(f.root, path);
      fs.mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
      fs.copyFileSync(join(ROOT, path), destination);
    }
    proof.verify();
  } else {
    fs.copyFileSync(
      join(ROOT, 'server/deploy/compose.public-llm.yaml'),
      join(f.root, 'server/deploy/compose.public-llm.yaml'),
    );
  }

  write(join(f.stand, 'llm-profile.json'), selected);
  write(join(f.stand, 'compose.llm-env.json'), llm.publicLlmEnvironmentOverlay(selected));
  const deployments = Array.from({ length: active }, (_, n) =>
    addCompleted(join(f.stand, 'llm-deployments'), 'deploy', n),
  );
  for (let n = 0; n < 3; n++) {
    addCompleted(join(f.stand, 'cve-backups'), 'refresh', n);
  }
  const bridge = createPublicCveBridge({
    Database,
    statfs: () => ({ bavail: Math.floor(14.3 * GiB), bsize: 1 }),
  });
  const observed = [];
  const integration = {
    ...bridge,
    preflightPreservation(context) {
      assert.equal(context.root, f.root);
      assert.deepEqual(context.runtime.selection, selected);
      observed.push(context.runtime.selection.version);

      return bridge.preflightPreservation(context);
    },
  };

  return { f, deployments, integration, observed };
}

function noPayloadOrLifecycle(x) {
  assert(!x.f.calls.some((c) => c.kind === 'docker'));
  assert(
    !x.f.calls.some(
      (c) =>
        c.args[0]?.endsWith('sign-offline-db.mjs') ||
        (c.args[0]?.endsWith('fetch-db-layer.mjs') && c.args[1] !== 'discover'),
    ),
  );
  assert(!fs.existsSync(join(x.f.stand, '.operation.lock')));
  assert(!fs.existsSync(join(x.f.stand, '.cve-refresh-work')));
}

for (const version of [6, 7]) {
  for (const stageOnly of [false, true]) {
    test(`CURRENT CAP full loader v${version} active32 ${stageOnly ? 'stage-only' : 'normal'} refuses before payload/lifecycle`, async (t) => {
      const x = stageFixture(t, { version, active: 32 });
      const profile = x.f.read('profile.json'),
        releases = fs.readdirSync(join(x.f.stand, 'db-releases'));
      write(join(x.f.stand, 'trust/refresh-signer.json'), 'PRIVATE_CAPACITY_SENTINEL');
      await assert.rejects(
        x.f.refresh(stageOnly ? ['--stage-only'] : [], { integration: x.integration }),
        (error) => {
          const failure = publicCveFailure(error);
          assert.equal(failure.phase, 'preflight');
          assert.equal(failure.checkpoint, 'preservation-capacity');
          assert.equal(failure.hold, false);
          assert(!JSON.stringify(failure).includes('PRIVATE_CAPACITY_SENTINEL'));

          return true;
        },
      );
      assert.deepEqual(x.observed, [version]);
      noPayloadOrLifecycle(x);
      assert.equal(x.f.read('profile.json'), profile);
      assert.deepEqual(fs.readdirSync(join(x.f.stand, 'db-releases')), releases);
    });
  }
}
test('CURRENT CAP full validated v7 loader stages at26 without Docker or admission lifecycle', async (t) => {
  const x = stageFixture(t),
    profile = x.f.read('profile.json');
  assert.equal((await x.f.refresh(['--stage-only'], { integration: x.integration })).outcome, 'staged');
  assert.deepEqual(x.observed, [7]);
  assert.equal(x.f.read('profile.json'), profile);
  assert(!x.f.calls.some((c) => c.kind === 'docker'));
  assert.equal(x.f.captures, 0);
  assert(!fs.existsSync(join(x.f.stand, '.operation.lock')));
  assert.equal(fs.readdirSync(join(x.f.stand, 'llm-deployments')).length, 26);
  assert(
    x.f.calls.some((c) => c.args[0]?.endsWith('fetch-db-layer.mjs') && c.args[1] !== 'discover'),
    'only fake isolated payload staging runs after capacity success',
  );
});
