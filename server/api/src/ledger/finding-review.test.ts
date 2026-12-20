import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import Database from 'better-sqlite3';
import { NGINX_ARCHIVE_TARGET } from '../oci/bounded-image-archive.js';
import {
  PUBLIC_IMAGE_PROFILE,
  PUBLIC_IMAGE_RESOURCE_POLICY,
  PUBLIC_IMAGE_CHECKS_VERSION,
} from '../oci/public-image-policy.js';
import { ScanReportReader } from '../scans/scan-report-reader.js';
import type { ArchiveScanReport } from '../worker/archive-scan-worker.js';
import { CURRENT_DB_POLICY, evaluateDbPolicy } from '../worker/cve-db-policy.mjs';
import type { VulnFinding } from '../worker/vuln-findings.js';
import { FindingReviewError } from './finding-review.js';
import { LedgerStore } from './ledger-store.js';
import { ScanLedger } from './ledger.js';

const subject = 'synthetic-owner';
const pinned = {
  registry: 'registry-1.docker.io',
  repository: 'library/alpine',
  platform: 'linux/amd64',
  digest: `sha256:${'a'.repeat(64)}` as const,
};
const image = `${pinned.registry}/${pinned.repository}@${pinned.digest}`;
const initialTime = Date.parse('2026-04-04T23:59:59.999Z');
const kind = (expected: FindingReviewError['kind']) => (error: unknown) =>
  error instanceof FindingReviewError && error.kind === expected;

function ledgerPath(t: TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'finding-review-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  return join(dir, 'ledger.sqlite');
}

function vulnRow(
  reportImage?: string,
  cveId = 'CVE-2099-0001',
  ecosystem: VulnFinding['ecosystem'] = 'apk',
): VulnFinding {
  const provenanceRef = `target-${'b'.repeat(64)}`;
  const packageName = 'fixture-package',
    installedVersion = '1';
  const identity = [
    ...(reportImage ? [reportImage, 'linux/amd64', 'vuln'] : []),
    ecosystem,
    provenanceRef,
    cveId,
    packageName,
    installedVersion,
  ];
  const findingId = `vuln-${createHash('sha256').update(JSON.stringify(identity)).digest('hex')}`;

  return {
    findingId,
    cveId,
    ecosystem,
    provenanceRef,
    packageName,
    installedVersion,
    fixedVersion: null,
    severity: 'LOW',
    severitySources: ['unknown'],
  };
}

function saveDataset(ledger: ScanLedger, idempotencyKey = 'dataset') {
  const { scanId } = ledger.enqueue({
    ...pinned,
    subject,
    idempotencyKey,
    scope: 'image',
    checks: '["vuln"]',
  });
  const job = ledger.claim();
  assert.ok(job);
  assert.equal(job.scanId, scanId);
  const finding = vulnRow();
  assert.equal(ledger.finishWithVuln(scanId, job.attempts, image, [finding], '0.69.3', job.leaseToken), true);

  return { scanId, findingId: finding.findingId };
}

function input(snapshotKey: string, expectedRevision = 0) {
  return {
    snapshotKey,
    expectedRevision,
    decision: 'exception',
    reason: 'Synthetic review',
    reviewOn: '2026-04-05',
  };
}

const identity = { subject, scope: ['scan:read'] };
function reportPage(ledger: ScanLedger, scanId: string, query: Record<string, string> = {}, enabled = true) {
  const reader = new ScanReportReader(
    () => ledger,
    () => enabled,
  );

  return reader.report(identity, scanId, 'vuln', { view: 'report-v1', limit: '5', ...query }, () =>
    assert.fail('legacy reader called'),
  );
}

function reviewKeys(page: ReturnType<typeof reportPage>) {
  return 'analystReviewKeys' in page ? page.analystReviewKeys : undefined;
}

function dbIdentity(at: number) {
  return {
    envelopeVersion: 1,
    signer: 'local-db-operator-v1',
    source: `ghcr.io/aquasecurity/trivy-db@sha256:${'d'.repeat(64)}`,
    schemaVersion: 2,
    manifestDigest: `sha256:${'d'.repeat(64)}`,
    artifactSha256: 'a'.repeat(64),
    metadataSha256: 'b'.repeat(64),
    dbSha256: 'c'.repeat(64),
    updatedAt: new Date(at - 60_000).toISOString(),
    downloadedAt: new Date(at - 30_000).toISOString(),
    nextUpdate: new Date(at + 60_000).toISOString(),
  };
}

const archiveMetrics = {
  wireBytes: 100,
  requests: 5,
  compressedBytes: 50,
  expandedBytes: 2048,
  entries: 1,
  archiveBytes: 4096,
  reservationPeak: 4096,
  scratchPeak: 4096,
};

test('only a new ledger opted in through LedgerStore starts at v16; v16 worker reopen and endpoint flag are independent', (t) => {
  const original = {
    SCAN_LEDGER_PATH: process.env.SCAN_LEDGER_PATH,
    SCAN_ANALYST_REVIEWS_ENABLED: process.env.SCAN_ANALYST_REVIEWS_ENABLED,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });
  const file15 = ledgerPath(t),
    file16 = ledgerPath(t);
  process.env.SCAN_LEDGER_PATH = file15;
  delete process.env.SCAN_ANALYST_REVIEWS_ENABLED;
  const initial = new LedgerStore();
  initial.onModuleDestroy();
  process.env.SCAN_ANALYST_REVIEWS_ENABLED = 'true';
  const optedInTooLate = new LedgerStore();
  try {
    assert.equal(optedInTooLate.findingReviewLedger, undefined);
  } finally {
    optedInTooLate.onModuleDestroy();
  }
  const raw15 = new Database(file15);
  try {
    assert.equal(raw15.pragma('user_version', { simple: true }), 15);
    assert.equal(
      raw15.prepare("SELECT name FROM sqlite_master WHERE name='scan_finding_review_events'").get(),
      undefined,
    );
  } finally {
    raw15.close();
  }

  process.env.SCAN_LEDGER_PATH = file16;
  const optedIn = new LedgerStore();
  try {
    assert.ok(optedIn.findingReviewLedger);
  } finally {
    optedIn.onModuleDestroy();
  }
  const raw16 = new Database(file16);
  try {
    assert.equal(raw16.pragma('user_version', { simple: true }), 16);
  } finally {
    raw16.close();
  }
  delete process.env.SCAN_ANALYST_REVIEWS_ENABLED;
  const disabled = new LedgerStore(),
    worker = new ScanLedger(file16);
  try {
    assert.equal(disabled.findingReviewLedger, undefined);
    assert.equal(worker.supportsFindingReviews, true);
    const { scanId } = saveDataset(worker);
    assert.equal(disabled.ledger?.state(scanId, subject), 'completed');
  } finally {
    worker.close();
    disabled.onModuleDestroy();
  }
});

test('owner-only snapshot and atomic compare-and-append across connections, with UTC due and cascade prune', (t) => {
  const file = ledgerPath(t);
  let now = initialTime;
  const ledger = new ScanLedger(file, () => now, { initializeFindingReviews: true });
  const other = new ScanLedger(file, () => now),
    raw = new Database(file);
  t.after(() => {
    raw.close();
    other.close();
    ledger.close();
  });
  const { scanId, findingId } = saveDataset(ledger);
  const setStamp = raw.prepare('UPDATE scan_vuln_results SET checked_at=? WHERE scan_id=?');
  const legacyStamp = '2026-04-04 23:59:59',
    canonicalStamp = '2026-04-04T23:59:59.000Z';
  setStamp.run(legacyStamp, scanId);
  const dataset = ledger.vulnDataset(scanId, subject);
  assert.ok(dataset?.outcome === 'checked');
  const page = reportPage(ledger, scanId);
  assert.ok('checkedAt' in page);
  assert.equal(page.checkedAt, legacyStamp);
  assert.equal(reviewKeys(reportPage(ledger, scanId, {}, false)), undefined);
  const legacyReader = new ScanReportReader(
    () => ledger,
    () => true,
  );
  const legacyPage = legacyReader.report(identity, scanId, 'vuln', {}, (cursor, limit) =>
    legacyReader.vuln(identity, scanId, cursor, limit),
  );
  assert.equal(reviewKeys(legacyPage), undefined);
  const keys = reviewKeys(page);
  assert.ok(keys);
  const snapshotKey = keys[findingId];
  assert.match(snapshotKey, /^[0-9a-f]{64}$/);
  const empty = ledger.findingReview(scanId, findingId, subject);
  assert.deepEqual(empty, {
    target: {
      scanId,
      findingId,
      digest: pinned.digest,
      platform: pinned.platform,
      checkedAt: canonicalStamp,
      snapshotKey,
    },
    evaluatedAt: now,
    revision: 0,
    state: 'unreviewed',
    history: [],
  });
  setStamp.run(canonicalStamp, scanId);
  assert.deepEqual(ledger.findingReview(scanId, findingId, subject), empty);
  assert.deepEqual(reviewKeys(reportPage(ledger, scanId)), keys);
  setStamp.run(legacyStamp, scanId);
  const secondScan = saveDataset(ledger, 'second-dataset');
  assert.notEqual(
    ledger.findingReview(secondScan.scanId, findingId, subject).target.snapshotKey,
    snapshotKey,
  );
  const unreadable = new Proxy(
    {},
    {
      ownKeys() {
        assert.fail('denied input was parsed');
      },
    },
  );
  assert.throws(
    () => ledger.appendFindingReview(scanId, findingId, 'foreign', unreadable),
    kind('not_found'),
  );
  assert.throws(
    () => ledger.appendFindingReview(scanId, `vuln-${'c'.repeat(64)}`, subject, unreadable),
    kind('not_found'),
  );
  assert.throws(() => ledger.findingReview('not-a-scan-id', findingId, subject), kind('not_found'));
  assert.throws(
    () => ledger.appendFindingReview(scanId, findingId, subject, input('a'.repeat(64))),
    kind('stale'),
  );

  const first = ledger.appendFindingReview(scanId, findingId, subject, input(snapshotKey));
  assert.equal(first.state, 'current');
  assert.deepEqual(first, other.findingReview(scanId, findingId, subject));
  assert.throws(
    () => other.appendFindingReview(scanId, findingId, subject, input(snapshotKey)),
    kind('stale'),
  );
  const second = other.appendFindingReview(scanId, findingId, subject, {
    ...input(snapshotKey, 1),
    decision: 'track',
    reason: 'Track instead\nof exception',
  });
  assert.deepEqual(second.history, [
    {
      revision: 1,
      decision: 'exception',
      reason: 'Synthetic review',
      reviewOn: '2026-04-05',
      recordedAt: now,
    },
    {
      revision: 2,
      decision: 'track',
      reason: 'Track instead\nof exception',
      reviewOn: '2026-04-05',
      recordedAt: now,
    },
  ]);
  assert.deepEqual(raw.prepare('SELECT DISTINCT author_subject FROM scan_finding_review_events').all(), [
    { author_subject: subject },
  ]);
  ++now;
  assert.deepEqual(ledger.findingReview(scanId, findingId, subject), {
    ...second,
    state: 'due',
    evaluatedAt: now,
  });
  assert.deepEqual(ledger.vulnDataset(scanId, subject), dataset);

  raw
    .prepare('UPDATE scan_vuln_findings SET severity=? WHERE scan_id=? AND finding_id=?')
    .run('MEDIUM', scanId, findingId);
  const changed = ledger.findingReview(scanId, findingId, subject);
  assert.notEqual(changed.target.snapshotKey, snapshotKey);
  assert.equal(changed.revision, 0);
  assert.throws(
    () =>
      ledger.appendFindingReview(scanId, findingId, subject, {
        ...input(snapshotKey, 2),
        reviewOn: '2026-04-06',
      }),
    kind('stale'),
  );
  raw.prepare("UPDATE scans SET terminal_at=datetime('now','-40 days') WHERE id=?").run(scanId);
  assert.equal(ledger.prune(), 1);
  assert.deepEqual(raw.prepare('SELECT revision FROM scan_finding_review_events').all(), []);
  assert.throws(() => ledger.findingReview(scanId, findingId, subject), kind('not_found'));
});

test('standalone v2 keys use the same durable DB source as the review endpoint', (t) => {
  const file = ledgerPath(t),
    ledger = new ScanLedger(file, () => initialTime, { initializeFindingReviews: true });
  const raw = new Database(file);
  t.after(() => {
    raw.close();
    ledger.close();
  });
  const { scanId } = ledger.enqueue({
    ...pinned,
    subject,
    idempotencyKey: 'dataset-v2',
    scope: 'image',
    checks: '["vuln"]',
    cvePolicy: CURRENT_DB_POLICY,
  });
  const job = ledger.claim()!,
    finding = vulnRow(),
    db = dbIdentity(initialTime);
  const dbEvidence = {
    db,
    checkedAt: initialTime,
    dbPolicy: evaluateDbPolicy(db, CURRENT_DB_POLICY, initialTime),
  };
  assert.equal(
    ledger.finishCombined(
      scanId,
      job.attempts,
      [
        {
          check: 'vuln',
          outcome: 'checked',
          image,
          scannerVersion: '0.69.3',
          findings: [finding],
          dbEvidence,
        },
      ],
      undefined,
      job.leaseToken,
    ),
    true,
  );
  const { findingId } = finding;
  const original = ledger.findingReview(scanId, findingId, subject).target;
  assert.equal(original.checkedAt, new Date(initialTime).toISOString());
  assert.deepEqual(reviewKeys(reportPage(ledger, scanId)), { [findingId]: original.snapshotKey });
  raw
    .prepare('UPDATE scan_cve_evidence SET evidence=? WHERE scan_id=?')
    .run(JSON.stringify({ ...dbEvidence, db: { ...db, dbSha256: 'f'.repeat(64) } }), scanId);
  const replaced = ledger.findingReview(scanId, findingId, subject).target.snapshotKey;
  assert.notEqual(replaced, original.snapshotKey);
  assert.deepEqual(reviewKeys(reportPage(ledger, scanId)), { [findingId]: replaced });
  assert.throws(
    () => ledger.appendFindingReview(scanId, findingId, subject, input(original.snapshotKey)),
    kind('stale'),
  );
  assert.equal(ledger.appendFindingReview(scanId, findingId, subject, input(replaced)).revision, 1);
});

test('strict input, date/UTF-8 boundaries and 20-event cap leave the archive report untouched', (t) => {
  const ledger = new ScanLedger(':memory:', () => initialTime, { initializeFindingReviews: true });
  t.after(() => ledger.close());
  const target = { ...NGINX_ARCHIVE_TARGET, digest: NGINX_ARCHIVE_TARGET.digest as `sha256:${string}` };
  const finding = vulnRow(`${target.registry}/${target.repository}@${target.digest}`);
  const { scanId } = ledger.enqueue({
    ...target,
    subject,
    idempotencyKey: 'archive',
    scope: 'image',
    checks: '["vuln"]',
  });
  const job = ledger.claim();
  assert.ok(job);
  assert.throws(() => ledger.findingReview(scanId, finding.findingId, subject), kind('not_found'));
  const report: ArchiveScanReport = {
    receipt: {
      ...target,
      layerDigests: [`sha256:${'a'.repeat(64)}`],
      diffIds: [`sha256:${'b'.repeat(64)}`],
      archiveSha256: `sha256:${'c'.repeat(64)}`,
      profileVersion: 'nginx-alpine-amd64-v1',
      resourcePolicyVersion: 'nginx-archive-resources-v1',
      checksVersion: 'trivy-0.69.3-archive-v1',
    },
    scannerVersion: '0.69.3',
    checkedAt: initialTime,
    metrics: archiveMetrics,
    vuln: {
      outcome: 'checked',
      findings: [finding],
      os: { outcome: 'checked' },
      node: { outcome: 'checked' },
      db: dbIdentity(initialTime),
    },
  };
  assert.equal(ledger.finishArchive(scanId, job.attempts, report, undefined, job.leaseToken), true);
  const { findingId } = finding;
  const before = ledger.findingReview(scanId, findingId, subject);
  assert.equal(before.target.checkedAt, new Date(initialTime).toISOString());
  const keys = reviewKeys(reportPage(ledger, scanId));
  assert.deepEqual(keys, { [findingId]: before.target.snapshotKey });
  assert.ok(keys);
  const valid = input(keys[findingId]);
  const lastDate = new Date(Date.parse('2026-04-04') + 90 * 86_400_000).toISOString().slice(0, 10);
  const nextDate = new Date(Date.parse(lastDate) + 86_400_000).toISOString().slice(0, 10);
  for (const invalid of [
    { decision: 'ignore' },
    { extra: 'unexpected' },
    { reason: 'short'.slice(0, 4) },
    { reason: 'x'.repeat(501) },
    { reason: '界'.repeat(342) },
    { reason: 'abcde\t' },
    { reason: 'abcde\u0085' },
    { reason: 'abcde\ud800' },
    { reviewOn: '2026-04-04' },
    { reviewOn: '2026-04-31' },
    { reviewOn: nextDate },
    { expectedRevision: -1 },
    { expectedRevision: '0' },
    { snapshotKey: 'A'.repeat(64) },
  ]) {
    assert.throws(
      () => ledger.appendFindingReview(scanId, findingId, subject, { ...valid, ...invalid }),
      kind('invalid'),
    );
  }
  assert.deepEqual(ledger.findingReview(scanId, findingId, subject), before);
  for (let revision = 0; revision < 19; revision++) {
    assert.equal(
      ledger.appendFindingReview(scanId, findingId, subject, {
        ...valid,
        expectedRevision: revision,
        reason: revision === 0 ? 'track' : revision === 1 ? 'x'.repeat(500) : '😀'.repeat(256),
        reviewOn: lastDate,
      }).revision,
      revision + 1,
    );
  }
  assert.throws(
    () => ledger.appendFindingReview(scanId, findingId, subject, { ...valid, expectedRevision: 19 }),
    kind('limit'),
  );
  assert.equal(ledger.findingReview(scanId, findingId, subject).history.length, 19);
  const final = ledger.appendFindingReview(scanId, findingId, subject, {
    ...valid,
    expectedRevision: 19,
    decision: 'track',
  });
  assert.equal(final.revision, 20);
  assert.deepEqual(
    final.history.slice(-2).map(({ decision }) => decision),
    ['exception', 'track'],
  );
  assert.throws(
    () =>
      ledger.appendFindingReview(scanId, findingId, subject, {
        ...valid,
        expectedRevision: 20,
        decision: 'track',
      }),
    kind('limit'),
  );
  assert.equal(ledger.findingReview(scanId, findingId, subject).history.length, 20);
  assert.deepEqual(ledger.archiveResult(scanId, subject), report);
});

test('archive page keys bind only visible CVEs, while DB identity and receipt changes invalidate the shown row', (t) => {
  const file = ledgerPath(t),
    ledger = new ScanLedger(file, () => initialTime, { initializeFindingReviews: true });
  const raw = new Database(file);
  t.after(() => {
    raw.close();
    ledger.close();
  });
  const target = {
    ...pinned,
    repository: 'library/debian',
    configDigest: `sha256:${'b'.repeat(64)}` as const,
  };
  const reportImage = `${target.registry}/${target.repository}@${target.digest}`;
  const cves = Array.from({ length: 6 }, (_, index) => vulnRow(reportImage, `CVE-2099-100${index}`, 'deb'));
  const dla = { ...vulnRow(reportImage, 'DLA-9999-1', 'deb'), severity: 'HIGH' as const };
  const db = dbIdentity(initialTime);
  const report: ArchiveScanReport = {
    receipt: {
      ...target,
      layerDigests: [`sha256:${'c'.repeat(64)}`],
      diffIds: [`sha256:${'d'.repeat(64)}`],
      archiveSha256: `sha256:${'e'.repeat(64)}`,
      profileVersion: PUBLIC_IMAGE_PROFILE,
      resourcePolicyVersion: PUBLIC_IMAGE_RESOURCE_POLICY,
      checksVersion: PUBLIC_IMAGE_CHECKS_VERSION,
    },
    scannerVersion: '0.69.3',
    checkedAt: initialTime,
    metrics: archiveMetrics,
    vuln: {
      outcome: 'checked',
      findings: [...cves, dla],
      db,
      dbPolicy: evaluateDbPolicy(db, CURRENT_DB_POLICY, initialTime),
      os: { outcome: 'checked' },
      node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' },
    },
  };
  const { scanId } = ledger.enqueue({
    ...target,
    subject,
    idempotencyKey: 'public-archive',
    scope: 'image',
    checks: '["vuln"]',
    cvePolicy: CURRENT_DB_POLICY,
  });
  const job = ledger.claim()!;
  assert.equal(ledger.finishArchive(scanId, job.attempts, report, undefined, job.leaseToken), true);
  const page = reportPage(ledger, scanId);
  assert.ok('findings' in page && typeof page.nextCursor === 'string');
  const pageKeys = reviewKeys(page);
  assert.ok(pageKeys);
  assert.equal(page.findings[0].findingId, dla.findingId);
  assert.equal(page.findings.length, 5);
  assert.deepEqual(
    Object.keys(pageKeys),
    page.findings.slice(1).map((row) => row.findingId),
  );
  assert.throws(() => ledger.findingReview(scanId, dla.findingId, subject), kind('not_found'));
  assert.deepEqual(reviewKeys(reportPage(ledger, scanId, { severity: 'HIGH' })), {});
  const next = reportPage(ledger, scanId, { cursor: page.nextCursor });
  const nextKeys = reviewKeys(next);
  assert.ok(nextKeys && 'findings' in next);
  assert.deepEqual(
    Object.keys(nextKeys),
    next.findings.map((row) => row.findingId),
  );
  assert.equal(Object.keys(nextKeys).length, 2);
  for (const [findingId, key] of Object.entries({ ...pageKeys, ...nextKeys })) {
    assert.equal(ledger.findingReview(scanId, findingId, subject).target.snapshotKey, key);
  }

  const findingId = Object.keys(pageKeys)[0],
    oldKey = pageKeys[findingId];
  const saved = ledger.archiveResult(scanId, subject);
  assert.ok(saved && saved.vuln?.outcome === 'checked');
  const storeArchive = raw.prepare('UPDATE scan_archive_results SET report=? WHERE scan_id=?');
  const hiddenId = Object.keys(nextKeys)[0];
  const changedRows = saved.vuln.findings.map((row) =>
    row.findingId === hiddenId ? { ...row, fixedVersion: '2' } : row,
  );
  storeArchive.run(JSON.stringify({ ...saved, vuln: { ...saved.vuln, findings: changedRows } }), scanId);
  assert.deepEqual(reviewKeys(reportPage(ledger, scanId)), pageKeys);
  assert.notEqual(ledger.findingReview(scanId, hiddenId, subject).target.snapshotKey, nextKeys[hiddenId]);

  storeArchive.run(
    JSON.stringify({ ...saved, vuln: { ...saved.vuln, db: { ...db, dbSha256: 'f'.repeat(64) } } }),
    scanId,
  );
  const changedDbKey = reviewKeys(reportPage(ledger, scanId))?.[findingId];
  assert.ok(changedDbKey && changedDbKey !== oldKey);
  assert.equal(ledger.findingReview(scanId, findingId, subject).target.snapshotKey, changedDbKey);
  assert.throws(() => ledger.appendFindingReview(scanId, findingId, subject, input(oldKey)), kind('stale'));
  storeArchive.run(
    JSON.stringify({ ...saved, receipt: { ...saved.receipt, archiveSha256: `sha256:${'f'.repeat(64)}` } }),
    scanId,
  );
  const changedReceiptKey = reviewKeys(reportPage(ledger, scanId))?.[findingId];
  assert.ok(changedReceiptKey && changedReceiptKey !== oldKey);
  assert.equal(ledger.findingReview(scanId, findingId, subject).target.snapshotKey, changedReceiptKey);

  raw.prepare('UPDATE scans SET state=? WHERE id=?').run('partial', scanId);
  assert.equal(reviewKeys(reportPage(ledger, scanId)), undefined);
  assert.throws(() => ledger.findingReview(scanId, findingId, subject), kind('not_found'));
});
