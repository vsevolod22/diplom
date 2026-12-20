import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import Database from 'better-sqlite3';
import { IdempotencyConflict, ScanLedger, type PinnedTarget } from '../ledger.js';

const target: PinnedTarget = {
  subject: 'alice',
  idempotencyKey: 'audit-request',
  registry: 'registry-1.docker.io',
  repository: 'library/alpine',
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
};

function setup(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'ledger-audit-'));
  const file = join(directory, 'ledger.sqlite');
  const ledger = new ScanLedger(file);
  const raw = new Database(file);
  t.after(() => {
    raw.close();
    ledger.close();
    rmSync(directory, { recursive: true, force: true });
  });

  return { ledger, raw };
}

function acceptedAudit(raw: Database.Database, scanId: string, category: 'alpine' | 'unknown') {
  assert.deepEqual(
    raw.prepare('SELECT subject,target,scope,decision,reason,scan_id FROM scan_audit ORDER BY id').all(),
    [
      {
        subject: target.subject,
        target: category,
        scope: 'image',
        decision: 'accepted',
        reason: 'CREATED',
        scan_id: scanId,
      },
    ],
  );
}

for (const options of [{}, { checks: '["secret"]', scope: 'image' }]) {
  test(`accepted canonical Alpine preserves its audit category with ${options.scope ? 'explicit' : 'legacy default'} scope`, (t) => {
    const { ledger, raw } = setup(t);
    const created = ledger.enqueue({ ...target, ...options });
    assert.equal(created.created, true);
    acceptedAudit(raw, created.scanId, 'alpine');
  });
}

const unknownTargets = [
  ['public Node', target.registry, 'library/node'],
  ['public Debian', target.registry, 'library/debian'],
  ['public namespaced image', target.registry, 'example/application'],
  ['namespaced Alpine', target.registry, 'example/alpine'],
  ['nested Alpine path', target.registry, 'example/library/alpine'],
  ['Alpine-based nginx', target.registry, 'library/nginx'],
  ['Alpine repository suffix', target.registry, 'library/alpine-copy'],
  ['foreign registry Alpine', 'registry.example.com', target.repository],
  ['registry suffix spoof', 'registry-1.docker.io.foreign.example', target.repository],
  ['registry alias is not canonical', 'docker.io', target.repository],
  ['registry credentials', 'audit-user:audit-password@registry-1.docker.io', target.repository],
  ['registry scheme', 'https://registry-1.docker.io', target.repository],
  ['registry port', 'registry-1.docker.io:443', target.repository],
  ['registry case mismatch', 'REGISTRY-1.DOCKER.IO', target.repository],
  ['bare repository is not canonical', target.registry, 'alpine'],
  ['repository case mismatch', target.registry, 'library/Alpine'],
  ['tag in repository', target.registry, 'library/alpine:audit-tag'],
  ['digest in repository', target.registry, `${target.repository}@${target.digest}`],
  ['repository trailing slash', target.registry, 'library/alpine/'],
  ['repository path normalization', target.registry, 'example/../library/alpine'],
  ['repository whitespace', target.registry, ' library/alpine'],
] as const;

for (const [name, registry, repository] of unknownTargets) {
  test(`accepted audit uses opaque unknown for ${name}`, (t) => {
    const { ledger, raw } = setup(t);
    const created = ledger.enqueue({ ...target, registry, repository, checks: '["secret"]', scope: 'image' });
    assert.equal(created.created, true);
    acceptedAudit(raw, created.scanId, 'unknown');
  });
}

test('audit classification ignores caller hints and emits no external references or credentials', (t) => {
  const { ledger, raw } = setup(t);
  const hints = {
    imageReference:
      'https://audit-user:audit-password@foreign.example/team/alpine:audit-tag?token=audit-token',
    canonical: 'registry-1.docker.io/library/alpine:audit-tag',
    tag: 'audit-tag',
    path: '/private/audit-path',
    authorization: 'Bearer audit-token',
    auditTarget: 'alpine',
  };
  const foreign = {
    ...target,
    ...hints,
    registry: 'audit-user:audit-password@foreign.example',
    repository: 'team/alpine:audit-tag',
  };
  const first = ledger.enqueue(foreign);
  acceptedAudit(raw, first.scanId, 'unknown');
  const canonical = { ...target, ...hints, idempotencyKey: 'canonical-request', auditTarget: 'unknown' };
  const second = ledger.enqueue(canonical);
  assert.deepEqual(raw.prepare('SELECT target FROM scan_audit ORDER BY id').all(), [
    { target: 'unknown' },
    { target: 'alpine' },
  ]);
  const serialized = JSON.stringify(raw.prepare('SELECT * FROM scan_audit ORDER BY id').all());
  for (const external of [
    foreign.registry,
    foreign.repository,
    target.registry,
    target.repository,
    target.digest,
    foreign.idempotencyKey,
    canonical.idempotencyKey,
    ...Object.values(hints),
    'audit-user',
    'audit-password',
    'audit-token',
  ]) {
    if (external === 'alpine') {
      continue;
    }

    assert.equal(serialized.includes(external), false, `audit must not contain ${external}`);
  }
  assert.equal(second.created, true);
});

for (const repository of ['library/alpine', 'library/node']) {
  test(`accepted audit for ${repository} is not duplicated or changed by replay/conflict`, (t) => {
    const { ledger, raw } = setup(t);
    const pinned = { ...target, repository };
    const created = ledger.enqueue(pinned);
    const before = raw.prepare('SELECT * FROM scan_audit ORDER BY id').all();
    assert.deepEqual(ledger.enqueue(pinned), { scanId: created.scanId, created: false });
    assert.throws(() => ledger.enqueue({ ...pinned, repository: 'example/other' }), IdempotencyConflict);
    assert.deepEqual(raw.prepare('SELECT * FROM scan_audit ORDER BY id').all(), before);
    acceptedAudit(raw, created.scanId, repository === 'library/alpine' ? 'alpine' : 'unknown');
  });
}
