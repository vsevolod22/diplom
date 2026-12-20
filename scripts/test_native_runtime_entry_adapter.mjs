// Real deploy coordinator/adapter/SQLite in disposable fixtures; Docker and HTTP
// are injected fakes. Never call openNativeRuntimeAuthority or a live executor.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { adapterFixture } from './test_deploy_history_v5_batch26_fixture.mjs';
import { runDeployment } from './deploy-core.mjs';
import {
  captureNativeDeploymentRecords,
  captureNativeRuntimeSource,
  createNativeRuntimeAuthority,
  NATIVE_ORIGIN,
  NATIVE_PROJECT,
} from './native-runtime-authority.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const read = (path) => JSON.parse(fs.readFileSync(path));
const options = { mode: 'app', services: ['web', 'api'], apply: true, migrateHistoryV4ToV5: true };
function seedOldReferences(f) {
  const nonce = '1'.repeat(32),
    parent = join(f.stand, 'deploy-adapter-v1'),
    dir = join(parent, nonce);
  fs.mkdirSync(join(dir, 'operation.lock'), { recursive: true, mode: 0o700 });
  const references = ['api', 'web'].map((name) => {
    const image = f.pins().services[name].image,
      tag = `dip-deploy-${name}:old-${nonce}`;
    f.images.get(image).RepoTags.push(tag);

    return { name, image, tag };
  });
  fs.writeFileSync(
    join(dir, 'operation.lock/deploy-adapter-owner.json'),
    JSON.stringify({ version: 2, nonce, kind: 'preserving-deployment' }),
    { mode: 0o600 },
  );
  fs.writeFileSync(
    join(dir, 'complete.json'),
    JSON.stringify({
      version: 2,
      project: NATIVE_PROJECT,
      nonce,
      outcome: 'published',
      references,
      evidence: [],
    }),
    { mode: 0o600 },
  );
}

test('actual current8 adapter candidate reuse completion passes fixed native readers/admission and fences tag drift before dispatch', async (t) => {
  let qualifications = 0;
  const f = await adapterFixture(t, {
    qualificationHook() {
      qualifications++;
    },
  });
  seedOldReferences(f);
  const prepare = f.adapter.prepareRecovery;
  f.adapter.prepareRecovery = async (ctx) => {
    await prepare(ctx);
    fs.writeFileSync(
      join(f.stand, 'deploy-adapter-v1', ctx.candidate.attempt, 'failure-preparerecovery.json'),
      JSON.stringify({ code: 'JOURNAL_SIZE' }),
      { mode: 0o600 },
    );
    throw Object.assign(Error('synthetic settled pre-fence record limit'), { code: 'DEPLOY_RECOVERY' });
  };
  const first = await runDeployment(f.adapter, options);
  assert.equal(first.ok, false);
  assert.equal(first.lock, 'released');
  f.adapter.prepareRecovery = prepare;
  const parent = join(f.stand, 'deploy-adapter-v1');
  const originalDir = fs
    .readdirSync(parent)
    .map((n) => join(parent, n))
    .find((p) => fs.existsSync(join(p, 'failure-preparerecovery.json')));
  const originalBytes = fs.readFileSync(join(originalDir, 'complete.json'));
  assert.equal(read(join(originalDir, 'intent.json')).entrySources.length, 8);
  const calls = f.calls.length,
    result = await runDeployment(f.adapter, options);
  assert.equal(result.ok, true, JSON.stringify({ result, diagnostics: f.diagnostics }));
  assert.equal(qualifications, 2);
  assert.ok(!f.calls.slice(calls).some((c) => c[0] === 'build' || (c[0] === 'image' && c[1] === 'tag')));
  const dir = fs
    .readdirSync(parent)
    .map((n) => join(parent, n))
    .find((p) => read(join(p, 'complete.json')).version === 4);
  const deployment = dir.split('/').at(-1),
    records = captureNativeDeploymentRecords(f.root, deployment);
  const source = captureNativeRuntimeSource(f.root, records);
  records.verify();
  source.verify();
  assert.equal(source.entrySourceVersion, 2);
  assert.equal(source.entries.length, 8);
  assert.deepEqual(source.entries, records.intent.entrySources);
  assert.equal(records.reuse.source.version, 2);
  assert.deepEqual(records.reuse.source.entrySourceVersions, { original: 2, current: 2 });
  assert.equal(records.complete.references.length, 0);
  assert.equal(records.complete.borrowedReferences.length, 4);
  let acquired = 0,
    observed = 0,
    released = 0,
    held = false;
  const references = [...records.complete.references, ...records.complete.borrowedReferences];
  const observe = async () => {
    observed++;
    const containers = f.containers();

    return {
      status: {
        version: 1,
        project: NATIVE_PROJECT,
        origin: NATIVE_ORIGIN,
        hold: true,
        reason: 'SHARED_OPERATION_HOLD',
        daemon: records.intent.daemon,
        services: containers.map((c) => ({
          name: f.role(c),
          id: c.Id,
          image: c.Image,
          running: c.State.Running,
          healthy: c.State.Running,
          restartCount: c.RestartCount,
        })),
      },
      epochs: containers.map((c) => ({
        name: f.role(c),
        id: c.Id,
        image: c.Image,
        created: c.Created,
        startedAt: c.State.StartedAt,
        pid: c.State.Pid,
        restartCount: c.RestartCount,
      })),
      referenceImages: references.map((r) => ({
        image: f.images.get(r.image).Id,
        tags: [...f.images.get(r.image).RepoTags],
      })),
    };
  };
  const review = hash('independent offline current8 admission');
  const open = createNativeRuntimeAuthority({
    records: () => records,
    captureSource: () => source,
    readReview: async () => review,
    acquire: () => {
      acquired++;
      held = true;

      return {
        verify() {
          assert.equal(held, true);
        },
        record() {},
        release() {
          held = false;
          released++;
        },
      };
    },
    observe,
  });
  const authority = await open({ deployment, review, origin: NATIVE_ORIGIN });
  assert.equal(acquired, 1);
  assert.equal(observed, 1);
  assert.deepEqual(authority.qualification.updatedRoles, ['api', 'web']);
  assert.deepEqual(authority.qualification.rebuiltRoles, []);
  const tag = records.built.candidates.web.tag,
    image = f.images.get(records.built.candidates.web.image);
  image.RepoTags = image.RepoTags.filter((value) => value !== tag);
  await assert.rejects(
    authority.dispatch('chat', () => assert.fail('tag drift must prevent any dispatch')),
    /RUNTIME_REFERENCE_CHANGED/,
  );
  assert.deepEqual(await authority.close(false), { released: true });
  assert.equal(released, 1);
  assert.deepEqual(fs.readFileSync(join(originalDir, 'complete.json')), originalBytes);
  assert.equal(f.locked(), false);
});
