import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  auditRetention,
  inventoryDigest,
  LIMITS,
  pathsOverlap,
  retentionAuditCli,
} from './release-retention-audit.mjs';
import { ADAPTER_HISTORY_LIMIT, IMAGE_REFERENCE_LIMIT } from './deploy-reference-custody.mjs';

const NOW = Date.parse('2026-11-14T00:00:00.000Z'),
  DAY = 86400000;
const iso = (time) => new Date(time).toISOString();
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'release-retention-audit-')));
  fs.chmodSync(root, 0o700);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const path = '.local-public-images/download-staging/synthetic.partial';
  fs.mkdirSync(dirname(join(root, path)), { recursive: true, mode: 0o700 });
  fs.writeFileSync(join(root, path), 'inert disposable fixture', { mode: 0o600 });
  fs.utimesSync(join(root, path), new Date(NOW - 8 * DAY), new Date(NOW - 8 * DAY));
  const stat = fs.lstatSync(join(root, path));
  const inventory = {
    version: 1,
    capturedAt: iso(NOW),
    scope: 'sanitized-explicit-inventory',
    items: [
      {
        id: 'stale-fixture',
        path,
        kind: 'scratch-leaf',
        bytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
      },
    ],
  };
  const refs = () => ({
    version: 1,
    capturedAt: iso(NOW),
    inventorySha256: inventoryDigest(inventory),
    coverage: 'complete-declared',
    foreignBindCensus: 'not-authorized',
    references: [],
  });
  const run = (references = refs()) => auditRetention({ root, inventory, references, now: NOW });

  return { root, path, inventory, refs, run };
}

const row = (result) => {
  assert.equal(result.outcome, 'audit-only');

  return result.rows[0];
};
function noDeletion(result) {
  assert.equal(result.mode, 'dry-run');
  assert.equal(result.deletionAuthorized, false);
  for (const item of result.rows ?? []) {
    assert.equal(item.deletionAuthorized, false);
  }
}

test('default/help is inert dry-run; there is no apply/force/prune/delete option', (t) => {
  t.mock.method(fs, 'lstatSync', () => {
    throw Error('No filesystem discovery allowed');
  });
  t.mock.method(fs, 'openSync', () => {
    throw Error('No reads allowed');
  });
  assert.equal(retentionAuditCli([]).outcome, 'inventory-required');
  assert.equal(retentionAuditCli(['--help']).outcome, 'inventory-required');
  for (const args of [
    ['--apply'],
    ['--delete'],
    ['--force'],
    ['prune'],
    ['audit', '--apply'],
    ['--dry-run', '--dry-run'],
  ]) {
    const result = retentionAuditCli(args);
    assert.equal(result.outcome, 'refused');
    assert.equal(result.reason, 'ARGUMENTS');
    noDeletion(result);
  }
});

test('exact stale scratch leaf is only a REVIEW_CANDIDATE; never opens its bytes or enumerates state', (t) => {
  const f = fixture(t),
    before = fs.statSync(join(f.root, f.path));
  t.mock.method(fs, 'openSync', () => {
    throw Error('Payload open forbidden');
  });
  t.mock.method(fs, 'readFileSync', () => {
    throw Error('Payload read forbidden');
  });
  t.mock.method(fs, 'readdirSync', () => {
    throw Error('Unbounded inventory forbidden');
  });
  t.mock.method(fs, 'opendirSync', () => {
    throw Error('Unbounded inventory forbidden');
  });
  const result = f.run();
  assert.equal(row(result).disposition, 'REVIEW_CANDIDATE');
  noDeletion(result);
  assert.equal(result.totals.candidateLogicalBytes, before.size);
  assert.equal(result.payloadsOpened, false);
  assert.equal(result.dockerInspected, false);
  assert.equal(result.discoveryPerformed, false);
  assert.equal(result.historySealsValidated, false);
  assert.equal(result.recommendations.adapterHistoryHardLimit, ADAPTER_HISTORY_LIMIT);
  assert.equal(result.recommendations.imageReferenceHardLimit, IMAGE_REFERENCE_LIMIT);
  assert.equal(result.recommendations.noAutomaticDeletion, true);
});

for (const [path, reason] of [
  ['.local-public-images', 'state-root'],
  ['.local-public-images/deploy-adapter-v1/abc/fenced/core/ledger.sqlite', 'history-sealed'],
  ['.local-public-images/llm-deployments/deploy-abc/before-api/core/auth.sqlite', 'history-sealed'],
  ['.local-public-images/llm-deployments-archive/deploy-abc/after-api/llm/ledger.sqlite', 'history-sealed'],
  ['.local-public-images/llm-deployment-archive-operations/abc/complete.json', 'history-sealed'],
  ['.local-public-images/exact-recovery-compensations/af1327/engine.jsonl', 'recovery'],
  ['.local-public-images/cve-backups/b712/core/ledger.sqlite', 'recovery'],
  ['.local-public-images/other-recovery/baseline/core/ledger.sqlite', 'recovery'],
  ['.local-public-images/.operation.lock/deploy-adapter-owner.json', 'current-or-custody'],
  ['.local-public-images/image-retirements-v1/abc.json', 'current-or-custody'],
  ['.local-public-images/profile.json', 'current-or-custody'],
  ['.local-public-images/compose.cve.json', 'current-or-custody'],
  ['.local-auth/accounts.sqlite', 'user-store-or-secret'],
  ['.local-auth/stand.env', 'user-store-or-secret'],
  ['.local-stand/anything', 'user-store-or-secret'],
  ['other/scan-ledger.sqlite-wal', 'user-store-or-secret'],
  ['other/private-signer.key', 'user-store-or-secret'],
]) {
  test(`known protected path cannot be relabelled scratch: ${path}`, (t) => {
    const f = fixture(t);
    f.inventory.items[0].path = path;
    const result = f.run(null);
    assert.equal(row(result).disposition, 'KEEP');
    assert.ok(row(result).reasons.includes(reason));
    assert.equal(row(result).observed, null);
    noDeletion(result);
  });
}

for (const reason of ['active', 'current', 'history-sealed', 'recovery', 'user-store']) {
  test(`explicit ${reason} reference protects exact leaf and both path-overlap directions`, (t) => {
    const f = fixture(t);
    for (const path of [f.path, '.local-public-images/download-staging', f.path + '/nested']) {
      const refs = f.refs();
      refs.references = [{ path, reason }];
      assert.equal(row(f.run(refs)).disposition, 'KEEP');
    }
    assert.equal(pathsOverlap('.local-public-images/a', '.local-public-images/another'), false);
  });
}

for (const census of [
  'not-collected',
  'not-authorized',
  'volume-filter-only',
  'operator-supplied-unverified',
]) {
  test(`old b2809 release is never disposable from ${census} evidence`, (t) => {
    const f = fixture(t);
    f.inventory.items[0] = {
      ...f.inventory.items[0],
      id: 'old-b2809',
      path: '.local-auth/trivy-db-releases/b2809ce135ac38d5bc6d76a8ada8b5ad3800d15684ac83cefb9ce0708715959f',
      kind: 'cve-release',
      bytes: 1813269383,
    };
    const refs = f.refs();
    refs.foreignBindCensus = census;
    const result = f.run(refs);
    assert.equal(row(result).disposition, 'HOLD');
    assert.ok(row(result).reasons.includes('FOREIGN_DOCKER_BIND_CENSUS_NOT_VALIDATED'));

    if (census === 'volume-filter-only') {
      assert.ok(row(result).reasons.includes('VOLUME_FILTER_IS_NOT_BIND_PROOF'));
    }

    noDeletion(result);
  });
}

test('current CVE release supplied by manifest is KEEP, not a freshness or signature certification', (t) => {
  const f = fixture(t);
  f.inventory.items[0].kind = 'cve-release';
  f.inventory.items[0].path = '.local-auth/trivy-db-releases/9d570840';
  const refs = f.refs();
  refs.references = [{ path: f.inventory.items[0].path, reason: 'current' }];
  const result = f.run(refs);
  assert.equal(row(result).disposition, 'KEEP');
  assert.equal(result.liveAuthority, false);
  assert.equal(result.historySealsValidated, false);
  noDeletion(result);
});

for (const proof of [
  'missing',
  'partial',
  'stale-reference',
  'stale-inventory',
  'bytes',
  'mtime',
  'unknown-bytes',
  'unknown-mtime',
  'young',
]) {
  test(`missing/insufficient proof produces HOLD: ${proof}`, (t) => {
    const f = fixture(t);
    let refs = f.refs();

    if (proof === 'missing') {
      refs = null;
    }

    if (proof === 'partial') {
      refs.coverage = 'partial';
    }

    if (proof === 'stale-reference') {
      refs.capturedAt = iso(NOW - 2 * DAY);
    }

    if (proof === 'stale-inventory') {
      f.inventory.capturedAt = iso(NOW - 2 * DAY);
      refs = f.refs();
    }

    if (proof === 'bytes') {
      f.inventory.items[0].bytes++;
    }

    if (proof === 'mtime') {
      f.inventory.items[0].modifiedAt = iso(NOW - 9 * DAY);
    }

    if (proof === 'unknown-bytes') {
      f.inventory.items[0].bytes = null;
    }

    if (proof === 'unknown-mtime') {
      f.inventory.items[0].modifiedAt = null;
    }

    if (proof === 'young') {
      fs.utimesSync(join(f.root, f.path), new Date(NOW), new Date(NOW));
      f.inventory.items[0].modifiedAt = iso(NOW);
    }

    if (refs) {
      refs.inventorySha256 = inventoryDigest(f.inventory);
    }

    assert.equal(row(f.run(refs)).disposition, 'HOLD');
  });
}

for (const unsafe of [
  '../outside',
  '/etc/passwd',
  'x/../../outside',
  'x//z',
  'x/./z',
  'x\\z',
  'x/%2e%2e/z',
  'x/*',
  'x/line\nbreak',
]) {
  test(`unsafe inventory path refuses without leaking/reading it: ${JSON.stringify(unsafe)}`, (t) => {
    const f = fixture(t);
    f.inventory.items[0].path = unsafe;
    const result = f.run(null);
    assert.equal(result.outcome, 'refused');
    assert.equal(result.reason, 'UNSAFE_RELATIVE_PATH');
    assert.equal(JSON.stringify(result).includes(unsafe), false);
  });
}

for (const mutation of [
  'duplicate-id',
  'duplicate-path',
  'unknown-key',
  'too-many',
  'future',
  'ref-digest',
  'unknown-census',
  'unknown-ref-key',
]) {
  test(`strict inventory/manifest schema refuses: ${mutation}`, (t) => {
    const f = fixture(t);
    let refs = f.refs();

    if (mutation === 'duplicate-id') {
      f.inventory.items.push({ ...f.inventory.items[0], path: 'different' });
    }

    if (mutation === 'duplicate-path') {
      f.inventory.items.push({ ...f.inventory.items[0], id: 'different' });
    }

    if (mutation === 'unknown-key') {
      f.inventory.items[0].privateEnv = 'must-never-echo';
    }

    if (mutation === 'too-many') {
      f.inventory.items = Array.from({ length: LIMITS.items + 1 }, (_, i) => ({
        ...f.inventory.items[0],
        id: `id${i}`,
        path: `file${i}`,
      }));
    }

    if (mutation === 'future') {
      f.inventory.capturedAt = iso(NOW + 1);
    }

    if (mutation === 'ref-digest') {
      refs.inventorySha256 = 'f'.repeat(64);
    }

    if (mutation === 'unknown-census') {
      refs.foreignBindCensus = 'docker-volume-filter-proves-empty';
    }

    if (mutation === 'unknown-ref-key') {
      refs.rawEnv = 'must-never-echo';
    }

    const result = f.run(refs);
    assert.equal(result.outcome, 'refused');
    assert.doesNotMatch(JSON.stringify(result), /must-never-echo/);
  });
}

for (const mode of [
  'leaf-symlink',
  'parent-symlink',
  'root-symlink',
  'hardlink',
  'missing',
  'directory',
  'overlap',
  'writable',
  'unclassified',
]) {
  test(`filesystem negative is fail-closed and never follows payloads: ${mode}`, (t) => {
    const f = fixture(t);
    const file = join(f.root, f.path);

    if (mode === 'leaf-symlink') {
      fs.unlinkSync(file);
      fs.symlinkSync('/etc/passwd', file);
    }

    if (mode === 'parent-symlink') {
      fs.renameSync(dirname(file), dirname(file) + '-actual');
      fs.symlinkSync(dirname(file) + '-actual', dirname(file));
    }

    if (mode === 'root-symlink') {
      const alias = f.root + '-alias';
      fs.symlinkSync(f.root, alias);
      t.after(() => fs.unlinkSync(alias));
      const result = auditRetention({ root: alias, inventory: f.inventory, references: f.refs(), now: NOW });
      assert.equal(result.reason, 'ROOT_SYMLINK_OR_TYPE');

      return;
    }

    if (mode === 'hardlink') {
      fs.linkSync(file, file + '-alias');
    }

    if (mode === 'missing') {
      fs.unlinkSync(file);
    }

    if (mode === 'directory') {
      fs.unlinkSync(file);
      fs.mkdirSync(file);
    }

    if (mode === 'overlap') {
      f.inventory.items.push({
        id: 'parent',
        path: '.local-public-images/download-staging',
        kind: 'other',
        bytes: null,
        modifiedAt: null,
      });
    }

    if (mode === 'writable') {
      fs.chmodSync(file, 0o666);
    }

    if (mode === 'unclassified') {
      f.inventory.items[0].kind = 'other';
    }

    const result = f.run();
    assert.equal(row(result).disposition, 'HOLD');
    noDeletion(result);
  });
}

test('metadata changing during the no-payload observation is HOLD', (t) => {
  const f = fixture(t),
    original = fs.lstatSync;
  let reads = 0;
  t.mock.method(fs, 'lstatSync', function (path, options) {
    if (path === join(f.root, f.path) && ++reads === 4) {
      fs.utimesSync(path, new Date(NOW - DAY), new Date(NOW - DAY));
    }

    return original.call(this, path, options);
  });
  const result = f.run();
  assert.equal(row(result).disposition, 'HOLD');
  assert.ok(row(result).reasons.includes('METADATA_CHANGED'));
});

test('CLI reads ONLY two exact bounded public manifest files and no state payload', (t) => {
  const f = fixture(t),
    inventoryFile = join(f.root, 'release-retention-inventory.json'),
    refsFile = join(f.root, 'release-retention-references.json');
  // CLI uses the real clock; make the supplied reference snapshot recent without changing stale file age.
  f.inventory.capturedAt = new Date().toISOString();
  const refs = f.refs();
  refs.capturedAt = f.inventory.capturedAt;
  fs.writeFileSync(inventoryFile, JSON.stringify(f.inventory), { mode: 0o600 });
  fs.writeFileSync(refsFile, JSON.stringify(refs), { mode: 0o600 });
  const opened = [],
    open = fs.openSync;
  t.mock.method(fs, 'openSync', function (path, flags, ...args) {
    assert.ok([inventoryFile, refsFile].includes(path));
    assert.equal(flags & fs.constants.O_NOFOLLOW, fs.constants.O_NOFOLLOW);
    opened.push(path);

    return open.call(this, path, flags, ...args);
  });
  const result = retentionAuditCli([
    '--inventory',
    'release-retention-inventory.json',
    '--references',
    'release-retention-references.json',
    '--root',
    f.root,
  ]);
  assert.equal(result.outcome, 'audit-only');
  assert.deepEqual(opened, [inventoryFile, refsFile]);
  noDeletion(result);
});

for (const variant of [
  'symlink',
  'hardlink',
  'oversize',
  'invalid-json',
  'private-path',
  'wrong-name',
  'outside',
]) {
  test(`CLI rejects unsafe manifest input without raw contents: ${variant}`, (t) => {
    const f = fixture(t);
    let path = join(f.root, 'release-retention-inventory.json');
    fs.writeFileSync(path, JSON.stringify(f.inventory), { mode: 0o600 });

    if (variant === 'symlink') {
      fs.unlinkSync(path);
      fs.symlinkSync('/etc/passwd', path);
    }

    if (variant === 'hardlink') {
      fs.linkSync(path, path + '-link');
    }

    if (variant === 'oversize') {
      fs.writeFileSync(path, ' '.repeat(LIMITS.manifestBytes + 1));
    }

    if (variant === 'invalid-json') {
      fs.writeFileSync(path, 'private-malformed-canary');
    }

    if (variant === 'private-path') {
      path = '.local-auth/release-retention-inventory.json';
    }

    if (variant === 'wrong-name') {
      path = 'stand.env';
    }

    if (variant === 'outside') {
      path = '../release-retention-inventory.json';
    }

    const result = retentionAuditCli(['--inventory', path, '--root', f.root]);
    assert.equal(result.outcome, 'refused');
    assert.doesNotMatch(JSON.stringify(result), /private-malformed-canary|passwd/);
    noDeletion(result);
  });
}

test('tool has no filesystem mutation, process execution, network or environment import path', () => {
  const source = fs.readFileSync(
    fileURLToPath(new URL('./release-retention-audit.mjs', import.meta.url)),
    'utf8',
  );
  assert.doesNotMatch(
    source,
    /node:(?:child_process|net|http|https|dns)|process\.env|fs\.(?:unlink|rm|rmdir|rename|writeFile|mkdir|chmod|utimes|copyFile|truncate)/,
  );
  assert.match(source, /from '\.\/deploy-reference-custody\.mjs'/);
  assert.equal(createHash('sha256').update(source).digest('hex').length, 64);
});
