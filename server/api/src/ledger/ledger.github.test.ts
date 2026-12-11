import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import Database from 'better-sqlite3';
import { parseGitHubCommitUrl } from '../github/github-commit-reference.js';
import { GITHUB_SCAN_SCOPE, type GitHubScanStage, type GitHubSourceReport } from '../github/github-report.js';
import { FindingReviewError } from './finding-review.js';
import { AdmissionLimited, IdempotencyConflict, ScanLedger } from './ledger.js';

const reference = parseGitHubCommitUrl(`https://github.com/Example/Repo/commit/${'A'.repeat(40)}`)!;
const otherReference = parseGitHubCommitUrl(`https://github.com/example/repo/commit/${'b'.repeat(40)}`)!;
const imageTarget = {
  subject: 'alice', idempotencyKey: 'shared-key', registry: 'registry-1.docker.io', repository: 'library/alpine',
  digest: `sha256:${'a'.repeat(64)}` as const, platform: 'linux/amd64', checks: '["secret"]',
};

function setup(t: TestContext, initializeFindingReviews = false) {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-github-'));
  const file = join(dir, 'ledger.sqlite');
  let now = Date.now();
  let ledger = new ScanLedger(file, () => now, { initializeFindingReviews });
  const peer = new ScanLedger(file, () => now);
  const raw = new Database(file);
  t.after(() => {
    raw.close();
    peer.close();
    ledger.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    get ledger() { return ledger; }, get now() { return now; }, peer, raw,
    advance(ms: number) { now += ms; },
    reopen() {
      ledger.close();
      ledger = new ScanLedger(file, () => now);
    },
  };
}

function sourceReport(commitUrl = reference.url): GitHubSourceReport {
  return {
    version: 1, commitUrl, archiveSha256: 'c'.repeat(64), checkedAt: '2026-01-01T00:00:00Z',
    trackedFiles: 1, inspectedFiles: 1, omittedFiles: 0,
    dependencies: { outcome: 'checked', lockfiles: ['package-lock.json'],
      packages: [{ manifest: 'package-lock.json', name: 'example', version: '1.0.0' }] },
    vulnerabilities: { outcome: 'checked', dbUpdatedAt: '2026-01-01T00:00:00Z', findings: [] },
    secrets: { outcome: 'checked', inspectedFiles: 1, findings: [] },
    configuration: { outcome: 'checked', inspectedFiles: 1, findings: [] },
  };
}

test('GitHub admission pins the full commit and replays its own namespace in v15 across reopen', t => {
  const f = setup(t);
  const schema = f.raw.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY name');
  const previousSchema = schema.all();
  const image = f.ledger.enqueue(imageTarget);
  const imageJob = f.ledger.claim(f.now)!;
  assert.equal(f.ledger.setGitHubScanStage(imageJob, 'download'), false);
  assert.equal(f.ledger.setGitHubScanStage({ ...imageJob, scope: GITHUB_SCAN_SCOPE }, 'download'), false);
  assert.equal(f.ledger.finishGitHubScan(imageJob, { failureCode: 'SOURCE_SCAN_FAILED' }), false);
  assert.equal(f.ledger.finishGitHubScan({ ...imageJob, scope: GITHUB_SCAN_SCOPE }, { failureCode: 'SOURCE_SCAN_FAILED' }), false);
  const source = f.ledger.enqueueGitHubScan('alice', imageTarget.idempotencyKey, reference);
  const foreign = f.ledger.enqueueGitHubScan('bob', imageTarget.idempotencyKey, reference);
  assert.equal(source.created, true);
  assert.notEqual(source.scanId, image.scanId);
  assert.notEqual(source.scanId, foreign.scanId);
  const key = `${GITHUB_SCAN_SCOPE}:${imageTarget.idempotencyKey}`;
  assert.deepEqual(f.raw.prepare('SELECT idempotency_key,scope,registry,repository,digest,platform,checks FROM scans WHERE id=?')
    .get(source.scanId), {
    idempotency_key: key, scope: GITHUB_SCAN_SCOPE, registry: 'github.com', repository: 'example/repo',
    digest: 'a'.repeat(40), platform: 'source', checks: '[]',
  });

  f.reopen();
  assert.deepEqual(f.ledger.enqueueGitHubScan('alice', imageTarget.idempotencyKey, reference), { ...source, created: false });
  assert.throws(() => f.ledger.enqueueGitHubScan('alice', imageTarget.idempotencyKey, otherReference), IdempotencyConflict);
  assert.throws(() => f.ledger.enqueueGitHubScan('alice', 'invalid-target', { ...reference, commitSha: 'a'.repeat(12) }), TypeError);
  assert.equal(f.ledger.findByKey('alice', imageTarget.idempotencyKey)?.scanId, image.scanId);
  assert.equal(f.ledger.findByKey('alice', key), undefined);
  assert.throws(() => f.ledger.enqueue({ ...imageTarget, idempotencyKey: key }), IdempotencyConflict);
  assert.equal(f.ledger.readGitHubScan(source.scanId, 'bob'), undefined);
  assert.equal(f.ledger.readGitHubScan(image.scanId, 'alice'), undefined);
  assert.equal(f.ledger.cancelGitHubScan(image.scanId, 'alice'), 'not_found');
  assert.deepEqual(f.ledger.pending().map(row => row.scanId).sort(), [image.scanId, source.scanId, foreign.scanId].sort());
  assert.deepEqual(schema.all(), previousSchema);
  assert.equal(f.raw.pragma('user_version', { simple: true }), 15);
});

test('GitHub source caps and the shared durable minute limit execute after replay', t => {
  const f = setup(t);
  const alice = f.ledger.enqueueGitHubScan('alice', 'first-key', reference);
  assert.throws(() => f.peer.enqueueGitHubScan('alice', 'second-key', reference), AdmissionLimited);
  f.peer.enqueueGitHubScan('bob', 'first-key', reference);
  assert.throws(() => f.ledger.enqueueGitHubScan('charlie', 'first-key', reference), AdmissionLimited);
  for (let i = 1; i < 6; i++) f.peer.reserveAttempt('alice', f.now);
  assert.throws(() => f.ledger.reserveAttempt('alice', f.now), AdmissionLimited);

  f.reopen();
  assert.deepEqual(f.ledger.enqueueGitHubScan('alice', 'first-key', reference), { ...alice, created: false });
  assert.throws(() => f.ledger.enqueueGitHubScan('alice', 'first-key', otherReference), IdempotencyConflict);
  assert.equal(f.ledger.cancelGitHubScan(alice.scanId, 'alice'), 'cancelled');
  assert.throws(() => f.ledger.enqueueGitHubScan('alice', 'second-key', reference), AdmissionLimited);
  assert.equal(f.peer.enqueueGitHubScan('charlie', 'first-key', reference).created, true);
});

test('GitHub and image scans use the same per-owner and global active slots', t => {
  const f = setup(t);
  f.ledger.enqueueGitHubScan('alice', 'first-key', reference);
  const image = f.ledger.enqueue(imageTarget);
  f.ledger.enqueue({ ...imageTarget, idempotencyKey: 'image-two' });
  assert.throws(() => f.peer.enqueue({ ...imageTarget, idempotencyKey: 'image-three' }), AdmissionLimited);
  for (let i = 0; i < 3; i++) f.ledger.enqueue({ ...imageTarget, subject: 'bob', idempotencyKey: `bob-image-${i}` });
  assert.throws(() => f.peer.enqueueGitHubScan('bob', 'first-key', reference), AdmissionLimited);
  for (let i = 6; i < 30; i++) f.ledger.enqueue({ ...imageTarget, subject: `user-${i}` });
  assert.throws(() => f.peer.enqueueGitHubScan('charlie', 'first-key', reference), AdmissionLimited);
  assert.equal(f.ledger.cancel(image.scanId, 'alice'), 'cancelled');
  assert.equal(f.peer.enqueueGitHubScan('charlie', 'first-key', reference).created, true);
});

test('both scan lists filter owner and scope before pagination and keep the original sequence bound', t => {
  const { ledger } = setup(t);
  const olderImage = ledger.enqueue(imageTarget).scanId;
  const olderSource = ledger.enqueueGitHubScan('alice', 'source-one', reference).scanId;
  ledger.cancelGitHubScan(olderSource, 'alice');
  const newerImage = ledger.enqueue({ ...imageTarget, idempotencyKey: 'image-two', scope: 'legacy' }).scanId;
  const newerSource = ledger.enqueueGitHubScan('alice', 'source-two', otherReference).scanId;
  ledger.enqueueGitHubScan('bob', 'source-two', reference);

  const images = ledger.list('alice', undefined, 1);
  const sources = ledger.listGitHubScans('alice', undefined, 1);
  assert.equal(images.scans[0].scanId, newerImage);
  assert.deepEqual(sources.scans, [{
    scanId: newerSource, commitUrl: otherReference.url, state: 'queued', createdAt: sources.scans[0].createdAt,
  }]);
  assert.match(sources.scans[0].createdAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.ok(images.nextCursor);
  assert.ok(sources.nextCursor);

  ledger.cancelGitHubScan(newerSource, 'alice');
  ledger.enqueueGitHubScan('alice', 'source-three', reference);
  const nextImages = ledger.list('alice', images.nextCursor, 1);
  const nextSources = ledger.listGitHubScans('alice', sources.nextCursor, 1);
  assert.deepEqual(nextImages.scans.map(row => row.scanId), [olderImage]);
  assert.deepEqual(nextSources.scans.map(row => row.scanId), [olderSource]);
  assert.equal(nextImages.nextCursor, null);
  assert.equal(nextSources.nextCursor, null);
  assert.deepEqual(ledger.listGitHubScans('nobody'), { scans: [], nextCursor: null });
  assert.throws(() => ledger.listGitHubScans('alice', '2:4'), TypeError);
});

test('GitHub stage times come from persisted events of the current live claim', t => {
  const f = setup(t);
  const { scanId } = f.ledger.enqueueGitHubScan('alice', 'scan-stage', reference);
  const queued = f.ledger.readGitHubScan(scanId, 'alice')!;
  assert.equal(Object.hasOwn(queued, 'stage'), false);
  assert.equal(Object.hasOwn(queued, 'stageUpdatedAt'), false);
  const first = f.ledger.claim(f.now, 100)!;
  const running = { ...queued, state: 'running' };
  assert.deepEqual(f.ledger.readGitHubScan(scanId, 'alice'), running);
  assert.throws(() => f.ledger.setGitHubScanStage(first, 'unknown' as GitHubScanStage), TypeError);
  assert.equal(f.ledger.setGitHubScanStage({ ...first, digest: otherReference.commitSha }, 'download'), false);
  assert.equal(f.ledger.setGitHubScanStage({ ...first, leaseToken: 'stale-token' }, 'download'), false);

  assert.equal(f.ledger.setGitHubScanStage(first, 'download'), true);
  const setLatestEventTime = f.raw.prepare(`UPDATE scan_events SET created_at=?
    WHERE seq=(SELECT max(seq) FROM scan_events WHERE scan_id=?)`);
  setLatestEventTime.run('2026-01-01 10:00:01', scanId);
  assert.deepEqual(f.peer.readGitHubScan(scanId, 'alice'), {
    ...running, stage: 'download', stageUpdatedAt: '2026-01-01T10:00:01.000Z',
  });
  assert.equal(f.peer.setGitHubScanStage(first, 'inspection'), true);
  setLatestEventTime.run('2026-01-01 10:00:02', scanId);
  f.reopen();
  assert.deepEqual(f.ledger.readGitHubScan(scanId, 'alice'), {
    ...running, stage: 'inspection', stageUpdatedAt: '2026-01-01T10:00:02.000Z',
  });
  assert.equal(f.ledger.readGitHubScan(scanId, 'bob'), undefined);
  assert.deepEqual(f.ledger.listGitHubScans('alice').scans, [running]);

  f.advance(100);
  assert.equal(f.ledger.setGitHubScanStage(first, 'analysis'), false);
  assert.deepEqual(f.ledger.readGitHubScan(scanId, 'alice'), running);
  const current = f.peer.claim(f.now, 100)!;
  assert.deepEqual(f.ledger.readGitHubScan(scanId, 'alice'), running);
  assert.equal(f.ledger.setGitHubScanStage(first, 'analysis'), false);
  assert.equal(f.ledger.setGitHubScanStage(current, 'download'), true);
  setLatestEventTime.run('2026-01-01 10:00:03', scanId);
  assert.deepEqual(f.ledger.readGitHubScan(scanId, 'alice'), {
    ...running, stage: 'download', stageUpdatedAt: '2026-01-01T10:00:03.000Z',
  });
  assert.equal(f.ledger.retry(scanId, current.attempts, 0, current.leaseToken), true);
  assert.deepEqual(f.peer.readGitHubScan(scanId, 'alice'), running);
  assert.deepEqual(f.raw.prepare('SELECT state FROM scan_events WHERE scan_id=? ORDER BY seq').pluck().all(scanId),
    ['queued', 'running', 'github:download', 'github:inspection', 'running', 'github:download']);
});

test('GitHub finish atomically binds the v1 report to the current job across expiry and reopen', t => {
  const f = setup(t);
  const { scanId } = f.ledger.enqueueGitHubScan('alice', 'scan-finish', reference);
  const queued = f.ledger.readGitHubScan(scanId, 'alice')!;
  assert.equal(queued.state, 'queued');
  const first = f.ledger.claim(f.now, 100)!;
  assert.equal(first.scope, GITHUB_SCAN_SCOPE);
  assert.equal(f.ledger.readGitHubScan(scanId, 'alice')?.state, 'running');
  const outcome = { report: sourceReport() };
  assert.equal(f.ledger.finishGitHubScan({ ...first, digest: otherReference.commitSha }, outcome), false);
  assert.equal(f.ledger.finishGitHubScan({ ...first, leaseToken: 'stale-token' }, outcome), false);
  f.advance(100);
  assert.equal(f.ledger.finishGitHubScan(first, outcome), false);
  const current = f.peer.claim(f.now, 100)!;
  assert.equal(current.attempts, 2);
  f.reopen();
  assert.equal(f.ledger.finishGitHubScan(first, outcome), false);
  assert.throws(() => f.ledger.finishGitHubScan(current, { report: sourceReport(otherReference.url) }), TypeError);
  const extraField = { ...outcome.report, unexpected: 'fixture' };
  assert.throws(() => f.ledger.finishGitHubScan(current, { report: extraField }), TypeError);
  const alteredSerialization = Object.defineProperty({ ...outcome.report }, 'toJSON', { value: () => extraField });
  assert.throws(() => f.ledger.finishGitHubScan(current, { report: alteredSerialization }), TypeError);

  f.raw.exec(`CREATE TRIGGER reject_terminal_event BEFORE INSERT ON scan_events WHEN NEW.state='completed'
    BEGIN SELECT RAISE(ABORT,'fixture event failure'); END;`);
  assert.throws(() => f.ledger.finishGitHubScan(current, outcome), /fixture event failure/);
  assert.equal(f.peer.attemptActive(scanId, current.attempts, current.leaseToken), true);
  assert.equal(f.peer.readGitHubScan(scanId, 'alice')?.state, 'running');
  f.raw.exec('DROP TRIGGER reject_terminal_event');

  assert.equal(f.ledger.finishGitHubScan(current, outcome), true);
  assert.equal(f.peer.finishGitHubScan(current, outcome), false);
  assert.equal(f.peer.cancelGitHubScan(scanId, 'alice'), 'conflict');
  assert.deepEqual(f.peer.pending(), []);
  f.reopen();
  assert.deepEqual(f.ledger.readGitHubScan(scanId, 'alice'), { ...queued, state: 'completed', ...outcome });
  assert.deepEqual(f.raw.prepare('SELECT attempt,report FROM scan_archive_results WHERE scan_id=?').get(scanId),
    { attempt: 2, report: JSON.stringify(outcome) });
  assert.deepEqual(f.raw.prepare('SELECT state FROM scan_events WHERE scan_id=? ORDER BY seq').pluck().all(scanId),
    ['queued', 'running', 'running', 'completed']);
  f.raw.prepare("UPDATE scans SET terminal_at='2000-01-01' WHERE id=?").run(scanId);
  assert.equal(f.ledger.prune(), 1);
  assert.equal(f.ledger.readGitHubScan(scanId, 'alice'), undefined);
  assert.equal(f.raw.prepare('SELECT 1 FROM scan_archive_results WHERE scan_id=?').get(scanId), undefined);
});

test('GitHub cancels are owner-scoped, durable and revoke running leases', t => {
  const f = setup(t);
  const queued = f.ledger.enqueueGitHubScan('alice', 'queued-key', reference).scanId;
  assert.equal(f.peer.cancelGitHubScan(queued, 'alice'), 'cancelled');
  assert.equal(f.peer.claim(f.now), undefined);
  const running = f.ledger.enqueueGitHubScan('alice', 'running-key', reference).scanId;
  const job = f.ledger.claim(f.now)!;
  assert.equal(f.ledger.setGitHubScanStage(job, 'download'), true);
  assert.ok(f.ledger.readGitHubScan(running, 'alice')?.stageUpdatedAt);
  assert.equal(f.peer.cancelGitHubScan(running, 'bob'), 'not_found');
  assert.equal(f.peer.cancel(running, 'alice'), 'not_found');
  assert.equal(f.peer.cancelGitHubScan(running, 'alice'), 'cancelled');
  f.reopen();
  assert.equal(f.ledger.setGitHubScanStage(job, 'inspection'), false);
  assert.equal(f.ledger.finishGitHubScan(job, { report: sourceReport() }), false);
  assert.equal(f.ledger.retry(running, job.attempts, 0, job.leaseToken), false);
  assert.equal(f.ledger.cancelGitHubScan(running, 'alice'), 'already_cancelled');
  const cancelled = f.ledger.readGitHubScan(running, 'alice')!;
  assert.equal(Object.hasOwn(cancelled, 'stage'), false);
  assert.equal(Object.hasOwn(cancelled, 'stageUpdatedAt'), false);
  const { state, report, failureCode } = cancelled;
  assert.deepEqual({ state, report, failureCode }, { state: 'cancelled', report: undefined, failureCode: undefined });
  assert.equal(f.ledger.readGitHubScan(queued, 'alice')?.state, 'cancelled');
  assert.deepEqual(f.ledger.pending(), []);
});

test('any incomplete GitHub report is partial and failure codes are stored as failed', t => {
  const f = setup(t);
  const report = sourceReport();
  const partialReports: GitHubSourceReport[] = [
    { ...report, trackedFiles: report.trackedFiles + 1, omittedFiles: 1 },
    { ...report, dependencies: { ...report.dependencies, outcome: 'partial' } },
    { ...report, vulnerabilities: { outcome: 'failed', dbUpdatedAt: null, findings: [] } },
    { ...report, secrets: { ...report.secrets, outcome: 'unsupported' } },
    { ...report, configuration: { ...report.configuration, outcome: 'partial' } },
    { ...report, dependencies: { outcome: 'failed', lockfiles: [], packages: [] },
      vulnerabilities: { outcome: 'failed', dbUpdatedAt: null, findings: [] },
      secrets: { ...report.secrets, outcome: 'failed' }, configuration: { ...report.configuration, outcome: 'failed' } },
  ];
  for (const [index, partial] of partialReports.entries()) {
    const { scanId } = f.ledger.enqueueGitHubScan('alice', `partial-${index}`, reference);
    assert.equal(f.ledger.finishGitHubScan(f.ledger.claim(f.now)!, { report: partial }), true);
    assert.equal(f.ledger.readGitHubScan(scanId, 'alice')?.state, 'partial');
    assert.deepEqual(f.ledger.readGitHubScan(scanId, 'alice')?.report, partial);
  }
  f.advance(60_000);
  const { scanId } = f.ledger.enqueueGitHubScan('alice', 'failure-key', reference);
  assert.equal(f.ledger.finishGitHubScan(f.ledger.claim(f.now)!, { failureCode: 'GITHUB_RATE_LIMITED' }), true);
  f.reopen();
  const failure = f.ledger.readGitHubScan(scanId, 'alice')!;
  assert.deepEqual(failure, { scanId, commitUrl: reference.url, state: 'failed', createdAt: failure.createdAt,
    failureCode: 'GITHUB_RATE_LIMITED' });
});

test('legacy owner reads exclude source IDs even when independent image result rows exist', t => {
  const f = setup(t, true);
  const { scanId } = f.ledger.enqueueGitHubScan('alice', 'isolation-key', reference);
  const outcome = { report: sourceReport() };
  assert.equal(f.ledger.finishGitHubScan(f.ledger.claim(f.now)!, outcome), true);
  const updateReport = f.raw.prepare('UPDATE scan_archive_results SET attempt=?,report=? WHERE scan_id=?');
  updateReport.run(1, JSON.stringify({ report: sourceReport(otherReference.url) }), scanId);
  assert.throws(() => f.ledger.readGitHubScan(scanId, 'alice'), TypeError);
  updateReport.run(2, JSON.stringify(outcome), scanId);
  assert.throws(() => f.ledger.readGitHubScan(scanId, 'alice'), TypeError);
  assert.equal(f.ledger.readGitHubScan(scanId, 'bob'), undefined);
  f.raw.prepare(`INSERT INTO scan_check_results(scan_id,check_name,attempt,outcome,checks_version,resource_policy_version,report)
    VALUES (?,'config',1,'failed','image-config-user-v1','image-config-policy-v1','invalid-json')`).run(scanId);
  f.raw.prepare("INSERT INTO scan_results(scan_id,check_name,coverage,outcome) VALUES (?,'secret','image','failed')").run(scanId);
  for (const table of ['scan_sbom_results', 'scan_vuln_results']) {
    f.raw.prepare(`INSERT INTO ${table}(scan_id,coverage,outcome,error_code) VALUES (?,'image','failed','SCAN_FAILED')`).run(scanId);
  }
  f.raw.prepare(`UPDATE scans SET checks='["sbom"]' WHERE id=?`).run(scanId);

  assert.equal(f.ledger.snapshot(scanId, 'alice'), undefined);
  assert.equal(f.ledger.readStatusSnapshot(scanId, 'alice', () => assert.fail('source status leaked')), undefined);
  assert.equal(f.ledger.pinnedTarget(scanId, 'alice'), undefined);
  assert.equal(f.ledger.events(scanId, 'alice', null), undefined);
  assert.equal(f.ledger.progress(scanId, 'alice'), undefined);
  assert.equal(f.ledger.archiveResult(scanId, 'alice'), undefined);
  assert.equal(f.ledger.configResult(scanId, 'alice'), undefined);
  assert.equal(f.ledger.sbom(scanId, 'alice'), undefined);
  assert.equal(f.ledger.vuln(scanId, 'alice'), undefined);
  assert.equal(f.ledger.result(scanId, 'alice'), undefined);
  assert.equal(f.ledger.findings(scanId, 'alice'), undefined);
  assert.equal(f.ledger.requestedCheck(scanId, 'alice'), null);
  assert.deepEqual(f.ledger.requestedChecks(scanId, 'alice'), []);
  assert.throws(() => f.ledger.checkFindingReviewAccess(scanId, `vuln-${'a'.repeat(64)}`, 'alice'),
    error => error instanceof FindingReviewError && error.kind === 'not_found');
});
